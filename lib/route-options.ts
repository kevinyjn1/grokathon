import { loadCuratedRoutes, type CuratedRoute } from "@/lib/curated-routes";
import { quoteReason, routePreference } from "@/lib/persona-route";
import { straightLineMinutes } from "@/lib/pickup-eta";
import { mapsServerKey } from "@/lib/places";
import { decodePolyline, drawableRoadLine } from "@/lib/road-line";
import { type RouteOption } from "@/lib/route-option-types";
import type { SpareLevel } from "@/lib/spare";
import type { RiderPersona } from "@/lib/types";

export type RoutePrefs = {
  mood?: string | null;
  persona?: RiderPersona | null;
  said?: string | null;
  destinationName?: string | null;
};

export type { RouteOption } from "@/lib/route-option-types";
export { pickByMood } from "@/lib/route-option-types";

type LatLng = { lat: number; lng: number };

type GoogleRoute = {
  duration?: string;
  distanceMeters?: number;
  polyline?: { encodedPolyline?: string };
};

function minutesOf(duration: string | undefined) {
  if (!duration) return null;
  const match = /^(\d+(?:\.\d+)?)s$/.exec(duration);
  if (!match) return null;
  return Math.max(1, Math.round(Number(match[1]) / 60));
}

function haversineMeters(a: LatLng, b: LatLng) {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

function nearEndpoint(route: CuratedRoute, origin: LatLng, destination: LatLng) {
  const start = route.polyline[0];
  const end = route.polyline[route.polyline.length - 1];
  if (!start || !end) return false;
  const startOk = haversineMeters(origin, { lat: start[0], lng: start[1] }) < 2500;
  const endOk = haversineMeters(destination, { lat: end[0], lng: end[1] }) < 2500;
  return startOk && endOk;
}

function photoFor(route: CuratedRoute) {
  const waypoint = route.waypoints[0] ?? null;
  if (waypoint) return { lat: waypoint.lat, lng: waypoint.lng, heading: 40 };
  const mid = route.polyline[Math.floor(route.polyline.length / 2)];
  return { lat: mid[0], lng: mid[1], heading: 40 };
}

function reasonFor(route: CuratedRoute) {
  if (route.routeId === "huron-river-drive") return "Grok: The river on your left for 4 minutes.";
  if (route.routeId === "arb-and-river") return "Grok: A little greener, only 4 minutes more.";
  if (route.routeId === "main-street-lights") return "Grok: Holiday lights on South Main.";
  if (route.routeId === "washtenaw-hill-burns-park") return "Grok: Hill Street houses and the Rock.";
  if (route.routeId === "geddes-dixboro") return "Grok: Country stretch on Dixboro.";
  return `Grok: ${route.name}.`;
}

async function googleOptions(origin: LatLng, destination: LatLng): Promise<RouteOption[]> {
  const key = mapsServerKey();
  if (!key || process.env.LONG_WAY_SKIP_REMOTE === "1") return [];
  try {
    const response = await fetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "X-Goog-Api-Key": key,
        "X-Goog-FieldMask": "routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline",
      },
      body: JSON.stringify({
        origin: { location: { latLng: { latitude: origin.lat, longitude: origin.lng } } },
        destination: { location: { latLng: { latitude: destination.lat, longitude: destination.lng } } },
        travelMode: "DRIVE",
        routingPreference: "TRAFFIC_UNAWARE",
        computeAlternativeRoutes: true,
      }),
      signal: AbortSignal.timeout(3500),
    });
    if (!response.ok) return [];
    const body = (await response.json()) as { routes?: GoogleRoute[] };
    const routes = body.routes ?? [];
    const options: RouteOption[] = [];
    routes.forEach((route, index) => {
      const encoded = route.polyline?.encodedPolyline;
      if (!encoded) return;
      const polyline = drawableRoadLine(decodePolyline(encoded));
      const durationMinutes = minutesOf(route.duration);
      if (!polyline || durationMinutes == null) return;
      const mid = polyline[Math.floor(polyline.length / 2)];
      options.push({
        id: `google-${index}`,
        kind: index === 0 ? "fastest" : "scenic",
        title: index === 0 ? "Fastest" : "Alternate",
        subtitle: index === 0 ? `${durationMinutes} min` : `Alt · ${durationMinutes} min`,
        durationMinutes,
        distanceMeters: route.distanceMeters ?? null,
        extraMinutes: 0,
        polyline,
        routeId: null,
        reason: index === 0 ? "Grok: Straightest roads right now." : "Grok: Another street path.",
        photoLat: mid[0],
        photoLng: mid[1],
        photoHeading: 20,
        tags: index === 0 ? ["direct"] : ["alternate"],
      });
    });
    return options;
  } catch {
    return [];
  }
}

function endpointGap(route: CuratedRoute, origin: LatLng, destination: LatLng) {
  const start = route.polyline[0];
  const end = route.polyline[route.polyline.length - 1];
  if (!start || !end) return Number.POSITIVE_INFINITY;
  return (
    haversineMeters(origin, { lat: start[0], lng: start[1] }) +
    haversineMeters(destination, { lat: end[0], lng: end[1] })
  );
}

function asScenicOption(route: CuratedRoute, fastestMinutes: number | null, reason: string, closest: boolean): RouteOption {
  const duration = route.durationMinutes ?? (fastestMinutes ?? 12) + route.extraMinutes;
  const photo = photoFor(route);
  const extra = fastestMinutes != null ? Math.max(route.extraMinutes, duration - fastestMinutes) : route.extraMinutes;
  return {
    id: route.routeId,
    kind: "scenic",
    title: route.name,
    subtitle: `${route.name} (+${extra} min)`,
    durationMinutes: duration,
    distanceMeters: null,
    extraMinutes: extra,
    polyline: route.polyline,
    routeId: route.routeId,
    reason,
    photoLat: photo.lat,
    photoLng: photo.lng,
    photoHeading: photo.heading,
    tags: closest ? ["closest", ...route.tags] : route.tags,
  };
}

function scenicOptions(
  origin: LatLng,
  destination: LatLng,
  fastestMinutes: number | null,
  prefs?: RoutePrefs,
): RouteOption[] {
  const catalog = loadCuratedRoutes().filter((route) => !route.direct);
  const reaching = catalog.filter((route) => nearEndpoint(route, origin, destination));
  const order = routePreference({ mood: prefs?.mood, persona: prefs?.persona ?? null });
  const rank = (route: CuratedRoute) => {
    const index = order.indexOf(route.routeId);
    return index === -1 ? order.length + 1 : index;
  };
  const pool = reaching.length
    ? [...reaching].sort((a, b) => rank(a) - rank(b))
    : catalog
        .slice()
        .sort((a, b) => endpointGap(a, origin, destination) - endpointGap(b, origin, destination))
        .slice(0, 1);
  if (!pool.length) return [];
  const ideal = catalog.find((route) => route.routeId === order[0]) ?? null;
  const picked = pool[0];
  const reaches = reaching.some((route) => route.routeId === picked.routeId);
  const idealReached = ideal ? reaching.some((route) => route.routeId === ideal.routeId) : true;
  const personalized = Boolean(prefs?.mood || prefs?.persona || prefs?.said);
  return pool.map((route, index) => {
    const reason =
      index === 0 && personalized
        ? quoteReason({
            said: prefs?.said,
            mood: prefs?.mood,
            persona: prefs?.persona ?? null,
            routeName: route.name,
            idealName: ideal && !idealReached ? ideal.name : null,
            reaches: reaches && idealReached,
            destinationName: prefs?.destinationName,
          })
        : reasonFor(route);
    return asScenicOption(route, fastestMinutes, reason, !reaches && index === 0);
  });
}

/** Filmed roads that can serve this pickup and destination. Same list the Intake webhook sends. */
export function roadsForTrip(origin: LatLng, destination: LatLng, prefs?: RoutePrefs): RouteOption[] {
  return scenicOptions(origin, destination, null, prefs).filter((item) => item.routeId);
}

function lineBetween(origin: LatLng, destination: LatLng): [number, number][] {
  const steps = 6;
  const line: [number, number][] = [];
  for (let index = 0; index <= steps; index += 1) {
    const t = index / steps;
    line.push([
      origin.lat + (destination.lat - origin.lat) * t,
      origin.lng + (destination.lng - origin.lng) * t,
    ]);
  }
  return line;
}

/** Direct minutes implied by the filmed roads, or a straight-line drive when none reach. */
export function directMinutesFor(origin: LatLng, destination: LatLng) {
  const implied = roadsForTrip(origin, destination)
    .map((option) => option.durationMinutes - option.extraMinutes)
    .filter((minutes) => Number.isFinite(minutes) && minutes >= 1);
  if (implied.length > 0) return Math.max(1, Math.round(Math.min(...implied)));
  return straightLineMinutes(origin, destination) ?? 8;
}

export function directRoadOption(origin: LatLng, destination: LatLng, minutes: number): RouteOption {
  const line = lineBetween(origin, destination);
  const mid = line[Math.floor(line.length / 2)] ?? [origin.lat, origin.lng];
  return {
    id: "direct",
    kind: "fastest",
    title: "Straight there",
    subtitle: `${minutes} min`,
    durationMinutes: minutes,
    distanceMeters: null,
    extraMinutes: 0,
    polyline: line,
    routeId: "direct",
    reason: "Straight there.",
    photoLat: mid[0],
    photoLng: mid[1],
    photoHeading: 0,
    tags: ["direct"],
  };
}

/**
 * Roads Grok may choose for this spare time.
 * Zero spare minutes offers only the direct ride.
 * A longer spare time keeps the roads that use that time, so 10 and 30 cannot be the same short detour.
 * Grok still picks which of those roads.
 */
export function roadsForSpare(origin: LatLng, destination: LatLng, spare: SpareLevel, prefs?: RoutePrefs) {
  const directMinutes = directMinutesFor(origin, destination);
  const direct = directRoadOption(origin, destination, directMinutes);
  if (spare === 0) return { directMinutes, direct, options: [direct] };
  const legal = roadsForTrip(origin, destination, prefs).filter(
    (option) => option.extraMinutes > 0 && option.extraMinutes <= spare,
  );
  if (legal.length === 0) return { directMinutes, direct, options: [direct] };
  const longest = Math.max(...legal.map((option) => option.extraMinutes));
  const floor = Math.max(1, longest - 8);
  const options = legal
    .filter((option) => option.extraMinutes >= floor)
    .sort((a, b) => b.extraMinutes - a.extraMinutes || a.title.localeCompare(b.title));
  return { directMinutes, direct, options };
}

export async function computeRouteOptions(
  origin: LatLng,
  destination: LatLng,
  prefs?: RoutePrefs,
): Promise<RouteOption[]> {
  const google = await googleOptions(origin, destination);
  const fastest = google.find((item) => item.kind === "fastest") ?? google[0] ?? null;
  const scenic = scenicOptions(origin, destination, fastest?.durationMinutes ?? null, prefs);

  const options: RouteOption[] = [];
  if (fastest) {
    options.push({
      ...fastest,
      kind: "fastest",
      title: "Fastest",
      subtitle: `${fastest.durationMinutes} min`,
      extraMinutes: 0,
    });
  } else if (scenic[0]) {
    const base = Math.max(1, scenic[0].durationMinutes - scenic[0].extraMinutes);
    options.push({
      id: "fallback-fast",
      kind: "fastest",
      title: "Fastest",
      subtitle: `${base} min`,
      durationMinutes: base,
      distanceMeters: null,
      extraMinutes: 0,
      polyline: scenic[0].polyline.slice(0, Math.max(2, Math.floor(scenic[0].polyline.length * 0.35))),
      routeId: null,
      reason: "Grok: Short path when Google is offline.",
      photoLat: origin.lat,
      photoLng: origin.lng,
      photoHeading: 0,
      tags: ["direct"],
    });
  }

  for (const item of scenic) {
    if (options.some((existing) => existing.routeId && existing.routeId === item.routeId)) continue;
    options.push(item);
  }

  if (options.length < 2 && google[1]) options.push({ ...google[1], kind: "scenic", title: "Scenic" });
  return options;
}

