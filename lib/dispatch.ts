import { directRouteFor, getDriver, getRoute, getSoundtrack } from "@/lib/catalog";
import { pickFreeDriver } from "@/lib/demo/drivers";
import { HttpError } from "@/lib/errors";
import { pickupLabel } from "@/lib/format";
import { pickSoundtrackForPrefs, routePreference, writePersonaBrief } from "@/lib/persona-route";
import type { Filing, RidePlan, RouteRecord, StoredRide } from "@/lib/types";

export function chooseRoute(
  filing: Pick<Filing, "destination" | "extraMinutes" | "rideType" | "urgent"> &
    Partial<Pick<Filing, "mood" | "persona">>,
) {
  if (filing.urgent || filing.rideType === "direct" || filing.extraMinutes === 0) {
    const direct = directRouteFor(filing.destination);
    if (!direct) throw new HttpError(400, "No direct route for that destination");
    return direct;
  }
  const preferredIds = routePreference({
    mood: filing.mood,
    persona: filing.persona ?? null,
  });
  for (const routeId of preferredIds) {
    const matched = getRoute(routeId);
    if (matched && !matched.direct && routeFitsDestination(matched.routeId, filing.destination)) return matched;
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

function routeFitsDestination(routeId: string, destination: string) {
  const dest = destination.toLowerCase();
  const north = /duderstadt|north campus|pierpont|bonisteel/.test(dest);
  const ross = /ross/.test(dest);
  const south = /stadium|big house/.test(dest);
  if (north) return routeId !== "washtenaw-hill-burns-park";
  if (ross || south) return routeId === "washtenaw-hill-burns-park";
  if (/bursley/.test(dest)) return routeId === "geddes-dixboro" || routeId === "arb-and-river";
  if (/gallup|kerrytown|barton|amtrak|blake|main street/.test(dest)) return false;
  return true;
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

export function writeBrief(input: {
  mood: string | null;
  talk: Filing["talk"];
  route: RouteRecord;
  urgent: boolean;
  persona?: Filing["persona"];
  major?: string | null;
  occasion?: string | null;
}) {
  if (input.urgent) {
    return "Does not feel safe. Direct route only. No soundtrack. No extra time. Don't make them talk.";
  }
  return writePersonaBrief({
    mood: input.mood,
    persona: input.persona ?? null,
    major: input.major ?? null,
    occasion: input.occasion ?? null,
    routeName: input.route.direct ? "Direct route" : input.route.name,
    urgent: input.urgent,
  });
}

export function buildPlan(filing: Filing): RidePlan {
  const route = chooseRoute(filing);
  const sound = pickSoundtrackForPrefs({
    mood: filing.mood,
    persona: filing.persona ?? null,
    direct: filing.urgent || route.direct || filing.rideType === "direct",
    urgent: filing.urgent,
  });
  const driverName = pickFreeDriver()?.name ?? null;
  return {
    routeId: route.routeId,
    soundtrackId: sound.soundtrackId,
    soundtrackName: sound.soundtrackName,
    driverName,
    brief: writeBrief({
      mood: filing.mood,
      talk: filing.talk,
      route,
      urgent: filing.urgent,
      persona: filing.persona,
      major: filing.major,
      occasion: filing.occasion,
    }),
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
