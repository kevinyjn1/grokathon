import { catalogForAgent, drivers, getRoute, soundtracks } from "@/lib/catalog";
import { getDb } from "@/lib/db";
import { buildPlan, chooseRoute, planFrom, shortenedBrief } from "@/lib/dispatch";
import { HttpError } from "@/lib/errors";
import { chooseFare, confirmation, filingFrom, missingFields, nextQuestion, riderTranscript } from "@/lib/interpret";
import { shouldFallback } from "@/lib/auth";
import type { ActivityItem, Filing, Ride, RideMessage, RidePlan, RideStatus, StoredRide } from "@/lib/types";

const STATUSES: RideStatus[] = ["talking", "filed", "assigned", "en_route", "done"];

function db() {
  return getDb();
}

function text(row: Record<string, unknown>, key: string) {
  const value = row[key];
  return value == null ? null : String(value);
}

function parseJson<T>(value: unknown): T | null {
  if (value == null || value === "") return null;
  try {
    return JSON.parse(String(value)) as T;
  } catch {
    return null;
  }
}

export function logActivity(input: {
  kind: ActivityItem["kind"];
  title: string;
  detail?: unknown;
  rideId?: string | null;
}) {
  db()
    .prepare("INSERT INTO activity (kind, title, detail, ride_id, created_at) VALUES (?, ?, ?, ?, ?)")
    .run(
      input.kind,
      input.title,
      input.detail == null ? null : JSON.stringify(input.detail),
      input.rideId ?? null,
      new Date().toISOString(),
    );
}

export function listActivity(limit = 40): ActivityItem[] {
  const rows = db().prepare("SELECT * FROM activity ORDER BY id DESC LIMIT ?").all(limit);
  return rows.map((row) => ({
    id: Number(row.id),
    kind: String(row.kind) as ActivityItem["kind"],
    title: String(row.title),
    rideId: row.ride_id == null ? null : String(row.ride_id),
    createdAt: String(row.created_at),
  }));
}

function messagesFor(rideId: string): RideMessage[] {
  return db()
    .prepare("SELECT author, body FROM messages WHERE ride_id = ? ORDER BY id ASC")
    .all(rideId)
    .map((row) => ({
      from: String(row.author) as RideMessage["from"],
      text: String(row.body),
    }));
}

function hydrate(row: Record<string, unknown>): StoredRide {
  const extra = row.extra_minutes == null ? null : Number(row.extra_minutes);
  const talk = text(row, "talk");
  const rideType = text(row, "ride_type");
  const status = String(row.status);
  return {
    rideId: String(row.id),
    status: (STATUSES.includes(status as RideStatus) ? status : "talking") as RideStatus,
    pickup: text(row, "pickup"),
    destination: text(row, "destination"),
    mood: text(row, "mood"),
    talk: talk === "silence" || talk === "if_they_start" || talk === "chat" ? talk : null,
    extraMinutes: extra,
    rideType: rideType === "direct" || rideType === "scenic" || rideType === "reset" ? rideType : null,
    urgent: Number(row.urgent) === 1,
    fare: text(row, "fare"),
    accepted: Number(row.accepted) === 1,
    messages: messagesFor(String(row.id)),
    plan: parseJson<RidePlan>(row.plan),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function toPublic(ride: StoredRide): Ride {
  return {
    rideId: ride.rideId,
    status: ride.status,
    pickup: ride.pickup,
    destination: ride.destination,
    mood: ride.mood,
    talk: ride.talk,
    extraMinutes: ride.extraMinutes,
    rideType: ride.rideType,
    urgent: ride.urgent,
    fare: ride.fare,
    accepted: ride.accepted,
    messages: ride.messages,
    plan: ride.plan,
    updatedAt: ride.updatedAt,
  };
}

function requireRide(id: string) {
  const row = db().prepare("SELECT * FROM rides WHERE id = ?").get(id);
  if (!row) throw new HttpError(404, "Ride not found");
  return hydrate(row);
}

export function getPublicRide(id: string) {
  const row = db().prepare("SELECT * FROM rides WHERE id = ?").get(id);
  return row ? toPublic(hydrate(row)) : null;
}

function compareRides(a: StoredRide, b: StoredRide) {
  const urgentA = a.urgent && a.status !== "done" ? 0 : 1;
  const urgentB = b.urgent && b.status !== "done" ? 0 : 1;
  if (urgentA !== urgentB) return urgentA - urgentB;
  const doneA = a.status === "done" ? 1 : 0;
  const doneB = b.status === "done" ? 1 : 0;
  if (doneA !== doneB) return doneA - doneB;
  return b.createdAt.localeCompare(a.createdAt);
}

export function listBoard() {
  const rows = db().prepare("SELECT * FROM rides WHERE status != 'talking'").all();
  return rows.map((row) => hydrate(row)).sort(compareRides).map((ride) => toPublic(ride));
}

function newRideId() {
  const alphabet = "23456789abcdefghjkmnpqrstuvwxyz";
  for (let attempt = 0; attempt < 8; attempt += 1) {
    let id = "r_";
    for (let index = 0; index < 4; index += 1) id += alphabet[Math.floor(Math.random() * alphabet.length)];
    if (!db().prepare("SELECT id FROM rides WHERE id = ?").get(id)) return id;
  }
  throw new HttpError(500, "Could not allocate a ride id");
}

function addMessage(rideId: string, from: RideMessage["from"], body: string) {
  const now = new Date().toISOString();
  db().prepare("INSERT INTO messages (ride_id, author, body, created_at) VALUES (?, ?, ?, ?)").run(rideId, from, body, now);
  db().prepare("UPDATE rides SET updated_at = ? WHERE id = ?").run(now, rideId);
}

async function deliver(
  envName: string,
  url: string | undefined,
  payload: { event: string; [key: string]: unknown },
  rideId: string,
) {
  const body = { ...payload, sentAt: new Date().toISOString() };
  const label = payload.event === "intake.message" ? "Intake" : "Dispatch";
  if (!url) {
    logActivity({
      kind: "webhook",
      title: `${label} webhook logged (${envName} unset)`,
      detail: body,
      rideId,
    });
    return;
  }
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(4000),
    });
    logActivity({
      kind: "webhook",
      title: `${label} webhook delivered (${response.status})`,
      detail: { url, status: response.status, payload: body },
      rideId,
    });
  } catch (error) {
    logActivity({
      kind: "webhook",
      title: `${label} webhook failed`,
      detail: { url, error: error instanceof Error ? error.message : String(error), payload: body },
      rideId,
    });
  }
}

function saveFiling(rideId: string, filing: Filing) {
  const now = new Date().toISOString();
  db()
    .prepare(
      `UPDATE rides SET
        status = 'filed', pickup = ?, destination = ?, mood = ?, talk = ?, extra_minutes = ?, ride_type = ?,
        urgent = ?, fare = ?, accepted = 0, plan = NULL, updated_at = ?
       WHERE id = ?`,
    )
    .run(
      filing.pickup,
      filing.destination,
      filing.mood,
      filing.talk,
      filing.extraMinutes,
      filing.rideType,
      filing.urgent ? 1 : 0,
      filing.fare,
      now,
      rideId,
    );
}

function savePlan(rideId: string, plan: RidePlan) {
  const now = new Date().toISOString();
  db()
    .prepare("UPDATE rides SET status = 'assigned', plan = ?, updated_at = ? WHERE id = ?")
    .run(JSON.stringify(plan), now, rideId);
}

function alignWithRoute(filing: Filing) {
  const route = chooseRoute(filing);
  if (!route.direct) return filing;
  return {
    ...filing,
    extraMinutes: 0 as const,
    rideType: "direct" as const,
    fare: chooseFare(0, filing.urgent),
  };
}

export async function fileRide(id: string, input: Record<string, unknown>, options?: { skipFallback?: boolean }) {
  const existing = requireRide(id);
  if (existing.status !== "talking" && existing.status !== "filed") {
    throw new HttpError(409, "This ride can't be filed now");
  }
  const filing = alignWithRoute(filingFrom(existing.messages, input));
  saveFiling(id, filing);
  logActivity({
    kind: "agent",
    title: `Filed ${id} · ${filing.destination} · ${filing.urgent ? "direct · urgent" : `${filing.extraMinutes} min · ${filing.talk}`}`,
    detail: filing,
    rideId: id,
  });
  const filed = requireRide(id);
  await deliver(
    "GROK_WEBHOOK_URL_DISPATCH",
    process.env.GROK_WEBHOOK_URL_DISPATCH,
    {
      event: "dispatch.filed",
      ride: toPublic(filed),
      catalog: catalogForAgent(),
      soundtracks,
      drivers: drivers.map((driver) => driver.name),
    },
    id,
  );
  if (!options?.skipFallback && shouldFallback(process.env.GROK_WEBHOOK_URL_DISPATCH)) {
    const plan = buildPlan(filing);
    applyPlan(id, plan);
  }
  return toPublic(requireRide(id));
}

function applyPlan(id: string, plan: RidePlan) {
  const before = requireRide(id);
  if (before.status !== "filed" && before.status !== "assigned") {
    throw new HttpError(409, "File the ride before planning it");
  }
  savePlan(id, plan);
  const route = getRoute(plan.routeId);
  logActivity({
    kind: "agent",
    title: `Plan for ${id} · ${plan.driverName} · ${plan.routeId} · ${plan.soundtrackName ?? "no soundtrack"}`,
    detail: plan,
    rideId: id,
  });
  if (before.status !== "assigned") {
    const ride = requireRide(id);
    addMessage(
      id,
      "grok",
      confirmation({
        urgent: ride.urgent,
        driverName: plan.driverName ?? "Your driver",
        routeName: route?.name ?? plan.routeId,
        soundtrackName: plan.soundtrackName,
        pickup: ride.pickup ?? "Central Campus",
        pickupTime: plan.pickupTime,
        fare: ride.fare ?? "",
      }),
    );
  }
}

export function planRide(id: string, input: Record<string, unknown>) {
  const ride = requireRide(id);
  const plan = planFrom(ride, input);
  applyPlan(id, plan);
  return toPublic(requireRide(id));
}

async function fallbackIntake(id: string) {
  const ride = requireRide(id);
  if (ride.status !== "talking") return;
  const text = riderTranscript(ride.messages);
  const question = nextQuestion(text);
  if (question) {
    const last = ride.messages[ride.messages.length - 1];
    if (!(last?.from === "grok" && last.text === question)) {
      addMessage(id, "grok", question);
      const topic = question.startsWith("Where") ? "a destination" : question.includes("extra minutes") ? "extra minutes" : "talk preference";
      logActivity({ kind: "agent", title: `Grok asked ${id} for ${topic}`, detail: { question }, rideId: id });
    }
    return;
  }
  await fileRide(id, {});
}

export async function postRiderMessage(rideId: string | null, raw: string, options?: { skipFallback?: boolean }) {
  const body = raw.trim();
  if (!body) throw new HttpError(400, "Message is empty");
  if (body.length > 500) throw new HttpError(400, "Message is too long");

  let id = rideId;
  if (!id) {
    id = newRideId();
    const now = new Date().toISOString();
    db()
      .prepare("INSERT INTO rides (id, status, urgent, accepted, created_at, updated_at) VALUES (?, 'talking', 0, 0, ?, ?)")
      .run(id, now, now);
  }

  const ride = requireRide(id);
  if (ride.status !== "talking") throw new HttpError(409, "This ride is already filed");
  addMessage(id, "rider", body);
  const current = requireRide(id);
  await deliver(
    "GROK_WEBHOOK_URL_INTAKE",
    process.env.GROK_WEBHOOK_URL_INTAKE,
    {
      event: "intake.message",
      ride: toPublic(current),
      message: { from: "rider", text: body },
      missing: missingFields(riderTranscript(current.messages)),
    },
    id,
  );
  if (!options?.skipFallback && shouldFallback(process.env.GROK_WEBHOOK_URL_INTAKE)) {
    await fallbackIntake(id);
  }
  return toPublic(requireRide(id));
}

function setStatus(id: string, status: RideStatus) {
  db().prepare("UPDATE rides SET status = ?, updated_at = ? WHERE id = ?").run(status, new Date().toISOString(), id);
}

export function applyAction(id: string, action: string) {
  const ride = requireRide(id);
  if (action === "accept") {
    if (ride.status !== "assigned") throw new HttpError(409, "This ride isn't ready to accept");
    if (ride.accepted) throw new HttpError(409, "Already accepted");
    if (!ride.plan?.driverName) throw new HttpError(409, "No driver on this ride yet");
    db().prepare("UPDATE rides SET accepted = 1, updated_at = ? WHERE id = ?").run(new Date().toISOString(), id);
    logActivity({
      kind: "driver",
      title: `${ride.plan.driverName} accepted ${id}`,
      rideId: id,
    });
  } else if (action === "start") {
    if (!ride.accepted) throw new HttpError(409, "Accept the ride first");
    if (ride.status !== "assigned") throw new HttpError(409, "This ride can't be started");
    setStatus(id, "en_route");
    logActivity({ kind: "driver", title: `${ride.plan?.driverName ?? "Driver"} started ${id}`, rideId: id });
  } else if (action === "shorten") {
    if (ride.status !== "assigned" && ride.status !== "en_route") throw new HttpError(409, "This ride can't be shortened");
    if (!ride.plan || !ride.destination) throw new HttpError(409, "This ride has no route yet");
    const direct = chooseRoute({
      destination: ride.destination,
      extraMinutes: 0,
      rideType: "direct",
      urgent: false,
    });
    if (ride.plan.routeId === direct.routeId) throw new HttpError(409, "Already on the direct route");
    const plan: RidePlan = { ...ride.plan, routeId: direct.routeId, brief: shortenedBrief(ride.plan.brief) };
    db()
      .prepare("UPDATE rides SET plan = ?, updated_at = ? WHERE id = ?")
      .run(JSON.stringify(plan), new Date().toISOString(), id);
    logActivity({
      kind: "driver",
      title: `Driver shortened ${id} to ${direct.routeId}`,
      detail: { from: ride.plan.routeId, to: direct.routeId },
      rideId: id,
    });
    addMessage(id, "grok", `Shortened to the ${direct.name} route.`);
  } else if (action === "complete") {
    if (ride.status !== "en_route") throw new HttpError(409, "Start the ride before completing it");
    setStatus(id, "done");
    logActivity({ kind: "driver", title: `${ride.plan?.driverName ?? "Driver"} completed ${id}`, rideId: id });
  } else {
    throw new HttpError(400, "Unknown action");
  }
  return toPublic(requireRide(id));
}
