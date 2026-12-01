import { directRouteFor, getDriver, getRoute, getSoundtrack } from "@/lib/catalog";
import { HttpError } from "@/lib/errors";
import { pickupLabel } from "@/lib/format";
import type { Filing, RidePlan, RouteRecord, StoredRide } from "@/lib/types";

export function chooseRoute(filing: Pick<Filing, "destination" | "extraMinutes" | "rideType" | "urgent">) {
  if (filing.urgent || filing.rideType === "direct" || filing.extraMinutes === 0) {
    const direct = directRouteFor(filing.destination);
    if (!direct) throw new HttpError(400, "No direct route for that destination");
    return direct;
  }
  if (filing.destination === "Duderstadt" && filing.extraMinutes >= 15) {
    return preferRoute("huron-river-drive", "argo");
  }
  if (filing.destination === "Duderstadt") return preferRoute("arb-and-river", "arboretum");
  if (filing.destination === "Bursley") return preferRoute("geddes-dixboro", "bursley");
  if (/ross/i.test(filing.destination)) return preferRoute("washtenaw-hill-burns-park");
  if (/union|kerrytown/i.test(filing.destination)) return preferRoute("main-street-lights");
  const direct = directRouteFor(filing.destination);
  if (!direct) throw new HttpError(400, "No route for that destination");
  return direct;
}

function preferRoute(...routeIds: string[]) {
  for (const routeId of routeIds) {
    const route = getRoute(routeId);
    if (route) return route;
  }
  throw new HttpError(500, `Route catalog is missing ${routeIds.join(" / ")}`);
}

function mustRoute(routeId: string) {
  return preferRoute(routeId);
}

export function pickSoundtrack(mood: string | null) {
  if (mood === "anxious") return getSoundtrack("still-water");
  if (mood === "bright") return getSoundtrack("window-down");
  return getSoundtrack("soft-landing");
}

export function writeBrief(input: { mood: string | null; talk: Filing["talk"]; route: RouteRecord; urgent: boolean }) {
  if (input.urgent) {
    return "Does not feel safe. Direct route only. No soundtrack. No extra time. Don't make them talk.";
  }
  const mood = input.mood ? sentence(input.mood) : "No mood noted.";
  const talk =
    input.talk === "silence"
      ? "Stay quiet unless they start."
      : input.talk === "if_they_start"
        ? "Talk only if they start."
        : "They're up for a chat.";
  const road =
    input.route.direct || input.route.extraMinutes === 0
      ? "Direct route."
      : input.route.routeId === "arboretum"
        ? "River way adds about 11 minutes."
        : `${input.route.name} adds about ${input.route.extraMinutes} minutes.`;
  return `${mood} ${talk} ${road}`;
}

function sentence(mood: string) {
  const text = mood.trim();
  const lead = text.charAt(0).toUpperCase() + text.slice(1);
  return /[.!?]$/.test(lead) ? lead : `${lead}.`;
}

export function buildPlan(filing: Filing): RidePlan {
  const route = chooseRoute(filing);
  const soundtrack = filing.rideType === "reset" && !filing.urgent && !route.direct ? pickSoundtrack(filing.mood) : null;
  const driverName = filing.urgent ? "Jordan" : filing.rideType === "reset" ? "Maya" : "Alex";
  return {
    routeId: route.routeId,
    soundtrackId: soundtrack?.soundtrackId ?? null,
    soundtrackName: soundtrack?.name ?? null,
    driverName,
    brief: writeBrief({ mood: filing.mood, talk: filing.talk, route, urgent: filing.urgent }),
    pickupTime: pickupLabel(new Date(Date.now() + 4 * 60 * 1000)),
  };
}

export function planFrom(ride: StoredRide, input: Record<string, unknown>): RidePlan {
  const routeId = typeof input.routeId === "string" ? input.routeId.trim() : "";
  const route = getRoute(routeId);
  if (!route) throw new HttpError(400, "Unknown route");
  if (ride.destination && route.destination !== ride.destination) {
    throw new HttpError(400, "That route does not end at this destination");
  }
  if ((ride.urgent || ride.rideType === "direct") && !route.direct) {
    throw new HttpError(400, "This ride has to stay on a direct route");
  }

  const forceQuiet = ride.urgent || ride.rideType === "direct" || route.direct;
  let soundtrackId = typeof input.soundtrackId === "string" ? input.soundtrackId.trim() : "";
  let soundtrackName = typeof input.soundtrackName === "string" ? input.soundtrackName.trim() : "";
  if (forceQuiet || input.soundtrackId === null) {
    soundtrackId = "";
    soundtrackName = "";
  } else if (!soundtrackId && ride.rideType === "reset") {
    const picked = pickSoundtrack(ride.mood);
    soundtrackId = picked?.soundtrackId ?? "";
    soundtrackName = picked?.name ?? "";
  } else if (soundtrackId) {
    const known = getSoundtrack(soundtrackId);
    if (!known) throw new HttpError(400, "Unknown soundtrack");
    soundtrackName = soundtrackName || known.name;
  }

  const driverName = typeof input.driverName === "string" ? input.driverName.trim() : "";
  if (!getDriver(driverName)) throw new HttpError(400, "Unknown driver");
  const brief = typeof input.brief === "string" ? input.brief.trim().slice(0, 400) : "";
  if (brief.length < 8) throw new HttpError(400, "Brief is too short");
  const pickupTime = typeof input.pickupTime === "string" ? input.pickupTime.trim().slice(0, 40) : "";
  if (!pickupTime) throw new HttpError(400, "pickupTime is required");

  return {
    routeId: route.routeId,
    soundtrackId: soundtrackId || null,
    soundtrackName: soundtrackName || null,
    driverName,
    brief,
    pickupTime,
  };
}

export function shortenedBrief(brief: string) {
  const core = brief
    .replace(/\s*River way adds about \d+ minutes\./gi, "")
    .replace(/\s*[A-Za-z][\w' ]* adds about \d+ minutes\./g, "")
    .replace(/\s*Direct route\./gi, "")
    .replace(/\s*Shortened from the long way\./gi, "")
    .trim();
  return `${core} Direct route. Shortened from the long way.`.replace(/\s+/g, " ").trim();
}
