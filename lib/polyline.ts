import raw from "@/data/routes.json";
import { densifyRoadLine, withoutSelfCrossings } from "@/lib/road-line";
import { distanceMeters, type LatLng } from "@/lib/route-path";

export type GlideSight = {
  name: string;
  lat: number;
  lng: number;
  tags: string[];
  caption?: string;
  blurb?: string;
  lookLat?: number;
  lookLng?: number;
};

export type GlideRoute = {
  routeId: string;
  name: string;
  pitch: string;
  destination: string;
  tags: string[];
  moods: string[];
  extraMinutes: number;
  durationMinutes: number | null;
  direct: boolean;
  legs: string[];
  coordinates: [number, number][];
  sights: GlideSight[];
  road: true;
};

type RawRoute = {
  id?: string;
  routeId?: string;
  name?: string;
  pitch?: string;
  destination?: string;
  tags?: string[];
  moods?: string[];
  extraMinutes?: number;
  durationMinutes?: number;
  direct?: boolean;
  waypoints?: Array<{
    name?: string;
    lat?: number;
    lng?: number;
    tags?: string[];
    caption?: string;
    blurb?: string;
    look?: { lat?: number; lng?: number };
  }>;
  coordinates?: [number, number][];
  polyline?: [number, number][];
};

function asRoute(rawRoute: RawRoute): GlideRoute | null {
  const routeId = (rawRoute.routeId ?? rawRoute.id ?? "").trim();
  const name = (rawRoute.name ?? "").trim();
  const coordinates = (rawRoute.coordinates ?? rawRoute.polyline ?? []).filter(
    (point): point is [number, number] =>
      Array.isArray(point) && point.length >= 2 && Number.isFinite(point[0]) && Number.isFinite(point[1]),
  );
  if (!routeId || !name || coordinates.length < 2) return null;
  const sights: GlideSight[] = [];
  for (const waypoint of rawRoute.waypoints ?? []) {
    if (!waypoint?.name || !Number.isFinite(waypoint.lat) || !Number.isFinite(waypoint.lng)) continue;
    const lookLat = waypoint.look?.lat;
    const lookLng = waypoint.look?.lng;
    sights.push({
      name: waypoint.name.trim(),
      lat: waypoint.lat as number,
      lng: waypoint.lng as number,
      tags: Array.isArray(waypoint.tags) ? waypoint.tags.filter((tag): tag is string => typeof tag === "string") : [],
      caption: typeof waypoint.caption === "string" ? waypoint.caption.trim() : undefined,
      blurb: typeof waypoint.blurb === "string" ? waypoint.blurb.trim() : undefined,
      lookLat: typeof lookLat === "number" ? lookLat : undefined,
      lookLng: typeof lookLng === "number" ? lookLng : undefined,
    });
  }
  const legs = sights.length > 0 ? sights.map((sight) => sight.name) : [name];
  return {
    routeId,
    name,
    pitch: (rawRoute.pitch ?? "").trim(),
    destination: (rawRoute.destination ?? "").trim(),
    tags: Array.isArray(rawRoute.tags) ? rawRoute.tags : [],
    moods: Array.isArray(rawRoute.moods) ? rawRoute.moods : [],
    extraMinutes: Number.isFinite(rawRoute.extraMinutes) ? (rawRoute.extraMinutes as number) : 0,
    durationMinutes: Number.isFinite(rawRoute.durationMinutes) ? (rawRoute.durationMinutes as number) : null,
    direct: rawRoute.direct === true,
    legs,
    coordinates: densifyRoadLine(withoutSelfCrossings(coordinates)),
    sights,
    road: true,
  };
}

const FILE = raw as unknown as { routes?: RawRoute[] };
const ROUTES: GlideRoute[] = (FILE.routes ?? []).map(asRoute).filter((route): route is GlideRoute => route != null);

export function listGlideRoutes() {
  return ROUTES;
}

export function getGlideRoute(routeId: string | null | undefined) {
  if (!routeId) return null;
  return ROUTES.find((route) => route.routeId === routeId) ?? null;
}

/** Snap each sight onto the road polyline and return its distance along the path. */
export function sightDistances(coordinates: [number, number][], sights: GlideSight[]) {
  const road: LatLng[] = coordinates.map(([lat, lng]) => ({ lat, lng }));
  if (road.length < 2) return [] as Array<GlideSight & { distance: number }>;

  const segmentEnds: number[] = [0];
  let total = 0;
  for (let index = 0; index < road.length - 1; index += 1) {
    total += distanceMeters(road[index], road[index + 1]);
    segmentEnds.push(total);
  }

  const placed: Array<GlideSight & { distance: number }> = [];
  for (const sight of sights) {
    let best = { distance: 0, gap: Number.POSITIVE_INFINITY };
    for (let index = 0; index < road.length - 1; index += 1) {
      const a = road[index];
      const b = road[index + 1];
      const cos = Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180);
      const ax = a.lng * cos;
      const ay = a.lat;
      const bx = b.lng * cos;
      const by = b.lat;
      const px = sight.lng * cos;
      const py = sight.lat;
      const dx = bx - ax;
      const dy = by - ay;
      const length2 = dx * dx + dy * dy;
      const t = length2 === 0 ? 0 : Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / length2));
      const lat = a.lat + (b.lat - a.lat) * t;
      const lng = a.lng + (b.lng - a.lng) * t;
      const gap = distanceMeters(sight, { lat, lng });
      const distance = segmentEnds[index] + distanceMeters(a, { lat, lng });
      if (gap < best.gap) best = { distance, gap };
    }
    if (best.gap <= 120) placed.push({ ...sight, distance: best.distance });
  }
  return placed.sort((a, b) => a.distance - b.distance);
}

export const GOLD_ROUTE = "#C9A24A";
