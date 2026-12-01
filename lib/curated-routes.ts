import fs from "fs";
import path from "path";
import { drawableRoadLine } from "@/lib/road-line";

export type CuratedWaypoint = {
  name: string;
  lat: number;
  lng: number;
  tags?: string[];
  blurb?: string;
};

export type CuratedRoute = {
  routeId: string;
  name: string;
  pitch: string;
  destination: string;
  tags: string[];
  moods: string[];
  extraMinutes: number;
  direct: boolean;
  durationMinutes: number | null;
  waypoints: CuratedWaypoint[];
  polyline: [number, number][];
};

type RawPoint = [number, number] | { lat?: number; lng?: number; latitude?: number; longitude?: number };

function asNumber(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function asPoint(value: RawPoint | unknown): [number, number] | null {
  if (Array.isArray(value) && value.length >= 2) {
    const lat = asNumber(value[0]);
    const lng = asNumber(value[1]);
    if (lat == null || lng == null) return null;
    return [lat, lng];
  }
  if (!value || typeof value !== "object") return null;
  const point = value as { lat?: number; lng?: number; latitude?: number; longitude?: number };
  const lat = asNumber(point.lat ?? point.latitude);
  const lng = asNumber(point.lng ?? point.longitude);
  if (lat == null || lng == null) return null;
  return [lat, lng];
}

function asStringList(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string" && item.trim().length > 0).map((item) => item.trim());
}

function parseRoute(value: unknown): CuratedRoute | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const routeId = typeof raw.routeId === "string" ? raw.routeId.trim() : typeof raw.id === "string" ? raw.id.trim() : "";
  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  if (!routeId || !name) return null;
  const polylineSource = raw.polyline ?? raw.path ?? raw.coordinates;
  const polyline = Array.isArray(polylineSource)
    ? drawableRoadLine(polylineSource.map((point) => asPoint(point)).filter((point): point is [number, number] => point != null))
    : null;
  if (!polyline) return null;
  const waypoints: CuratedWaypoint[] = [];
  if (Array.isArray(raw.waypoints)) {
    for (const item of raw.waypoints) {
      if (!item || typeof item !== "object") continue;
      const waypoint = item as Record<string, unknown>;
      const point = asPoint(waypoint);
      const waypointName = typeof waypoint.name === "string" ? waypoint.name.trim() : "";
      if (!point || !waypointName) continue;
      waypoints.push({
        name: waypointName,
        lat: point[0],
        lng: point[1],
        tags: asStringList(waypoint.tags),
        blurb: typeof waypoint.blurb === "string" ? waypoint.blurb.trim() : undefined,
      });
    }
  }
  const duration = asNumber(raw.durationMinutes ?? raw.duration);
  return {
    routeId,
    name,
    pitch: typeof raw.pitch === "string" ? raw.pitch.trim() : "",
    destination: typeof raw.destination === "string" ? raw.destination.trim() : "",
    tags: asStringList(raw.tags).map((tag) => tag.toLowerCase()),
    moods: asStringList(raw.moods),
    extraMinutes: asNumber(raw.extraMinutes) ?? 0,
    direct: raw.direct === true,
    durationMinutes: duration,
    waypoints,
    polyline,
  };
}

export function parseCuratedFile(parsed: unknown): CuratedRoute[] {
  const list = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === "object" && Array.isArray((parsed as { routes?: unknown }).routes)
      ? (parsed as { routes: unknown[] }).routes
      : [];
  const routes: CuratedRoute[] = [];
  for (const item of list) {
    const route = parseRoute(item);
    if (route) routes.push(route);
  }
  return routes;
}

const ROUTES_FILE = path.join(process.cwd(), "data", "routes.json");
let cachedRoutes: { mtime: number; routes: CuratedRoute[] } | null = null;

export function loadCuratedRoutes() {
  try {
    if (!fs.existsSync(/*turbopackIgnore: true*/ ROUTES_FILE)) return [];
    const mtime = fs.statSync(/*turbopackIgnore: true*/ ROUTES_FILE).mtimeMs;
    if (cachedRoutes && cachedRoutes.mtime === mtime) return cachedRoutes.routes;
    const routes = parseCuratedFile(JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ ROUTES_FILE, "utf8")));
    cachedRoutes = { mtime, routes };
    return routes;
  } catch (error) {
    console.error("Could not read data/routes.json", error);
    return [];
  }
}

export function chooseCurated(
  routes: CuratedRoute[],
  input: {
    destination: string | null;
    tags: string[];
    avoid: string[];
    direct: boolean;
    targetExtra: number | null;
  },
) {
  const pool = routes.filter((route) => (input.direct ? route.direct : !route.direct));
  if (pool.length === 0) return null;
  const destination = input.destination?.toLowerCase() ?? "";
  let best: { route: CuratedRoute; score: number } | null = null;
  for (const route of pool) {
    let score = 0;
    const routeTags = new Set(route.tags);
    for (const tag of input.tags) if (routeTags.has(tag)) score += 3;
    for (const tag of input.avoid) if (routeTags.has(tag)) score -= 5;
    if (destination && route.destination.toLowerCase() === destination) score += 4;
    if (input.targetExtra != null) score -= Math.min(4, Math.abs(route.extraMinutes - input.targetExtra) / 5);
    if (!best || score > best.score) best = { route, score };
  }
  return best?.route ?? null;
}
