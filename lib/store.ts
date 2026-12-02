import { catalogForAgent, getRoute, getSoundtrack, soundtracks } from "@/lib/catalog";
import { loadCuratedRoutes } from "@/lib/curated-routes";
import { companionTurn } from "@/lib/companion";
import { decideTurn, type CustomFile } from "@/lib/concierge";
import { campusPlaceByName, getCampusPlace } from "@/lib/campus-places";
import { getDb } from "@/lib/db";
import { availableDriverName, followLiveRide, listDemoDrivers, noteLiveRide, releaseDriverByName } from "@/lib/demo/drivers";
import { buildPlan, chooseRoute, planFrom, shortenedBrief } from "@/lib/dispatch";
import { HttpError } from "@/lib/errors";
import { chooseFare, confirmation, fareParts, filingFrom, missingFields, riderTranscript } from "@/lib/interpret";
import { polishReply } from "@/lib/grok";
import { fallbackAfterSeconds, shouldFallback } from "@/lib/auth";
import { enrichStops } from "@/lib/photos";
import { resolveAlias, searchPlaces } from "@/lib/places";
import { pickupLabel } from "@/lib/format";
import { getRider, rememberRide, saveRider } from "@/lib/rider-store";
import { crewHome } from "@/lib/crew";
import { driveMinutes } from "@/lib/pickup-drive";
import { straightLineMinutes } from "@/lib/pickup-eta";
import { withPickupEta } from "@/lib/pickup-drive";
import { driveBetween } from "@/lib/roads";
import {
  pickSoundtrackForPrefs,
  quoteReason,
  talkForPrefs,
  writePersonaBrief,
} from "@/lib/persona-route";
import { directMinutesFor, directRoadOption, roadsForSpare, roadsForTrip, type RouteOption } from "@/lib/route-options";
import { ensureReason, isSpareLevel, parseFeeling, parseSpareMinutes, riderReason, type SpareLevel } from "@/lib/spare";
import { findSong, type SongHit } from "@/lib/song";
import { postcardLine } from "@/lib/story";
import { loadTonight } from "@/lib/tonight";
import {
  callbackBase,
  dispatchInstructions,
  dispatchRequestInstructions,
  intakeInstructions,
  intakeRequestInstructions,
  postSignedJson,
  webhookSummary,
} from "@/lib/webhook";
import type { ActivityItem, DecisionSource, Filing, Ride, RideMessage, RidePlan, RideStatus, RideSuggestion, ScenicPlan, ScenicStop, StoredRide } from "@/lib/types";

const catchUpInflight = new Set<string>();

const STATUSES: RideStatus[] = ["talking", "awaiting_road", "filed", "awaiting_driver", "assigned", "en_route", "done"];

function db() {
  return getDb();
}

function catalogPayload() {
  const base = catalogForAgent();
  const extra = loadCuratedRoutes()
    .filter((route) => !base.some((item) => item.routeId === route.routeId))
    .map((route) => ({
      routeId: route.routeId,
      name: route.name,
      destination: route.destination || "Ann Arbor",
      extraMinutes: route.extraMinutes,
      moods: route.moods,
      legs: route.waypoints.map((waypoint) => waypoint.name),
      direct: route.direct,
    }));
  return [...base, ...extra];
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
  const result = db()
    .prepare("INSERT INTO activity (kind, title, detail, ride_id, created_at) VALUES (?, ?, ?, ?, ?)")
    .run(
      input.kind,
      input.title,
      input.detail == null ? null : JSON.stringify(input.detail),
      input.rideId ?? null,
      new Date().toISOString(),
    );
  return Number(result.lastInsertRowid);
}

function updateActivity(id: number, title: string, detail: unknown) {
  db()
    .prepare("UPDATE activity SET title = ?, detail = ? WHERE id = ?")
    .run(title, detail == null ? null : JSON.stringify(detail), id);
}

function mapActivity(row: Record<string, unknown>) {
  return {
    id: Number(row.id),
    kind: String(row.kind) as ActivityItem["kind"],
    title: String(row.title),
    rideId: row.ride_id == null ? null : String(row.ride_id),
    createdAt: String(row.created_at),
    detail: parseJson(row.detail),
  };
}

export function listActivity(limit = 40): ActivityItem[] {
  const rows = db().prepare("SELECT * FROM activity ORDER BY id DESC LIMIT ?").all(limit);
  return rows.map((row) => {
    const item = mapActivity(row);
    return {
      id: item.id,
      kind: item.kind,
      title: item.title,
      rideId: item.rideId,
      createdAt: item.createdAt,
    };
  });
}

export function listActivityRows(limit = 80) {
  const rows = db().prepare("SELECT * FROM activity ORDER BY id DESC LIMIT ?").all(limit);
  return rows.map((row) => mapActivity(row));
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
    scenic: parseJson<ScenicPlan>(row.scenic),
    suggestions: parseJson<RideSuggestion[]>(row.suggestions) ?? [],
    story: text(row, "story"),
    riderId: text(row, "rider_id"),
    persona: parsePersona(text(row, "persona")),
    major: text(row, "major"),
    occasion: text(row, "occasion"),
    ...decisionFields(row.offer),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function parsePersona(value: string | null): Ride["persona"] {
  if (
    value === "prospective_student" ||
    value === "current_student" ||
    value === "visitor" ||
    value === "local" ||
    value === "family"
  ) {
    return value;
  }
  return null;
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
    scenic: ride.scenic,
    suggestions: ride.suggestions,
    story: ride.story,
    riderId: ride.riderId,
    persona: ride.persona,
    major: ride.major,
    occasion: ride.occasion,
    offeredRouteIds: ride.offeredRouteIds,
    decision: ride.decision,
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

/** Latest ride for /demo and shared ride state (one source of truth). */
export function getLatestPublicRide() {
  const row = db().prepare("SELECT * FROM rides ORDER BY updated_at DESC, created_at DESC LIMIT 1").get();
  return row ? toPublic(hydrate(row)) : null;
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
  const body: { event: string; sentAt: string; callbackBaseUrl?: unknown; [key: string]: unknown } = {
    ...payload,
    sentAt: new Date().toISOString(),
  };
  const label = String(payload.event).startsWith("intake") ? "Intake" : "Dispatch";
  const summary = webhookSummary(body);
  const base = typeof body.callbackBaseUrl === "string" ? body.callbackBaseUrl : null;
  // Write the row before the HTTP call so a fast callback still sorts after this webhook.
  const activityId = logActivity({
    kind: "webhook",
    title: url ? `${label} webhook sending` : `${label} webhook not configured`,
    detail: { event: body.event, status: null, signed: false, durationMs: null, callbackBaseUrl: base, summary, configured: Boolean(url) },
    rideId,
  });
  if (!url) return { status: null, error: null };
  try {
    const result = await postSignedJson(url, body);
    updateActivity(activityId, `${label} webhook delivered (${result.status})`, {
      event: body.event,
      status: result.status,
      signed: result.signed,
      durationMs: result.durationMs,
      callbackBaseUrl: base,
      summary,
    });
    return { status: result.status, error: null };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    updateActivity(activityId, `${label} webhook failed`, {
      event: body.event,
      status: null,
      signed: Boolean(process.env.GROK_WEBHOOK_SECRET?.trim()),
      durationMs: null,
      callbackBaseUrl: base,
      summary,
      error: message,
    });
    return { status: null, error: message };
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
  const status = plan.driverName ? "assigned" : "filed";
  db()
    .prepare("UPDATE rides SET status = ?, plan = ?, updated_at = ? WHERE id = ?")
    .run(status, JSON.stringify(plan), now, rideId);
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

export async function fileRide(
  id: string,
  input: Record<string, unknown>,
  options?: { skipFallback?: boolean; callbackBaseUrl?: string },
) {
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
  const base = callbackBase(options?.callbackBaseUrl);
  await deliver(
    "GROK_WEBHOOK_URL_DISPATCH",
    process.env.GROK_WEBHOOK_URL_DISPATCH,
    {
      event: "dispatch.filed",
      ride: toPublic(filed),
      catalog: catalogPayload(),
      soundtracks,
      drivers: listDemoDrivers().filter((driver) => driver.duty === "free").map((driver) => driver.name),
      callbackBaseUrl: base,
      instructions: dispatchInstructions(base, id),
    },
    id,
  );
  if (!options?.skipFallback && shouldFallback(process.env.GROK_WEBHOOK_URL_DISPATCH)) {
    const plan = buildPlan(filing);
    applyPlan(id, plan);
  }
  return toPublic(requireRide(id));
}

function applyPlan(id: string, plan: RidePlan, options?: { quiet?: boolean }) {
  const before = requireRide(id);
  if (before.status !== "filed" && before.status !== "assigned" && before.status !== "awaiting_driver") {
    throw new HttpError(409, "File the ride before planning it");
  }
  savePlan(id, plan);
  const route = getRoute(plan.routeId);
  if (!options?.quiet) {
    logActivity({
      kind: "agent",
      title: plan.driverName
        ? `Plan for ${id} · ${plan.driverName} · ${plan.routeId} · ${plan.soundtrackName ?? "no soundtrack"}`
        : `Waiting for a free driver · ${id}`,
      detail: plan,
      rideId: id,
    });
  }
  if (before.status !== "assigned") {
    const ride = requireRide(id);
    addMessage(
      id,
      "grok",
      plan.driverName
        ? confirmation({
            urgent: ride.urgent,
            driverName: plan.driverName,
            routeName: route?.name ?? plan.routeId,
            soundtrackName: plan.soundtrackName,
            pickup: ride.pickup ?? "Central Campus",
            pickupTime: plan.pickupTime,
            fare: ride.fare ?? "",
          })
        : "Waiting for a free driver.",
    );
  }
  followLiveRide(id, plan.driverName);
}

export function planRide(id: string, input: Record<string, unknown>) {
  const ride = requireRide(id);
  const plan = planFrom(ride, input);
  applyPlan(id, plan);
  return toPublic(requireRide(id));
}

function saveScenic(id: string, scenic: ScenicPlan | null) {
  db()
    .prepare("UPDATE rides SET scenic = ?, updated_at = ? WHERE id = ?")
    .run(scenic ? JSON.stringify(scenic) : null, new Date().toISOString(), id);
  if (scenic?.routeId && getRoute(scenic.routeId)?.road) {
    const ride = requireRide(id);
    if (ride.plan && ride.plan.routeId !== scenic.routeId) {
      const plan = { ...ride.plan, routeId: scenic.routeId };
      db()
        .prepare("UPDATE rides SET plan = ?, updated_at = ? WHERE id = ?")
        .run(JSON.stringify(plan), new Date().toISOString(), id);
    }
  }
}

function saveSuggestions(id: string, suggestions: RideSuggestion[]) {
  db()
    .prepare("UPDATE rides SET suggestions = ?, updated_at = ? WHERE id = ?")
    .run(JSON.stringify(suggestions), new Date().toISOString(), id);
}

async function fileCustom(id: string, custom: CustomFile, callbackBaseUrl?: string) {
  const existing = requireRide(id);
  if (existing.status === "done" || existing.status === "en_route") throw new HttpError(409, "This ride can't be filed now");
  const now = new Date().toISOString();
  const driverName = availableDriverName(custom.plan.driverName);
  const plan = {
    ...custom.plan,
    routeId: custom.plan.routeId || "awaiting-roads",
    driverName,
  };
  const firstFile = existing.status === "talking" || existing.status === "filed";
  db()
    .prepare(
      `UPDATE rides SET
        status = ?, pickup = ?, destination = ?, mood = ?, talk = ?, extra_minutes = ?, ride_type = ?,
        urgent = ?, fare = ?, accepted = ?, plan = ?, updated_at = ?
       WHERE id = ?`,
    )
    .run(
      driverName ? "assigned" : "filed",
      custom.pickup,
      custom.destination,
      custom.mood,
      custom.talk,
      custom.extraMinutes,
      custom.rideType,
      custom.urgent ? 1 : 0,
      chooseFare(custom.extraMinutes, custom.urgent),
      existing.accepted ? 1 : 0,
      JSON.stringify(plan),
      now,
      id,
    );
  followLiveRide(id, driverName);
  logActivity({
    kind: "agent",
    title: `Filed ${id} · ${custom.destination} · ${custom.extraMinutes} min · ${custom.talk}`,
    detail: custom,
    rideId: id,
  });
  if (!firstFile) return;
  const base = callbackBase(callbackBaseUrl);
  await deliver(
    "GROK_WEBHOOK_URL_DISPATCH",
    process.env.GROK_WEBHOOK_URL_DISPATCH,
    {
      event: "dispatch.filed",
      ride: toPublic(requireRide(id)),
      catalog: catalogPayload(),
      soundtracks,
      drivers: listDemoDrivers().filter((driver) => driver.duty === "free").map((driver) => driver.name),
      callbackBaseUrl: base,
      instructions: dispatchInstructions(base, id),
    },
    id,
  );
}

async function runConcierge(id: string, callbackBaseUrl?: string) {
  const ride = requireRide(id);
  if (ride.status === "done") return;
  const profile = ride.riderId ? getRider(ride.riderId) : null;
  const tonight = await loadTonight();
  const decision = await decideTurn({
    messages: ride.messages,
    status: ride.status,
    accepted: ride.accepted,
    scenic: ride.scenic,
    profile,
    tonight,
    lookup: async (text) => resolveAlias(text) ?? (await searchPlaces(text)),
    drive: async (query) => driveBetween({ origin: query.origin, destination: query.destination, via: query.via }),
  });
  if (decision.riderName && ride.riderId) {
    const current = profile ?? { id: ride.riderId, name: decision.riderName, rides: [] };
    saveRider({ ...current, name: decision.riderName });
  }
  const reply = decision.reply ? await polishReply(decision.reply, riderTranscript(ride.messages)) : null;
  if (reply) {
    const last = ride.messages[ride.messages.length - 1];
    if (!(last?.from === "grok" && last.text === reply)) {
      addMessage(id, "grok", reply);
      logActivity({ kind: "agent", title: `Grok replied to ${id}`, detail: { reply, tools: decision.tools }, rideId: id });
    }
  }
  if (decision.scenic) decision.scenic.stops = await enrichStops(decision.scenic.stops);
  if (decision.file === "classic" && ride.status === "talking") {
    await fileRide(id, decision.filingInput, { callbackBaseUrl });
  } else if (decision.file === "custom" && decision.custom) {
    await fileCustom(id, decision.custom, callbackBaseUrl);
  }
  if (decision.scenic || decision.file === "classic") saveScenic(id, decision.scenic);
  if (decision.suggestionText && ride.accepted) {
    const current = requireRide(id);
    const added: RideSuggestion = {
      id: `s_${Date.now().toString(36)}`,
      text: decision.suggestionText,
      status: "open",
      createdAt: new Date().toISOString(),
    };
    const suggestions = [...current.suggestions.filter((item) => item.status === "open"), added].slice(-3);
    saveSuggestions(id, suggestions);
    logActivity({ kind: "agent", title: `Plan change for ${id}`, detail: { text: decision.suggestionText }, rideId: id });
  }
  if (decision.profileNote && ride.riderId && (decision.file || decision.scenic?.stops.length)) {
    rememberRide(ride.riderId, { rideId: id, ...decision.profileNote }, decision.riderName);
  }
}

export function replyToRider(id: string, raw: string) {
  const text = typeof raw === "string" ? raw.trim() : "";
  if (!text) throw new HttpError(400, "Reply is empty");
  if (text.length > 500) throw new HttpError(400, "Reply must be 500 characters or fewer");
  const ride = requireRide(id);
  if (ride.status === "done") throw new HttpError(409, "This ride is already done");
  addMessage(id, "grok", text);
  const snippet = text.length > 80 ? `${text.slice(0, 79)}…` : text;
  logActivity({
    kind: "agent",
    title: `Grok asked ${id}: ${snippet}`,
    detail: { text },
    rideId: id,
  });
  return toPublic(requireRide(id));
}

function filingFromStored(ride: StoredRide): Filing | null {
  if (!ride.pickup || !ride.destination || !ride.talk || ride.extraMinutes == null || !ride.rideType || !ride.fare) return null;
  if (ride.extraMinutes !== 0 && ride.extraMinutes !== 8 && ride.extraMinutes !== 15) return null;
  return {
    pickup: ride.pickup,
    destination: ride.destination,
    mood: ride.mood,
    talk: ride.talk,
    extraMinutes: ride.extraMinutes,
    rideType: ride.rideType,
    urgent: ride.urgent,
    fare: ride.fare,
    persona: ride.persona,
    major: ride.major,
    occasion: ride.occasion,
  };
}

export async function catchUp(id: string) {
  const seconds = fallbackAfterSeconds();
  if (seconds == null || catchUpInflight.has(id)) return;
  catchUpInflight.add(id);
  try {
    const row = db().prepare("SELECT * FROM rides WHERE id = ?").get(id);
    if (!row) return;
    const ride = hydrate(row);
    const age = Date.now() - Date.parse(ride.updatedAt);
    if (!Number.isFinite(age) || age < seconds * 1000) return;
    const last = ride.messages[ride.messages.length - 1];
    if (ride.status === "awaiting_road") {
      logActivity({ kind: "system", title: `Fallback intake for ${id} after ${seconds}s`, rideId: id });
      applyFallbackRoad(id);
      return;
    }
    if (ride.status === "awaiting_driver" && !ride.plan?.driverName) {
      logActivity({ kind: "system", title: `Fallback dispatch for ${id} after ${seconds}s`, rideId: id });
      await applyFallbackDispatch(id);
      return;
    }
    if (ride.status === "talking" && last?.from === "rider") {
      logActivity({
        kind: "system",
        title: `Fallback intake for ${id} after ${seconds}s`,
        rideId: id,
      });
      await runConcierge(id);
      return;
    }
    if (ride.status === "filed" && !ride.plan && readOffer(id).routeIds.length === 0) {
      const filing = filingFromStored(ride);
      if (!filing) return;
      logActivity({
        kind: "system",
        title: `Fallback dispatch for ${id} after ${seconds}s`,
        rideId: id,
      });
      applyPlan(id, buildPlan(filing));
    }
  } finally {
    catchUpInflight.delete(id);
  }
}

export async function catchUpBoard() {
  const waiting = listBoard().filter(
    (ride) => ride.status === "awaiting_road" || ride.status === "awaiting_driver" || (ride.status === "filed" && !ride.plan),
  );
  for (const ride of waiting) await catchUp(ride.rideId);
}

type Offer = {
  routeIds: string[];
  options: RouteOption[];
  driverNames: string[];
  said: string | null;
  spareMinutes: number | null;
  directMinutes: number | null;
  direct: RouteOption | null;
  road: { source: DecisionSource; latencyMs: number | null } | null;
  dispatch: { source: DecisionSource; latencyMs: number | null } | null;
  roadAskedAt: string | null;
  dispatchAskedAt: string | null;
};

function emptyOffer(): Offer {
  return {
    routeIds: [],
    options: [],
    driverNames: [],
    said: null,
    spareMinutes: null,
    directMinutes: null,
    direct: null,
    road: null,
    dispatch: null,
    roadAskedAt: null,
    dispatchAskedAt: null,
  };
}

function asMark(value: unknown): Offer["road"] {
  if (!value || typeof value !== "object") return null;
  const source = (value as { source?: unknown }).source;
  const latencyMs = (value as { latencyMs?: unknown }).latencyMs;
  if (source !== "grok" && source !== "fallback") return null;
  return { source, latencyMs: typeof latencyMs === "number" ? latencyMs : null };
}

function parseOffer(value: unknown): Offer {
  const parsed = parseJson<Partial<Offer>>(value);
  if (!parsed) return emptyOffer();
  const routeIds = Array.isArray(parsed.routeIds) ? parsed.routeIds.filter((item): item is string => typeof item === "string") : [];
  const driverNames = Array.isArray(parsed.driverNames)
    ? parsed.driverNames.filter((item): item is string => typeof item === "string")
    : [];
  const spareMinutes = typeof parsed.spareMinutes === "number" ? parsed.spareMinutes : null;
  const directMinutes = typeof parsed.directMinutes === "number" ? parsed.directMinutes : null;
  const direct = parsed.direct && typeof parsed.direct === "object" ? (parsed.direct as RouteOption) : null;
  return {
    routeIds,
    options: Array.isArray(parsed.options) ? parsed.options : [],
    driverNames,
    said: typeof parsed.said === "string" ? parsed.said : null,
    spareMinutes,
    directMinutes,
    direct,
    road: asMark(parsed.road),
    dispatch: asMark(parsed.dispatch),
    roadAskedAt: typeof parsed.roadAskedAt === "string" ? parsed.roadAskedAt : null,
    dispatchAskedAt: typeof parsed.dispatchAskedAt === "string" ? parsed.dispatchAskedAt : null,
  };
}

function decisionFields(value: unknown) {
  const offer = parseOffer(value);
  return { offeredRouteIds: offer.routeIds, decision: { road: offer.road, dispatch: offer.dispatch } };
}

function readOffer(id: string) {
  const row = db().prepare("SELECT offer FROM rides WHERE id = ?").get(id) as { offer?: unknown } | undefined;
  return parseOffer(row?.offer);
}

function writeOffer(id: string, offer: Offer) {
  db().prepare("UPDATE rides SET offer = ? WHERE id = ?").run(JSON.stringify(offer), id);
}

function secondsLabel(latencyMs: number) {
  return Math.max(0, Math.round(latencyMs / 1000));
}

function applyChosenRoad(id: string, routeId: string, reason: string, source: DecisionSource) {
  const ride = requireRide(id);
  if (ride.status !== "awaiting_road") throw new HttpError(409, "The road was already chosen");
  const offer = readOffer(id);
  if (!offer.routeIds.includes(routeId)) {
    const message = `routeId must be one of: ${offer.routeIds.join(", ")}`;
    logActivity({ kind: "agent", title: `Road rejected for ${id}`, detail: { status: 400, error: message }, rideId: id });
    throw new HttpError(400, message);
  }
  const option = offer.options.find((item) => item.routeId === routeId);
  if (!option) throw new HttpError(400, `routeId must be one of: ${offer.routeIds.join(", ")}`);
  if (offer.spareMinutes != null && option.extraMinutes > offer.spareMinutes) {
    const message = `${option.title} takes ${option.extraMinutes} extra minutes and the rider has ${offer.spareMinutes}.`;
    logActivity({ kind: "agent", title: `Road rejected for ${id}`, detail: { status: 400, error: message }, rideId: id });
    throw new HttpError(400, message);
  }
  writeChosenRoad(id, ride, offer, option, reason, source);
}

function writeChosenRoad(
  id: string,
  ride: Ride,
  offer: Offer,
  option: RouteOption,
  reason: string,
  source: DecisionSource,
) {
  const isDirect = option.routeId === "direct" || option.extraMinutes <= 0 || option.tags.includes("direct");
  const rawExtra = isDirect ? 0 : Math.max(0, Math.round(option.extraMinutes));
  const extra: 0 | 8 | 15 = rawExtra <= 0 ? 0 : rawExtra <= 10 ? 8 : 15;
  const talk = talkForPrefs({ mood: ride.mood, urgent: false });
  const fare = chooseFare(isDirect ? 0 : extra, false);
  const line = ensureReason(reason, offer.spareMinutes, ride.mood, option.title);
  const directMinutes = offer.directMinutes ?? Math.max(1, option.durationMinutes - option.extraMinutes);
  const scenic: ScenicPlan = {
    title: option.title,
    destinationName: ride.destination,
    pickupName: ride.pickup,
    stops: stopsFromOption(option),
    routeId: option.routeId,
    polyline: option.polyline,
    geometry: option.routeId === "direct" ? null : "curated",
    directMinutes,
    scenicMinutes: isDirect ? directMinutes : option.durationMinutes,
    deltaMinutes: isDirect ? 0 : option.extraMinutes,
    changeLine: line,
    prompts: [
      { label: "More nature", text: "more nature" },
      { label: "More lights", text: "more lights" },
      { label: "Quiet ride", text: "somewhere quiet" },
    ],
    tags: option.tags,
    avoid: [],
    targetMinutes: option.durationMinutes,
    quiet: talk === "silence",
  };
  const latencyMs = offer.roadAskedAt ? Math.max(0, Date.now() - Date.parse(offer.roadAskedAt)) : 0;
  const now = new Date().toISOString();
  db()
    .prepare(
      `UPDATE rides SET status = 'filed', talk = ?, extra_minutes = ?, ride_type = ?, fare = ?, scenic = ?, updated_at = ? WHERE id = ?`,
    )
    .run(talk, extra, isDirect ? "direct" : "scenic", fare, JSON.stringify(scenic), now, id);
  writeOffer(id, { ...offer, road: { source, latencyMs } });
  const title =
    source === "grok" ? `Road for ${id} · Grok · ${secondsLabel(latencyMs)}s` : `Road for ${id} · Fallback`;
  logActivity({
    kind: "agent",
    title,
    detail: { source, latencyMs, reason: line, routeId: option.routeId },
    rideId: id,
  });
  addMessage(id, "grok", line);
}

function applyFallbackRoad(id: string) {
  const ride = requireRide(id);
  if (ride.status !== "awaiting_road") return;
  const offer = readOffer(id);
  const option = offer.options[0];
  if (!option?.routeId) throw new HttpError(500, "No offered road");
  const reason =
    offer.spareMinutes == null
      ? quoteReason({
          said: offer.said,
          mood: ride.mood,
          persona: ride.persona,
          routeName: option.title,
          destinationName: ride.destination,
          reaches: !option.tags.includes("closest"),
        })
      : riderReason({ spareMinutes: offer.spareMinutes, mood: ride.mood, routeName: option.title });
  applyChosenRoad(id, option.routeId, reason, "fallback");
}

export function takeDirect(id: string) {
  const ride = requireRide(id);
  if (ride.status !== "filed" || !ride.scenic) throw new HttpError(409, "Choose a road first");
  const offer = readOffer(id);
  const option = offer.direct;
  if (!option) throw new HttpError(409, "No direct ride for this trip");
  if (ride.scenic.routeId === "direct") return toPublic(ride);
  const minutes = offer.directMinutes ?? option.durationMinutes;
  const source = offer.road?.source ?? "grok";
  writeChosenRoad(id, ride, offer, option, `Straight there. ${minutes} minutes, no detour.`, source);
  return toPublic(requireRide(id));
}

export async function startIntake(input: {
  pickupId: string;
  destinationId: string;
  mood?: string | null;
  persona?: string | null;
  major?: string | null;
  said?: string | null;
  spareMinutes?: number | null;
  callbackBaseUrl?: string;
}) {
  const pickup = getCampusPlace(input.pickupId);
  const destination = getCampusPlace(input.destinationId);
  if (!pickup || !destination) throw new HttpError(400, "Unknown place");
  if (pickup.id === destination.id) throw new HttpError(400, "Pickup and destination are the same");
  const persona = parsePersona(input.persona ?? null);
  const said = input.said?.trim() || null;
  const mood = input.mood?.trim() || (said ? parseFeeling(said) : null);
  const major = input.major?.trim() || null;
  const origin = { lat: pickup.lat, lng: pickup.lng };
  const goal = { lat: destination.lat, lng: destination.lng };
  let spare: SpareLevel | null = null;
  if (input.spareMinutes != null && Number.isFinite(input.spareMinutes)) {
    const rounded = Math.round(input.spareMinutes);
    if (!isSpareLevel(rounded)) throw new HttpError(400, "spareMinutes must be 0, 10, 15, 20, or 30");
    spare = rounded;
  } else if (said) {
    spare = parseSpareMinutes(said);
  }
  const prefs = { mood, persona, said, destinationName: destination.name };
  const driven = await driveBetween({ origin, destination: goal });
  const directMinutes = driven?.minutes ?? directMinutesFor(origin, goal);
  const planned =
    spare == null
      ? {
          directMinutes,
          direct: directRoadOption(origin, goal, directMinutes),
          options: roadsForTrip(origin, goal, prefs),
        }
      : roadsForSpare(origin, goal, spare, prefs);
  if (driven) {
    planned.direct.polyline = driven.polyline;
    planned.direct.durationMinutes = driven.minutes;
    planned.direct.subtitle = `${driven.minutes} min`;
    planned.directMinutes = driven.minutes;
    for (const option of planned.options) {
      if (option.id === "direct" || option.routeId === "direct") {
        option.polyline = driven.polyline;
        option.durationMinutes = driven.minutes;
        option.subtitle = `${driven.minutes} min`;
      }
    }
  }
  const options = planned.options;
  if (options.length === 0) throw new HttpError(400, "No road reaches that trip");
  const id = newRideId();
  const now = new Date().toISOString();
  const offer: Offer = {
    routeIds: options.map((option) => option.routeId).filter((routeId): routeId is string => Boolean(routeId)),
    options,
    driverNames: [],
    said,
    spareMinutes: spare,
    directMinutes: planned.directMinutes,
    direct: planned.direct,
    road: null,
    dispatch: null,
    roadAskedAt: now,
    dispatchAskedAt: null,
  };
  db()
    .prepare(
      `INSERT INTO rides (
        id, status, pickup, destination, mood, urgent, fare, accepted, persona, major, offer, created_at, updated_at
      ) VALUES (?, 'awaiting_road', ?, ?, ?, 0, NULL, 0, ?, ?, ?, ?, ?)`,
    )
    .run(id, pickup.name, destination.name, mood, persona, major, JSON.stringify(offer), now, now);
  noteLiveRide(id);
  const base = callbackBase(input.callbackBaseUrl);
  const delivery = await deliver(
    "GROK_WEBHOOK_URL_INTAKE",
    process.env.GROK_WEBHOOK_URL_INTAKE,
    {
      event: "intake.request",
      ride: {
        rideId: id,
        pickup: pickup.name,
        destination: destination.name,
        mood,
        spareMinutes: spare,
        directMinutes: planned.directMinutes,
        said,
        persona,
        major,
      },
      options: options.map((option) => ({
        routeId: option.routeId,
        name: option.title,
        extraMinutes: option.extraMinutes,
        price: fareParts(option.extraMinutes).label,
        tags: option.tags,
      })),
      callbackBaseUrl: base,
      instructions: intakeRequestInstructions(base, id, spare),
    },
    id,
  );
  if (!process.env.GROK_WEBHOOK_URL_INTAKE?.trim()) applyFallbackRoad(id);
  return { ride: toPublic(requireRide(id)), delivery };
}

export function acceptRoad(id: string, input: { routeId?: unknown; reason?: unknown }) {
  const routeId = typeof input.routeId === "string" ? input.routeId.trim() : "";
  const reason = typeof input.reason === "string" ? input.reason.trim() : "";
  if (!reason) {
    const message = "reason is required";
    logActivity({ kind: "agent", title: `Road rejected for ${id}`, detail: { status: 400, error: message }, rideId: id });
    throw new HttpError(400, message);
  }
  applyChosenRoad(id, routeId, reason.slice(0, 280), "grok");
  return toPublic(requireRide(id));
}

export async function confirmDispatch(id: string, options?: { callbackBaseUrl?: string }) {
  const ride = requireRide(id);
  if (ride.status !== "filed" || !ride.scenic?.routeId) throw new HttpError(409, "Pick a road before confirming");
  const now = new Date().toISOString();
  db().prepare("UPDATE rides SET status = 'awaiting_driver', plan = NULL, updated_at = ? WHERE id = ?").run(now, id);
  const pickupPlace = campusPlaceByName(ride.pickup);
  const roster = listDemoDrivers().filter((driver) => driver.duty === "free");
  const free = await Promise.all(
    roster.map(async (driver) => {
      const home = crewHome(driver.name);
      const estimate = home && pickupPlace ? await driveMinutes(home, pickupPlace) : null;
      return { name: driver.name, car: driver.car, minutesToPickup: estimate?.minutes ?? null };
    }),
  );
  const offer = readOffer(id);
  offer.driverNames = free.map((driver) => driver.name);
  offer.dispatchAskedAt = now;
  writeOffer(id, offer);
  const base = callbackBase(options?.callbackBaseUrl);
  const current = requireRide(id);
  const delivery = await deliver(
    "GROK_WEBHOOK_URL_DISPATCH",
    process.env.GROK_WEBHOOK_URL_DISPATCH,
    {
      event: "dispatch.requested",
      ride: {
        rideId: current.rideId,
        pickup: current.pickup,
        destination: current.destination,
        mood: current.mood,
        persona: current.persona,
        major: current.major,
        routeId: current.scenic?.routeId ?? ride.scenic.routeId,
        routeName: current.scenic?.title ?? ride.scenic.title,
        reason: current.scenic?.changeLine ?? null,
        fare: current.fare,
      },
      freeDrivers: free,
      soundtracks,
      callbackBaseUrl: base,
      instructions: dispatchRequestInstructions(base, id),
    },
    id,
  );
  if (!process.env.GROK_WEBHOOK_URL_DISPATCH?.trim()) await applyFallbackDispatch(id);
  return { ride: toPublic(requireRide(id)), delivery };
}

export async function assignDriver(id: string, input: Record<string, unknown>, source: DecisionSource = "grok") {
  const ride = requireRide(id);
  if (ride.status !== "awaiting_driver") throw new HttpError(409, "This ride is not waiting for a driver");
  const offer = readOffer(id);
  const driverName = typeof input.driverName === "string" ? input.driverName.trim() : "";
  if (!offer.driverNames.includes(driverName)) {
    const message = `driverName must be one of: ${offer.driverNames.join(", ") || "none"}`;
    logActivity({ kind: "agent", title: `Plan rejected for ${id}`, detail: { status: 400, error: message }, rideId: id });
    throw new HttpError(400, message);
  }
  const soundtrackId = typeof input.soundtrackId === "string" ? input.soundtrackId.trim() : "";
  const known = getSoundtrack(soundtrackId);
  if (!known) {
    const message = `soundtrackId must be one of: ${soundtracks.map((track) => track.soundtrackId).join(", ")}`;
    logActivity({ kind: "agent", title: `Plan rejected for ${id}`, detail: { status: 400, error: message }, rideId: id });
    throw new HttpError(400, message);
  }
  const brief = typeof input.brief === "string" ? input.brief.trim().slice(0, 400) : "";
  if (brief.length < 8) {
    logActivity({ kind: "agent", title: `Plan rejected for ${id}`, detail: { status: 400, error: "Brief is too short" }, rideId: id });
    throw new HttpError(400, "Brief is too short");
  }
  const pickupTime = typeof input.pickupTime === "string" ? input.pickupTime.trim().slice(0, 40) : "";
  if (!pickupTime) {
    logActivity({ kind: "agent", title: `Plan rejected for ${id}`, detail: { status: 400, error: "pickupTime is required" }, rideId: id });
    throw new HttpError(400, "pickupTime is required");
  }
  const latencyMs = offer.dispatchAskedAt ? Math.max(0, Date.now() - Date.parse(offer.dispatchAskedAt)) : 0;
  const plan = await withPickupEta(ride.pickup, {
    routeId: ride.scenic?.routeId || "huron-river-drive",
    soundtrackId: known.soundtrackId,
    soundtrackName: known.name,
    driverName,
    brief,
    pickupTime,
  });
  applyPlan(id, plan, { quiet: true });
  writeOffer(id, { ...readOffer(id), dispatch: { source, latencyMs } });
  const title =
    source === "grok"
      ? `Plan for ${id} · ${driverName} · Grok · ${secondsLabel(latencyMs)}s`
      : `Plan for ${id} · ${driverName} · Fallback`;
  logActivity({
    kind: "agent",
    title,
    detail: { source, latencyMs, driverName, soundtrackId: known.soundtrackId },
    rideId: id,
  });
  return toPublic(requireRide(id));
}

async function applyFallbackDispatch(id: string) {
  const ride = requireRide(id);
  if (ride.status !== "awaiting_driver" || ride.plan?.driverName) return;
  const offer = readOffer(id);
  const roster = listDemoDrivers();
  const driverName =
    offer.driverNames.find((name) => roster.some((driver) => driver.name === name && driver.duty === "free")) ??
    offer.driverNames[0] ??
    null;
  if (!driverName) {
    logActivity({ kind: "system", title: `Fallback dispatch for ${id} has no free driver`, rideId: id });
    return;
  }
  const sound = pickSoundtrackForPrefs({ mood: ride.mood, persona: ride.persona, direct: false });
  const routeName = ride.scenic?.title ?? "the road";
  const brief = writePersonaBrief({
    mood: ride.mood,
    persona: ride.persona,
    major: ride.major,
    occasion: ride.occasion,
    routeName,
    urgent: ride.urgent,
  });
  const guess = straightLineMinutes(crewHome(driverName), campusPlaceByName(ride.pickup));
  await assignDriver(
    id,
    {
      driverName,
      soundtrackId: sound.soundtrackId,
      brief,
      pickupTime: pickupLabel(new Date(Date.now() + (guess ?? 1) * 60 * 1000)),
    },
    "fallback",
  );
}

export async function sendWorkflowTest(workflow: "intake" | "dispatch", callbackBaseUrl?: string) {
  const started = await startIntake({
    pickupId: "union",
    destinationId: "pierpont",
    mood: "tired",
    persona: "current_student",
    said: "I am tired",
    callbackBaseUrl,
  });
  if (workflow === "intake") return { workflow, rideId: started.ride.rideId, delivery: started.delivery };
  if (started.ride.status === "awaiting_road") applyFallbackRoad(started.ride.rideId);
  const confirmed = await confirmDispatch(started.ride.rideId, { callbackBaseUrl });
  return { workflow, rideId: confirmed.ride.rideId, delivery: confirmed.delivery };
}

function stopsFromOption(option: RouteOption): ScenicStop[] {
  const curated = option.routeId ? loadCuratedRoutes().find((route) => route.routeId === option.routeId) : null;
  const points = (curated?.waypoints ?? []).slice(0, 3);
  if (points.length === 0) {
    const mid = option.polyline[Math.floor(option.polyline.length / 2)] ?? option.polyline[0];
    return [
      {
        id: "stop-1",
        name: option.title,
        short: option.title,
        lat: mid?.[0] ?? option.photoLat,
        lng: mid?.[1] ?? option.photoLng,
        tags: option.tags,
        blurb: option.reason,
        photo: {
          kind: "streetview",
          url: `/api/streetview?lat=${option.photoLat}&lng=${option.photoLng}&heading=${option.photoHeading}`,
          from: "#161618",
          to: "#1f1f22",
        },
      },
    ];
  }
  return points.map((point, index) => ({
    id: `stop-${index + 1}`,
    name: point.name,
    short: point.name,
    lat: point.lat,
    lng: point.lng,
    tags: point.tags ?? option.tags,
    blurb: point.blurb ?? option.reason,
    photo: {
      kind: "streetview" as const,
      url: `/api/streetview?lat=${point.lat}&lng=${point.lng}&heading=40`,
      from: "#161618",
      to: "#1f1f22",
    },
  }));
}

/** Book a ride from From/To + selected route option (A-to-B booking flow). */
export async function bookRide(input: {
  pickupId: string;
  destinationId: string;
  option: RouteOption;
  riderId?: string | null;
  callbackBaseUrl?: string;
  driverName?: string | null;
  mood?: string | null;
  persona?: string | null;
  major?: string | null;
  occasion?: string | null;
  said?: string | null;
}) {
  const pickup = getCampusPlace(input.pickupId);
  const destination = getCampusPlace(input.destinationId);
  if (!pickup || !destination) throw new HttpError(400, "Unknown place");
  if (!input.option?.polyline || input.option.polyline.length < 2) throw new HttpError(400, "Route geometry missing");

  const persona = parsePersona(input.persona ?? null);
  const mood =
    input.mood?.trim() ||
    (input.option.kind === "fastest" ? "direct" : input.option.tags.includes("lights") ? "celebrating" : "tired");
  const id = newRideId();
  const now = new Date().toISOString();
  const rawExtra = Math.max(0, Math.round(input.option.extraMinutes));
  const extra: 0 | 8 | 15 = rawExtra <= 0 ? 0 : rawExtra <= 10 ? 8 : 15;
  const rideType = input.option.kind === "fastest" ? "direct" : "scenic";
  const routeName = input.option.routeId ? getRoute(input.option.routeId)?.name ?? input.option.title : input.option.title;
  const sound = pickSoundtrackForPrefs({ mood, persona, direct: rideType === "direct" });
  const talk = talkForPrefs({ mood, urgent: false });
  const major = input.major?.trim() || null;
  const occasion = input.occasion?.trim() || null;
  const driverName = availableDriverName(input.driverName);
  const pickupMinutes = straightLineMinutes(crewHome(driverName), pickup);
  const plan: RidePlan = {
    routeId: input.option.routeId || (rideType === "direct" ? "fuller-direct" : "huron-river-drive"),
    soundtrackId: sound.soundtrackId,
    soundtrackName: sound.soundtrackName,
    driverName,
    brief: writePersonaBrief({ mood, persona, major, occasion, routeName, urgent: false }),
    pickupTime: pickupLabel(new Date(Date.now() + (pickupMinutes ?? 1) * 60 * 1000)),
    pickupMinutes,
    pickupEtaAt: pickupMinutes == null ? null : now,
  };
  const scenic: ScenicPlan = {
    title: routeName,
    destinationName: destination.name,
    pickupName: pickup.name,
    stops: stopsFromOption(input.option),
    routeId: input.option.routeId,
    polyline: input.option.polyline,
    geometry: input.option.routeId ? "curated" : "routes-api",
    directMinutes: Math.max(1, input.option.durationMinutes - input.option.extraMinutes),
    scenicMinutes: input.option.durationMinutes,
    deltaMinutes: input.option.extraMinutes,
    changeLine:
      input.option.reason && !input.option.reason.startsWith("Grok:")
        ? input.option.reason
        : quoteReason({ said: input.said, mood, persona, routeName }),
    prompts: [
      { label: "More nature", text: "more nature" },
      { label: "More lights", text: "more lights" },
      { label: "Quiet ride", text: "somewhere quiet" },
    ],
    tags: input.option.tags,
    avoid: [],
    targetMinutes: input.option.durationMinutes,
    quiet: talk === "silence",
  };

  db()
    .prepare(
      `INSERT INTO rides (
        id, status, pickup, destination, mood, talk, extra_minutes, ride_type, urgent, fare, accepted,
        plan, scenic, rider_id, persona, major, occasion, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      plan.driverName ? "assigned" : "filed",
      pickup.name,
      destination.name,
      mood,
      talk,
      extra,
      rideType,
      chooseFare(extra, false),
      JSON.stringify(plan),
      JSON.stringify(scenic),
      input.riderId ?? null,
      persona,
      major,
      occasion,
      now,
      now,
    );

  addMessage(
    id,
    "grok",
    plan.driverName
      ? scenic.changeLine ?? input.option.reason.replace(/^Grok:\s*/i, "Grok: ")
      : "Waiting for a free driver.",
  );
  followLiveRide(id, plan.driverName);
  logActivity({
    kind: "agent",
    title: `Booked ${friendlyBookLabel(pickup.name, destination.name)}`,
    detail: { pickup: pickup.name, destination: destination.name, option: input.option.id, persona, mood },
    rideId: id,
  });

  const filed = requireRide(id);
  const base = callbackBase(input.callbackBaseUrl);
  await deliver(
    "GROK_WEBHOOK_URL_DISPATCH",
    process.env.GROK_WEBHOOK_URL_DISPATCH,
    {
      event: "dispatch.filed",
      ride: toPublic(filed),
      catalog: catalogPayload(),
      soundtracks,
      drivers: listDemoDrivers().filter((driver) => driver.duty === "free").map((driver) => driver.name),
      callbackBaseUrl: base,
      instructions: dispatchInstructions(base, id),
    },
    id,
  );
  return toPublic(requireRide(id));
}

/** Give the oldest filed ride that still needs a driver to someone who just became free. */
export function claimWaitingRide(driverName: string) {
  const name = driverName.trim();
  if (!name) return null;
  const crew = listDemoDrivers().find((driver) => driver.name === name && driver.duty === "free");
  if (!crew) return null;
  const rows = db().prepare(`SELECT id FROM rides WHERE status = 'filed' ORDER BY created_at ASC`).all() as { id: string }[];
  for (const row of rows) {
    const ride = requireRide(row.id);
    if (ride.status !== "filed") continue;
    let plan = ride.plan;
    if (plan?.driverName) continue;
    if (!plan) {
      const filing = filingFromStored(ride);
      if (!filing) continue;
      plan = { ...buildPlan(filing), driverName: name };
    } else {
      plan = { ...plan, driverName: name };
    }
    const now = new Date().toISOString();
    const updated = db()
      .prepare(`UPDATE rides SET status = 'assigned', plan = ?, updated_at = ? WHERE id = ? AND status = 'filed'`)
      .run(JSON.stringify(plan), now, row.id);
    if (updated.changes !== 1) continue;
    const route = getRoute(plan.routeId);
    addMessage(
      row.id,
      "grok",
      confirmation({
        urgent: ride.urgent,
        driverName: name,
        routeName: route?.name ?? plan.routeId,
        soundtrackName: plan.soundtrackName,
        pickup: ride.pickup ?? "Central Campus",
        pickupTime: plan.pickupTime,
        fare: ride.fare ?? "",
      }),
    );
    logActivity({
      kind: "agent",
      title: `${name} is free · taking ${row.id}`,
      detail: { driverName: name },
      rideId: row.id,
    });
    followLiveRide(row.id, name);
    return toPublic(requireRide(row.id));
  }
  return null;
}

function friendlyBookLabel(pickup: string, destination: string) {
  return `${pickup} → ${destination}`;
}

function defaultMoodLine(mood: "nature" | "lights" | "quiet") {
  if (mood === "nature") return "The river on your left for 4 minutes.";
  if (mood === "lights") return "South Main lights, then the river road.";
  return "Quieter streets. River road ahead.";
}

/** Mid-ride mood request: updates the scenic road and opens a driver suggestion. */
export function requestRideMood(id: string, mood: "nature" | "lights" | "quiet", line?: string) {
  const ride = requireRide(id);
  if (ride.status !== "assigned" && ride.status !== "en_route") {
    throw new HttpError(409, "Ride is not active");
  }
  const curated =
    mood === "lights"
      ? loadCuratedRoutes().find((route) => route.routeId === "main-street-lights")
      : loadCuratedRoutes().find((route) => route.routeId === "huron-river-drive") ?? loadCuratedRoutes().find((route) => route.routeId === "arb-and-river");
  if (!curated) throw new HttpError(500, "Scenic catalog missing");

  const delta = curated.extraMinutes;
  const stops: ScenicStop[] = curated.waypoints.slice(0, 3).map((point, index) => ({
    id: `mood-${index + 1}`,
    name: point.name,
    short: point.name,
    lat: point.lat,
    lng: point.lng,
    tags: point.tags ?? curated.tags,
    blurb: curated.pitch,
    photo: {
      kind: "streetview",
      url: `/api/streetview?lat=${point.lat}&lng=${point.lng}&heading=40`,
      from: "#161618",
      to: "#1f1f22",
    },
  }));
  const scenic: ScenicPlan = {
    title: curated.name,
    destinationName: ride.scenic?.destinationName ?? ride.destination,
    pickupName: ride.scenic?.pickupName ?? ride.pickup,
    stops,
    routeId: curated.routeId,
    polyline: curated.polyline,
    geometry: "curated",
    directMinutes: ride.scenic?.directMinutes ?? null,
    scenicMinutes: curated.durationMinutes,
    deltaMinutes: delta,
    changeLine: mood === "nature" ? "Rider wants more nature" : mood === "lights" ? "Rider wants more lights" : "Rider wants a quiet ride",
    prompts: ride.scenic?.prompts ?? [],
    tags: curated.tags,
    avoid: [],
    targetMinutes: curated.durationMinutes,
    quiet: mood === "quiet",
  };
  saveScenic(id, scenic);

  // Keep every visible string on the new road (driver brief must not stay on Arb & River).
  if (ride.plan) {
    const plan: RidePlan = {
      ...ride.plan,
      routeId: curated.routeId,
      brief: `${curated.name}. Quiet ride.`,
    };
    db()
      .prepare("UPDATE rides SET plan = ?, updated_at = ? WHERE id = ?")
      .run(JSON.stringify(plan), new Date().toISOString(), id);
  }

  const suggestionText =
    mood === "nature"
      ? `Rider wants more nature · +${delta} min`
      : mood === "lights"
        ? `Rider wants more lights · +${delta} min`
        : `Rider wants a quiet ride · +${delta} min`;
  const added: RideSuggestion = {
    id: `s_${Date.now().toString(36)}`,
    text: suggestionText,
    status: "open",
    createdAt: new Date().toISOString(),
  };
  const suggestions = [...ride.suggestions.filter((item) => item.status === "open"), added].slice(-3);
  saveSuggestions(id, suggestions);
  addMessage(id, "grok", line?.trim() || defaultMoodLine(mood));
  logActivity({ kind: "agent", title: suggestionText, detail: { mood, routeId: curated.routeId }, rideId: id });
  return toPublic(requireRide(id));
}

export async function postRiderMessage(
  rideId: string | null,
  raw: string,
  options?: { skipFallback?: boolean; callbackBaseUrl?: string; riderId?: string | null },
) {
  const body = raw.trim();
  if (!body) throw new HttpError(400, "Message is empty");
  if (body.length > 500) throw new HttpError(400, "Message is too long");

  let id = rideId;
  if (!id) {
    id = newRideId();
    const now = new Date().toISOString();
    db()
      .prepare(
        "INSERT INTO rides (id, status, urgent, accepted, rider_id, created_at, updated_at) VALUES (?, 'talking', 0, 0, ?, ?, ?)",
      )
      .run(id, options?.riderId ?? null, now, now);
  }

  const ride = requireRide(id);
  if (ride.status === "done") throw new HttpError(409, "This ride is already done");
  if (options?.riderId && !ride.riderId) {
    db().prepare("UPDATE rides SET rider_id = ? WHERE id = ?").run(options.riderId, id);
  }
  addMessage(id, "rider", body);
  const current = requireRide(id);
  const base = callbackBase(options?.callbackBaseUrl);
  const delivery = deliver(
    "GROK_WEBHOOK_URL_INTAKE",
    process.env.GROK_WEBHOOK_URL_INTAKE,
    {
      event: "intake.message",
      ride: toPublic(current),
      message: { from: "rider", text: body },
      missing: missingFields(riderTranscript(current.messages)),
      callbackBaseUrl: base,
      instructions: intakeInstructions(base, id),
    },
    id,
  );
  if (!options?.skipFallback) {
    if (current.status === "talking") {
      if (shouldFallback(process.env.GROK_WEBHOOK_URL_INTAKE)) {
        await runConcierge(id, options?.callbackBaseUrl);
      } else {
        const turn = companionTurn(current, body);
        if (turn.reply) addMessage(id, "grok", turn.reply);
      }
    } else if (current.status !== "awaiting_road" && current.status !== "awaiting_driver") {
      const nowPlaying = await answerLiveRide(id, body);
      if (nowPlaying) {
        const ride = toPublic(requireRide(id));
        await Promise.race([delivery, new Promise((resolve) => setTimeout(resolve, 800))]);
        return { ...ride, nowPlaying };
      }
    }
  }
  await Promise.race([delivery, new Promise((resolve) => setTimeout(resolve, 800))]);
  return toPublic(requireRide(id));
}

async function answerLiveRide(id: string, text: string): Promise<SongHit | null> {
  const ride = requireRide(id);
  const turn = companionTurn(ride, text);
  if (turn.song) {
    const found = await findSong(turn.song.query);
    const reply = found ? `${found.title} by ${found.artist} is on.` : "I can't get that song on this ride.";
    addMessage(id, "grok", reply);
    logActivity({ kind: "agent", title: `Grok replied to ${id}`, detail: { reply, song: found }, rideId: id });
    return found;
  }
  if (turn.mood && (ride.status === "assigned" || ride.status === "en_route")) {
    requestRideMood(id, turn.mood);
    return null;
  }
  const reply = turn.reply ?? "I'm here. Tell me if you want the river, more lights, a quiet street, or a song.";
  addMessage(id, "grok", reply);
  logActivity({ kind: "agent", title: `Grok replied to ${id}`, detail: { reply }, rideId: id });
  return null;
}

function setStatus(id: string, status: RideStatus) {
  db().prepare("UPDATE rides SET status = ?, updated_at = ? WHERE id = ?").run(status, new Date().toISOString(), id);
}

export function applyAction(id: string, action: string, suggestionId?: string) {
  const ride = requireRide(id);
  if (action === "cancel") {
    if (ride.status === "done") throw new HttpError(409, "This ride is already done");
    if (ride.plan?.tripStarted) throw new HttpError(409, "The ride has started");
    const now = new Date().toISOString();
    db().prepare("UPDATE rides SET status = 'done', story = ?, updated_at = ? WHERE id = ?").run("Cancelled", now, id);
    if (ride.plan?.driverName) releaseDriverByName(ride.plan.driverName);
    logActivity({ kind: "system", title: `Rider cancelled ${id}`, rideId: id });
  } else if (action === "accept") {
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
    if (!ride.plan?.driverName) throw new HttpError(409, "No driver on this ride yet");
    if (!ride.plan.pickupArrived) throw new HttpError(409, "Mark arrived before starting the ride");
    if (ride.plan.tripStarted) throw new HttpError(409, "Ride already started");
    const startedAt = new Date().toISOString();
    const plan: RidePlan = { ...ride.plan, tripStarted: true, tripStartedAt: startedAt };
    db()
      .prepare("UPDATE rides SET plan = ?, status = ?, updated_at = ? WHERE id = ?")
      .run(JSON.stringify(plan), "en_route", startedAt, id);
    logActivity({ kind: "driver", title: `${ride.plan.driverName ?? "Driver"} started ${id}`, rideId: id });
  } else if (action === "arrived") {
    if (!ride.accepted) throw new HttpError(409, "Accept the ride first");
    if (!ride.plan?.driverName) throw new HttpError(409, "No driver on this ride yet");
    if (ride.status !== "assigned" && ride.status !== "en_route") {
      throw new HttpError(409, "This ride can't mark arrived");
    }
    if (!ride.plan) throw new HttpError(409, "This ride has no plan yet");
    const plan: RidePlan = { ...ride.plan, pickupArrived: true };
    db()
      .prepare("UPDATE rides SET plan = ?, status = ?, updated_at = ? WHERE id = ?")
      .run(JSON.stringify(plan), "en_route", new Date().toISOString(), id);
    logActivity({
      kind: "driver",
      title: `${ride.plan.driverName ?? "Driver"} arrived for ${id}`,
      rideId: id,
    });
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
  } else if (action === "accept-change") {
    const open = ride.suggestions.find((item) => item.status === "open" && (!suggestionId || item.id === suggestionId));
    if (!open || !ride.plan) throw new HttpError(409, "No change to accept");
    const nextRoute = ride.scenic?.routeId && getRoute(ride.scenic.routeId)?.road ? ride.scenic.routeId : ride.plan.routeId;
    const routeName = getRoute(nextRoute)?.name || ride.scenic?.title || "Scenic road";
    const brief = `${routeName}. Quiet ride.`;
    const suggestions = ride.suggestions.map((item) => (item.id === open.id ? { ...item, status: "accepted" as const } : item));
    const plan = { ...ride.plan, routeId: nextRoute, brief };
    db()
      .prepare("UPDATE rides SET plan = ?, suggestions = ?, updated_at = ? WHERE id = ?")
      .run(JSON.stringify(plan), JSON.stringify(suggestions), new Date().toISOString(), id);
    logActivity({ kind: "driver", title: `${ride.plan.driverName ?? "Driver"} took the new way on ${id}`, detail: { text: open.text }, rideId: id });
    addMessage(id, "grok", "Your driver has the new way.");
  } else if (action === "undo") {
    if (ride.story === "Cancelled") throw new HttpError(409, "This ride was cancelled");
    if (!ride.plan?.driverName) throw new HttpError(409, "No driver on this ride yet");
    const now = new Date().toISOString();
    if (ride.status === "done") {
      if (!ride.plan.tripStarted) throw new HttpError(409, "Nothing to undo");
      db().prepare("UPDATE rides SET status = 'en_route', story = NULL, updated_at = ? WHERE id = ?").run(now, id);
    } else if (ride.plan.tripStarted) {
      const plan: RidePlan = { ...ride.plan, tripStarted: false };
      delete plan.tripStartedAt;
      db()
        .prepare("UPDATE rides SET plan = ?, status = ?, updated_at = ? WHERE id = ?")
        .run(JSON.stringify(plan), ride.plan.pickupArrived ? "en_route" : "assigned", now, id);
    } else if (ride.plan.pickupArrived) {
      const plan: RidePlan = { ...ride.plan, pickupArrived: false };
      db()
        .prepare("UPDATE rides SET plan = ?, status = 'assigned', updated_at = ? WHERE id = ?")
        .run(JSON.stringify(plan), now, id);
    } else if (ride.accepted) {
      db().prepare("UPDATE rides SET accepted = 0, updated_at = ? WHERE id = ?").run(now, id);
    } else {
      throw new HttpError(409, "Nothing to undo");
    }
    logActivity({ kind: "driver", title: `${ride.plan.driverName} stepped back on ${id}`, rideId: id });
  } else if (action === "complete") {
    if (ride.status !== "en_route") throw new HttpError(409, "Start the ride before completing it");
    if (!ride.plan?.driverName) throw new HttpError(409, "No driver on this ride yet");
    if (!ride.plan.tripStarted) throw new HttpError(409, "Start the ride before completing it");
    const story = postcardLine(ride);
    db()
      .prepare("UPDATE rides SET status = 'done', story = ?, updated_at = ? WHERE id = ?")
      .run(story, new Date().toISOString(), id);
    logActivity({ kind: "driver", title: `${ride.plan?.driverName ?? "Driver"} completed ${id}`, rideId: id });
  } else {
    throw new HttpError(400, "Unknown action");
  }
  return toPublic(requireRide(id));
}
