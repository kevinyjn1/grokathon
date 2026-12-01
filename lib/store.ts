import { getDb } from "@/lib/db";
import { HttpError } from "@/lib/errors";
import { landmarkById } from "@/lib/landmarks";
import { buildPlan, type NarrationLine, type Playlist, type RiderBrief } from "@/lib/plan";
import { getRoute } from "@/lib/routes";
import { detroitLocalToIso, formatWhen, money } from "@/lib/time";
import type { ActivityItem, Driver, DriverPublic, Ride, RideMessage, RideStatus } from "@/lib/types";

const STATUSES: RideStatus[] = [
  "requested",
  "confirmed",
  "en_route",
  "completed",
  "cancelled",
  "needs_reassignment",
];

const TRANSITIONS: Record<RideStatus, RideStatus[]> = {
  requested: ["confirmed", "cancelled"],
  confirmed: ["en_route", "cancelled", "needs_reassignment"],
  en_route: ["completed", "cancelled", "needs_reassignment"],
  needs_reassignment: ["confirmed", "cancelled"],
  completed: [],
  cancelled: [],
};

const RANK: Record<RideStatus, number> = {
  needs_reassignment: 0,
  requested: 1,
  en_route: 2,
  confirmed: 3,
  completed: 4,
  cancelled: 5,
};

type Actor = "grok" | "driver";

function db() {
  return getDb();
}

function text(row: Record<string, unknown>, key: string) {
  const value = row[key];
  return value == null ? null : String(value);
}

function num(row: Record<string, unknown>, key: string) {
  const value = row[key];
  return value == null || value === "" ? null : Number(value);
}

export function parsePickup(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (/[zZ]$/.test(trimmed) || /[+-]\d{2}:\d{2}$/.test(trimmed)) {
    const date = new Date(trimmed);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  }
  return detroitLocalToIso(trimmed);
}

function publicDriver(row: Record<string, unknown> | undefined): DriverPublic | null {
  if (!row || row.driver_name == null) return null;
  return {
    id: String(row.driver_id),
    name: String(row.driver_name),
    car: String(row.driver_car),
    color: String(row.driver_color),
    plate: String(row.driver_plate),
    seats: Number(row.driver_seats),
    rating: Number(row.driver_rating),
  };
}

function mapDriver(row: Record<string, unknown>): Driver {
  return {
    id: String(row.id),
    name: String(row.name),
    phone: String(row.phone),
    car: String(row.car),
    color: String(row.color),
    plate: String(row.plate),
    seats: Number(row.seats),
    rating: Number(row.rating),
    payoutCents: Number(row.payout_cents),
    activeRides: Number(row.active_rides ?? 0),
    onRide: Number(row.on_ride ?? 0) > 0,
  };
}

function mapMessage(row: Record<string, unknown>): RideMessage {
  return {
    id: Number(row.id),
    body: String(row.body),
    author: String(row.author) as RideMessage["author"],
    createdAt: String(row.created_at),
  };
}

function rideSelect() {
  return `
    SELECT rides.*,
      drivers.name AS driver_name,
      drivers.car AS driver_car,
      drivers.color AS driver_color,
      drivers.plate AS driver_plate,
      drivers.seats AS driver_seats,
      drivers.rating AS driver_rating
    FROM rides
    LEFT JOIN drivers ON drivers.id = rides.driver_id
  `;
}

function hydrate(row: Record<string, unknown>): Ride {
  const id = String(row.id);
  const messages = db()
    .prepare("SELECT * FROM messages WHERE ride_id = ? ORDER BY id ASC")
    .all(id)
    .map((item) => mapMessage(item));
  const route = getRoute(String(row.route_id));
  return {
    id,
    customerName: String(row.customer_name),
    phone: text(row, "phone"),
    email: text(row, "email"),
    pickupAddress: String(row.pickup_address),
    routeId: String(row.route_id),
    routeName: route?.name ?? String(row.route_id),
    scheduledAt: String(row.scheduled_at),
    partySize: Number(row.party_size),
    notes: text(row, "notes"),
    vibe: text(row, "vibe"),
    status: String(row.status) as RideStatus,
    driverId: text(row, "driver_id"),
    driver: publicDriver(row),
    pickupTime: text(row, "pickup_time"),
    priceCents: Number(row.price_cents),
    dispatchNote: text(row, "dispatch_note"),
    cancelReason: text(row, "cancel_reason"),
    payoutCents: num(row, "payout_cents"),
    rating: num(row, "rating"),
    reviewComment: text(row, "review_comment"),
    mood: text(row, "mood"),
    persona: text(row, "persona"),
    personaDetail: text(row, "persona_detail"),
    interests: text(row, "interests"),
    playlist: parseJson<Ride["playlist"]>(row.playlist),
    narration: parseJson<Ride["narration"]>(row.narration),
    riderBrief: parseJson<Ride["riderBrief"]>(row.rider_brief),
    narrationIndex: Number(row.narration_index ?? 0),
    followUps: parseJson<string[]>(row.follow_ups),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    messages,
  };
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

export function listActivity(limit = 60): ActivityItem[] {
  const rows = db()
    .prepare("SELECT * FROM activity ORDER BY id DESC LIMIT ?")
    .all(limit);
  return rows.map((row) => {
    let detail: unknown = null;
    if (row.detail != null) {
      try {
        detail = JSON.parse(String(row.detail));
      } catch {
        detail = String(row.detail);
      }
    }
    return {
      id: Number(row.id),
      kind: String(row.kind) as ActivityItem["kind"],
      title: String(row.title),
      detail,
      rideId: row.ride_id == null ? null : String(row.ride_id),
      createdAt: String(row.created_at),
    };
  });
}

export function listDrivers(): Driver[] {
  const rows = db()
    .prepare(
      `SELECT drivers.*,
        (SELECT COUNT(*) FROM rides WHERE rides.driver_id = drivers.id AND rides.status IN ('confirmed', 'en_route')) AS active_rides,
        (SELECT COUNT(*) FROM rides WHERE rides.driver_id = drivers.id AND rides.status = 'en_route') AS on_ride
       FROM drivers
       ORDER BY drivers.name`,
    )
    .all();
  return rows.map((row) => mapDriver(row));
}

export function getDriver(id: string) {
  return listDrivers().find((driver) => driver.id === id) ?? null;
}

export function getRide(id: string) {
  const row = db().prepare(`${rideSelect()} WHERE rides.id = ?`).get(id);
  return row ? hydrate(row) : null;
}

export function listRides(status?: string) {
  let filter = status?.trim() || undefined;
  if (filter === "all") filter = undefined;
  if (filter === "new") filter = "requested";
  if (filter && !STATUSES.includes(filter as RideStatus)) {
    throw new HttpError(400, "Unknown status filter");
  }
  const rows = filter
    ? db().prepare(`${rideSelect()} WHERE rides.status = ?`).all(filter)
    : db().prepare(rideSelect()).all();
  return rows
    .map((row) => hydrate(row))
    .sort((a, b) => RANK[a.status] - RANK[b.status] || b.createdAt.localeCompare(a.createdAt));
}

function requireRide(id: string) {
  const ride = getRide(id);
  if (!ride) throw new HttpError(404, "Ride not found");
  return ride;
}

function newRideId() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  for (let attempt = 0; attempt < 8; attempt += 1) {
    let id = "LM-";
    for (let index = 0; index < 4; index += 1) {
      id += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
    if (!db().prepare("SELECT id FROM rides WHERE id = ?").get(id)) return id;
  }
  throw new HttpError(500, "Could not allocate a ride id");
}

function demoEnabled(url: string | undefined, skip: boolean) {
  if (skip) return false;
  const flag = process.env.GROK_DEMO_AGENT;
  if (flag === "false" || flag === "0") return false;
  if (flag === "true" || flag === "1") return true;
  return !url;
}

async function deliver<T extends { event: string }>(
  envName: string,
  url: string | undefined,
  payload: T,
  rideId: string,
) {
  const body = { ...payload, sentAt: new Date().toISOString() };
  if (!url) {
    logActivity({
      kind: "webhook",
      title: `Webhook ${payload.event} logged (${envName} unset)`,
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
      title: `Webhook ${payload.event} delivered (${response.status})`,
      detail: { url, status: response.status, payload: body },
      rideId,
    });
  } catch (error) {
    logActivity({
      kind: "webhook",
      title: `Webhook ${payload.event} failed`,
      detail: { url, error: error instanceof Error ? error.message : String(error), payload: body },
      rideId,
    });
  }
}

function scheduleAgent(
  rideId: string,
  event: "booking.requested" | "ride.started" | "ride.completed" | "ride.cancelled" | "ride.driver_issue",
  delay: number,
) {
  setTimeout(() => {
    void import("@/lib/agent")
      .then((mod) => {
        if (event === "booking.requested") mod.runBookingAgent(rideId);
        else mod.runRideEventAgent(rideId, event);
      })
      .catch((error) => {
        console.error(error);
        logActivity({
          kind: "agent",
          title: `Grok failed on ${rideId}`,
          detail: { error: error instanceof Error ? error.message : String(error), event },
          rideId,
        });
      });
  }, delay);
}

function clean(value: unknown, max: number) {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, max);
}

export async function createRide(input: Record<string, unknown>, options?: { skipDemoAgent?: boolean }) {
  const customerName = clean(input.customerName, 80);
  const phone = clean(input.phone, 40);
  const email = clean(input.email, 120);
  const pickupAddress = clean(input.pickupAddress, 160);
  const routeId = clean(input.routeId, 80);
  const notes = clean(input.notes, 400);
  const vibe = clean(input.vibe, 40);
  const mood = clean(input.mood, 40);
  const persona = clean(input.persona, 40);
  const personaDetail = clean(input.personaDetail, 160);
  const interests = clean(input.interests, 200);
  const partySize = Number(input.partySize);
  const scheduledRaw = clean(input.scheduledAt, 40);

  if (customerName.length < 2) throw new HttpError(400, "Tell us your name");
  if (!phone && !email) throw new HttpError(400, "Add a phone number or an email");
  if (phone && phone.replace(/\D/g, "").length < 10) throw new HttpError(400, "That phone number looks short");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "That email doesn't look right");
  if (pickupAddress.length < 4) throw new HttpError(400, "Where should we pick you up?");
  const route = getRoute(routeId);
  if (!route) throw new HttpError(400, "Pick a route from the list");
  if (!vibe) throw new HttpError(400, "Pick a vibe");
  if (!Number.isInteger(partySize) || partySize < 1 || partySize > 6) {
    throw new HttpError(400, "Party size has to be from 1 to 6");
  }
  const scheduledAt = parsePickup(scheduledRaw);
  if (!scheduledAt) throw new HttpError(400, "Choose a date and time");
  const when = new Date(scheduledAt).getTime();
  if (when < Date.now() - 24 * 3600 * 1000) throw new HttpError(400, "That pickup time is too far in the past");
  if (when > Date.now() + 120 * 86400000) throw new HttpError(400, "Bookings only go out about four months");

  const id = newRideId();
  const now = new Date().toISOString();
  db()
    .prepare(
      `INSERT INTO rides (
        id, customer_name, phone, email, pickup_address, route_id, scheduled_at, party_size,
        notes, vibe, mood, persona, persona_detail, interests, status, price_cents, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'requested', ?, ?, ?)`,
    )
    .run(
      id,
      customerName,
      phone || null,
      email || null,
      pickupAddress,
      route.id,
      scheduledAt,
      partySize,
      notes || null,
      vibe,
      mood || null,
      persona || null,
      personaDetail || null,
      interests || null,
      route.priceCents,
      now,
      now,
    );

  const url = process.env.GROK_WEBHOOK_URL_BOOKING;
  const demo = demoEnabled(url, options?.skipDemoAgent === true);
  writePlan(
    id,
    {
      mood: mood || null,
      persona: persona || null,
      personaDetail: personaDetail || null,
      interests: interests || null,
      routeId: route.id,
      lockRoute: !mood,
    },
    demo ? "silent" : "system",
  );
  const ride = requireRide(id);
  await deliver(
    "GROK_WEBHOOK_URL_BOOKING",
    url,
    { event: "booking.requested", ride, drivers: listDrivers() },
    id,
  );
  if (demoEnabled(url, options?.skipDemoAgent === true)) {
    scheduleAgent(id, "booking.requested", 1800);
  }
  return ride;
}

export function assignRide(input: {
  rideId: string;
  driverId: string;
  pickupTime: string;
  note?: string | null;
  actor: Actor;
}) {
  const ride = requireRide(input.rideId);
  if (ride.status === "completed" || ride.status === "cancelled" || ride.status === "en_route") {
    throw new HttpError(409, `Can't assign a ride that is ${ride.status.replaceAll("_", " ")}`);
  }
  const driver = getDriver(input.driverId);
  if (!driver) throw new HttpError(400, "Unknown driver");
  const pickupTime = parsePickup(input.pickupTime);
  if (!pickupTime) throw new HttpError(400, "pickupTime must be an ISO time or Ann Arbor local time");
  const now = new Date().toISOString();
  db()
    .prepare(
      `UPDATE rides
       SET driver_id = ?, pickup_time = ?, dispatch_note = ?, status = 'confirmed', updated_at = ?
       WHERE id = ?`,
    )
    .run(driver.id, pickupTime, input.note?.trim() || null, now, ride.id);
  const who = input.actor === "grok" ? "Grok" : "Dispatch";
  logActivity({
    kind: input.actor === "grok" ? "agent" : "driver",
    title: `${who} assigned ${driver.name} to ${ride.id}`,
    detail: { driverId: driver.id, pickupTime, note: input.note ?? null },
    rideId: ride.id,
  });
  return requireRide(ride.id);
}

export async function setStatus(input: {
  rideId: string;
  status: string;
  reason?: string | null;
  actor: Actor;
  skipDemoAgent?: boolean;
}) {
  const ride = requireRide(input.rideId);
  if (!STATUSES.includes(input.status as RideStatus)) throw new HttpError(400, "Unknown status");
  const status = input.status as RideStatus;
  if (!TRANSITIONS[ride.status].includes(status)) {
    throw new HttpError(409, `Can't move ${ride.id} from ${ride.status.replaceAll("_", " ")} to ${status.replaceAll("_", " ")}`);
  }
  if (status === "confirmed" && !ride.driverId) {
    throw new HttpError(400, "Assign a driver before confirming");
  }
  const now = new Date().toISOString();
  db()
    .prepare("UPDATE rides SET status = ?, cancel_reason = ?, updated_at = ? WHERE id = ?")
    .run(status, input.reason?.trim() || ride.cancelReason, now, ride.id);
  const who = input.actor === "grok" ? "Grok" : "Dispatch";
  logActivity({
    kind: input.actor === "grok" ? "agent" : "driver",
    title: `${who} set ${ride.id} to ${status.replaceAll("_", " ")}`,
    detail: { from: ride.status, to: status, reason: input.reason ?? null },
    rideId: ride.id,
  });
  const updated = requireRide(ride.id);
  const event =
    status === "completed"
      ? "ride.completed"
      : status === "cancelled"
        ? "ride.cancelled"
        : status === "needs_reassignment"
          ? "ride.driver_issue"
          : status === "en_route"
            ? "ride.started"
            : null;
  if (event) {
    const url = process.env.GROK_WEBHOOK_URL_RIDE_EVENT;
    await deliver(
      "GROK_WEBHOOK_URL_RIDE_EVENT",
      url,
      {
        event,
        reason: input.reason ?? null,
        ride: updated,
        driver: updated.driver,
        suggestedPayoutCents: Math.round(updated.priceCents * 0.7),
      },
      ride.id,
    );
    if (input.actor !== "grok" && demoEnabled(url, input.skipDemoAgent === true)) {
      scheduleAgent(ride.id, event, 1000);
    }
  }
  return updated;
}

export function addMessage(input: { rideId: string; body: string; author: RideMessage["author"] }) {
  const ride = requireRide(input.rideId);
  const body = input.body.trim();
  if (!body) throw new HttpError(400, "Message is empty");
  if (body.length > 700) throw new HttpError(400, "Message is too long");
  const now = new Date().toISOString();
  db()
    .prepare("INSERT INTO messages (ride_id, body, author, created_at) VALUES (?, ?, ?, ?)")
    .run(ride.id, body, input.author, now);
  db().prepare("UPDATE rides SET updated_at = ? WHERE id = ?").run(now, ride.id);
  const who = input.author === "grok" ? "Grok" : input.author === "driver" ? ride.driver?.name ?? "Driver" : "Lumen";
  logActivity({
    kind: input.author === "grok" ? "agent" : input.author === "driver" ? "driver" : "system",
    title: `${who} messaged ${ride.customerName.split(" ")[0]}`,
    detail: { body },
    rideId: ride.id,
  });
  return requireRide(ride.id);
}

export function postPayout(input: { rideId: string; amountCents?: number; note?: string | null; actor: Actor }) {
  const ride = requireRide(input.rideId);
  if (ride.status !== "completed") throw new HttpError(409, "Payouts are posted after the ride is completed");
  if (!ride.driverId || !ride.driver) throw new HttpError(409, "This ride has no driver to pay");
  if (ride.payoutCents != null) throw new HttpError(409, "Payout already posted");
  const amount = input.amountCents ?? Math.round(ride.priceCents * 0.7);
  if (!Number.isInteger(amount) || amount <= 0 || amount > 100000) {
    throw new HttpError(400, "amountCents must be a positive whole number of cents");
  }
  const now = new Date().toISOString();
  db().prepare("UPDATE rides SET payout_cents = ?, updated_at = ? WHERE id = ?").run(amount, now, ride.id);
  db().prepare("UPDATE drivers SET payout_cents = payout_cents + ? WHERE id = ?").run(amount, ride.driverId);
  logActivity({
    kind: input.actor === "grok" ? "agent" : "driver",
    title: `Payout ${money(amount)} posted to ${ride.driver.name}`,
    detail: { amountCents: amount, note: input.note ?? null, driverId: ride.driverId },
    rideId: ride.id,
  });
  return requireRide(ride.id);
}

export function reviewRide(rideId: string, rating: number, comment?: string) {
  const ride = requireRide(rideId);
  if (ride.status !== "completed") throw new HttpError(409, "You can rate the ride after it's completed");
  if (ride.rating != null) throw new HttpError(409, "This ride already has a rating");
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    throw new HttpError(400, "Rating has to be a whole number from 1 to 5");
  }
  const note = comment?.trim().slice(0, 280) || null;
  const now = new Date().toISOString();
  db()
    .prepare("UPDATE rides SET rating = ?, review_comment = ?, updated_at = ? WHERE id = ?")
    .run(rating, note, now, ride.id);
  logActivity({
    kind: "system",
    title: `${ride.customerName.split(" ")[0]} rated ${ride.id} a ${rating}`,
    detail: { rating, comment: note },
    rideId: ride.id,
  });
  return requireRide(ride.id);
}

export function writePlan(
  rideId: string,
  body: {
    mood?: string | null;
    persona?: string | null;
    personaDetail?: string | null;
    interests?: string | null;
    routeId?: string | null;
    lockRoute?: boolean;
    playlist?: Playlist | null;
    narration?: NarrationLine[] | null;
    riderBrief?: RiderBrief | null;
  },
  actor: "grok" | "system" | "silent",
) {
  const ride = requireRide(rideId);
  const plan = buildPlan({
    customerName: ride.customerName,
    mood: body.mood ?? ride.mood,
    persona: body.persona ?? ride.persona,
    personaDetail: body.personaDetail ?? ride.personaDetail,
    interests: body.interests ?? ride.interests,
    routeId: body.routeId ?? ride.routeId,
    lockRoute: body.lockRoute,
  });
  const narration = body.narration?.length ? normalizeNarration(body.narration, plan.narration) : plan.narration;
  const playlist = body.playlist?.name ? body.playlist : plan.playlist;
  const riderBrief = body.riderBrief?.headline ? body.riderBrief : plan.riderBrief;
  const route = getRoute(plan.routeId);
  if (!route) throw new HttpError(400, "Unknown route");
  const now = new Date().toISOString();
  db()
    .prepare(
      `UPDATE rides SET route_id = ?, price_cents = ?, mood = ?, persona = ?, persona_detail = ?, interests = ?,
        playlist = ?, narration = ?, rider_brief = ?, follow_ups = ?, narration_index = 0, updated_at = ?
       WHERE id = ?`,
    )
    .run(
      route.id,
      route.priceCents,
      plan.mood,
      plan.persona,
      (body.personaDetail ?? ride.personaDetail) || null,
      (body.interests ?? ride.interests) || null,
      JSON.stringify(playlist),
      JSON.stringify(narration),
      JSON.stringify(riderBrief),
      JSON.stringify(plan.followUps),
      now,
      ride.id,
    );
  if (actor === "grok") {
    logActivity({
      kind: "agent",
      title: `Grok wrote the tour for ${ride.customerName}`,
      detail: { routeId: route.id, playlist: playlist.name, stops: narration.length, mood: plan.mood, persona: plan.persona },
      rideId: ride.id,
    });
  } else if (actor === "system") {
    logActivity({
      kind: "system",
      title: `Fallback tour plan stored for ${ride.id}`,
      detail: { routeId: route.id, playlist: playlist.name, stops: narration.length },
      rideId: ride.id,
    });
  }
  return requireRide(ride.id);
}

function normalizeNarration(raw: NarrationLine[], fallback: NarrationLine[]) {
  const lines: NarrationLine[] = [];
  for (const item of raw) {
    if (!item || typeof item.waypointId !== "string" || typeof item.text !== "string" || !item.text.trim()) continue;
    const known = landmarkById(item.waypointId);
    const prior = fallback.find((line) => line.waypointId === item.waypointId);
    lines.push({
      waypointId: item.waypointId,
      title: item.title || known?.name || prior?.title || item.waypointId,
      lat: typeof item.lat === "number" ? item.lat : known?.lat ?? prior?.lat ?? 42.28,
      lng: typeof item.lng === "number" ? item.lng : known?.lng ?? prior?.lng ?? -83.74,
      text: item.text.trim(),
      tip: item.tip || known?.tip || prior?.tip || "",
    });
  }
  return lines.length > 0 ? lines : fallback;
}

export function setNarrationIndex(rideId: string, index: number) {
  const ride = requireRide(rideId);
  const count = ride.narration?.length ?? 0;
  if (!count) throw new HttpError(409, "This ride doesn't have a script yet");
  if (!Number.isInteger(index) || index < 0 || index >= count) {
    throw new HttpError(400, "That stop isn't on the script");
  }
  db()
    .prepare("UPDATE rides SET narration_index = ?, updated_at = ? WHERE id = ?")
    .run(index, new Date().toISOString(), ride.id);
  return requireRide(ride.id);
}

export function rememberFollowUps(rideId: string, items: string[]) {
  db()
    .prepare("UPDATE rides SET follow_ups = ?, updated_at = ? WHERE id = ?")
    .run(JSON.stringify(items), new Date().toISOString(), rideId);
  return requireRide(rideId);
}

export function board() {
  return { rides: listRides(), drivers: listDrivers(), activity: listActivity(80) };
}

export function firstName(name: string) {
  return name.trim().split(/\s+/)[0] || name;
}

export function pickupLabel(iso: string) {
  return formatWhen(iso);
}
