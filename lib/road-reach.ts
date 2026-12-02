import { loadCuratedRoutes, type CuratedRoute } from "@/lib/curated-routes";
import { quoteReason } from "@/lib/persona-route";
import { densifyRoadLine, drawableRoadLine } from "@/lib/road-line";
import { distanceMeters, type LatLng } from "@/lib/route-path";
import { directRoadOption, type RouteOption, type RoutePrefs } from "@/lib/route-options";
import type { SpareLevel } from "@/lib/spare";
import { agreedMinutes } from "@/lib/trip-minutes";

export const REACH_METERS = 150;
const SNAP_METERS = 400;

export type RoadLeg = { polyline: [number, number][]; minutes: number };

type Connect = (from: LatLng, to: LatLng) => RoadLeg | null;

function asPoint(pair: [number, number]): LatLng {
  return { lat: pair[0], lng: pair[1] };
}

export function pointDistance(polyline: [number, number][], target: LatLng, end: boolean) {
  const point = end ? polyline[polyline.length - 1] : polyline[0];
  if (!point) return Number.POSITIVE_INFINITY;
  return distanceMeters(asPoint(point), target);
}

export function reachesPlace(polyline: [number, number][] | null | undefined, target: LatLng, end: boolean) {
  if (!polyline || polyline.length < 2) return false;
  return pointDistance(polyline, target, end) <= REACH_METERS;
}

/** Scenic trace first, then the real legs that tie it to this pickup and destination. */
export function joinRoad(parts: [number, number][][]): [number, number][] | null {
  const merged: [number, number][] = [];
  for (const part of parts) {
    if (part.length < 2) return null;
    for (const point of part) {
      const last = merged[merged.length - 1];
      if (last && Math.abs(last[0] - point[0]) < 1e-7 && Math.abs(last[1] - point[1]) < 1e-7) continue;
      merged.push(point);
    }
  }
  if (merged.length < 2) return null;
  const drawn = drawableRoadLine(merged);
  const end = merged[merged.length - 1];
  if (drawn && pointDistance(drawn, asPoint(end), true) <= REACH_METERS) return drawn;
  const dense = densifyRoadLine(merged);
  if (dense.length < 6) return null;
  if (!reachesPlace(dense, asPoint(end), true)) return null;
  return dense;
}

/** A driving leg can stop on the nearest road. Pull its ends onto the pins when the gap is short. */
function snapLeg(leg: RoadLeg, from: LatLng, to: LatLng): RoadLeg | null {
  if (leg.polyline.length < 2) return null;
  const line = leg.polyline.slice();
  const startGap = distanceMeters(asPoint(line[0]), from);
  const endGap = distanceMeters(asPoint(line[line.length - 1]), to);
  if (startGap > SNAP_METERS || endGap > SNAP_METERS) return null;
  if (startGap > 1) line.unshift([from.lat, from.lng]);
  if (endGap > 1) line.push([to.lat, to.lng]);
  return { polyline: line, minutes: leg.minutes };
}

function extendRoute(
  route: CuratedRoute,
  origin: LatLng,
  destination: LatLng,
  directMinutes: number,
  spare: number | null,
  connect: Connect,
  prefs?: RoutePrefs,
): RouteOption | null {
  const scenic = route.polyline;
  if (scenic.length < 2) return null;
  const start = asPoint(scenic[0]);
  const end = asPoint(scenic[scenic.length - 1]);
  const parts: [number, number][][] = [];
  if (distanceMeters(origin, start) > REACH_METERS) {
    const lead = snapLeg(connect(origin, start) ?? { polyline: [], minutes: 0 }, origin, start);
    if (!lead || !reachesPlace(lead.polyline, origin, false) || !reachesPlace(lead.polyline, start, true)) return null;
    parts.push(lead.polyline);
  }
  parts.push(scenic);
  if (distanceMeters(end, destination) > REACH_METERS) {
    const tail = snapLeg(connect(end, destination) ?? { polyline: [], minutes: 0 }, end, destination);
    if (!tail || !reachesPlace(tail.polyline, end, false) || !reachesPlace(tail.polyline, destination, true)) return null;
    parts.push(tail.polyline);
  }
  const polyline = joinRoad(parts);
  if (!polyline || !reachesPlace(polyline, origin, false) || !reachesPlace(polyline, destination, true)) return null;
  const extra = Math.max(0, Math.round(route.extraMinutes));
  if (spare != null && extra > spare) return null;
  if (extra <= 0) return null;
  const agreed = agreedMinutes(directMinutes, extra);
  const reason = quoteReason({
    said: prefs?.said,
    mood: prefs?.mood,
    persona: prefs?.persona ?? null,
    routeName: route.name,
    destinationName: prefs?.destinationName,
    reaches: true,
  });
  return {
    id: route.routeId,
    kind: "scenic",
    title: route.name,
    subtitle: `${route.name} (+${agreed.extra} min)`,
    durationMinutes: agreed.total,
    distanceMeters: null,
    extraMinutes: agreed.extra,
    polyline,
    routeId: route.routeId,
    reason,
    photoLat: route.waypoints[0]?.lat ?? scenic[Math.floor(scenic.length / 2)][0],
    photoLng: route.waypoints[0]?.lng ?? scenic[Math.floor(scenic.length / 2)][1],
    photoHeading: 40,
    tags: route.tags,
  };
}

/**
 * Roads Grok may be offered for this pickup and destination.
 * Each scenic road is the filmed trace plus a real leg from the pickup and a real leg to the destination.
 * A road that cannot be tied to both ends, or that does not fit the spare minutes, is left out.
 */
export function offerReachingRoadsFromLegs(input: {
  origin: LatLng;
  destination: LatLng;
  directMinutes: number;
  spare: SpareLevel | null;
  prefs?: RoutePrefs;
  connect: Connect;
}): { directMinutes: number; direct: RouteOption; options: RouteOption[] } {
  const directLeg = snapLeg(input.connect(input.origin, input.destination) ?? { polyline: [], minutes: 0 }, input.origin, input.destination);
  const directLine =
    directLeg && reachesPlace(directLeg.polyline, input.origin, false) && reachesPlace(directLeg.polyline, input.destination, true)
      ? directLeg.polyline
      : null;
  const agreedDirect = agreedMinutes(input.directMinutes, 0);
  const direct = directRoadOption(input.origin, input.destination, agreedDirect.direct);
  if (directLine) direct.polyline = directLine;
  direct.durationMinutes = agreedDirect.total;
  direct.extraMinutes = 0;
  direct.subtitle = `${agreedDirect.direct} min`;
  if (input.spare === 0) return { directMinutes: agreedDirect.direct, direct, options: [direct] };

  const scenic = loadCuratedRoutes()
    .filter((route) => !route.direct)
    .map((route) => extendRoute(route, input.origin, input.destination, agreedDirect.direct, input.spare, input.connect, input.prefs))
    .filter((option): option is RouteOption => Boolean(option));
  if (scenic.length === 0) return { directMinutes: agreedDirect.direct, direct, options: [direct] };
  const longest = Math.max(...scenic.map((option) => option.extraMinutes));
  const floor = Math.max(1, longest - 8);
  const options = scenic
    .filter((option) => option.extraMinutes >= floor)
    .sort((a, b) => b.extraMinutes - a.extraMinutes || a.title.localeCompare(b.title));
  return { directMinutes: agreedDirect.direct, direct, options };
}

export async function offerReachingRoads(input: {
  origin: LatLng;
  destination: LatLng;
  directMinutes: number;
  spare: SpareLevel | null;
  prefs?: RoutePrefs;
  connect: (from: LatLng, to: LatLng) => Promise<RoadLeg | null>;
}) {
  const pairs: [LatLng, LatLng][] = [[input.origin, input.destination]];
  for (const route of loadCuratedRoutes()) {
    if (route.direct || route.polyline.length < 2) continue;
    const start = asPoint(route.polyline[0]);
    const end = asPoint(route.polyline[route.polyline.length - 1]);
    if (distanceMeters(input.origin, start) > REACH_METERS) pairs.push([input.origin, start]);
    if (distanceMeters(end, input.destination) > REACH_METERS) pairs.push([end, input.destination]);
  }
  const legs = new Map<string, RoadLeg | null>();
  await Promise.all(
    pairs.map(async ([from, to]) => {
      const key = `${from.lat.toFixed(5)},${from.lng.toFixed(5)}>${to.lat.toFixed(5)},${to.lng.toFixed(5)}`;
      if (legs.has(key)) return;
      legs.set(key, null);
      legs.set(key, await input.connect(from, to));
    }),
  );
  return offerReachingRoadsFromLegs({
    ...input,
    connect: (from, to) => legs.get(`${from.lat.toFixed(5)},${from.lng.toFixed(5)}>${to.lat.toFixed(5)},${to.lng.toFixed(5)}`) ?? null,
  });
}
