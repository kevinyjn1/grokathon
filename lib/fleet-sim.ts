import routesFile from "@/data/routes.json";
import { drawableRoadLine } from "@/lib/road-line";

export type FleetStatus = "idle" | "en_route" | "arriving" | "rerouting";

export type FleetRoute = {
  routeId: string;
  name: string;
  destination: string;
  extraMinutes: number;
  durationMinutes: number | null;
  polyline: [number, number][];
  waypoints: { name: string; lat: number; lng: number }[];
};

export type FleetCar = {
  id: string;
  label: string;
  model: string;
  routeId: string;
  routeName: string;
  status: FleetStatus;
  /** Progress along the polyline, 0–1. */
  t: number;
  position: [number, number];
  riderPlan: string;
  plate: string;
};

type RawRoute = {
  id?: string;
  routeId?: string;
  name?: string;
  destination?: string;
  extraMinutes?: number;
  durationMinutes?: number;
  coordinates?: unknown;
  polyline?: unknown;
  path?: unknown;
  waypoints?: unknown[];
};

const FLEET_ROUTE_IDS = ["huron-river-drive", "arb-and-river", "main-street-lights"] as const;

function asPoint(value: unknown): [number, number] | null {
  if (Array.isArray(value) && value.length >= 2) {
    const lat = Number(value[0]);
    const lng = Number(value[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    return [lat, lng];
  }
  if (!value || typeof value !== "object") return null;
  const point = value as { lat?: number; lng?: number };
  const lat = Number(point.lat);
  const lng = Number(point.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return [lat, lng];
}

function parseFleetRoutes(raw: unknown): FleetRoute[] {
  const list = Array.isArray(raw)
    ? raw
    : raw && typeof raw === "object" && Array.isArray((raw as { routes?: unknown }).routes)
      ? ((raw as { routes: unknown[] }).routes ?? [])
      : [];
  const routes: FleetRoute[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const row = item as RawRoute;
    const routeId = (row.id ?? row.routeId ?? "").trim();
    const name = (row.name ?? "").trim();
    if (!routeId || !name) continue;
    const source = row.coordinates ?? row.polyline ?? row.path;
    const parsedPoints = Array.isArray(source)
      ? source.map((point) => asPoint(point)).filter((point): point is [number, number] => point != null)
      : [];
    // Prefer the road-line gate; fall back to the approved dense trace from routes.json.
    const points = drawableRoadLine(parsedPoints) ?? (parsedPoints.length >= 6 ? parsedPoints : null);
    if (!points) continue;
    const waypoints: FleetRoute["waypoints"] = [];
    if (Array.isArray(row.waypoints)) {
      for (const waypoint of row.waypoints) {
        if (!waypoint || typeof waypoint !== "object") continue;
        const entry = waypoint as { name?: string; lat?: number; lng?: number };
        const point = asPoint(entry);
        const waypointName = typeof entry.name === "string" ? entry.name.trim() : "";
        if (!point || !waypointName) continue;
        waypoints.push({ name: waypointName, lat: point[0], lng: point[1] });
      }
    }
    routes.push({
      routeId,
      name,
      destination: typeof row.destination === "string" ? row.destination : "",
      extraMinutes: typeof row.extraMinutes === "number" ? row.extraMinutes : 0,
      durationMinutes: typeof row.durationMinutes === "number" ? row.durationMinutes : null,
      polyline: points,
      waypoints,
    });
  }
  return routes;
}

let cachedRoutes: FleetRoute[] | null = null;

export function loadFleetRoutes(): FleetRoute[] {
  if (cachedRoutes) return cachedRoutes;
  cachedRoutes = parseFleetRoutes(routesFile);
  return cachedRoutes;
}

export function getFleetRoute(routeId: string | null | undefined) {
  if (!routeId) return null;
  return loadFleetRoutes().find((route) => route.routeId === routeId) ?? null;
}

const CATALOG_TO_CURATED: Record<string, string> = {
  arboretum: "arb-and-river",
  argo: "huron-river-drive",
  bursley: "arb-and-river",
  "fuller-direct": "arb-and-river",
  "bursley-direct": "arb-and-river",
  "union-direct": "main-street-lights",
};

/** Map catalog / scenic ids onto the five approved curated roads. */
export function resolveScenicRouteId(routeId: string | null | undefined, hint?: string | null) {
  if (routeId && getFleetRoute(routeId)) return routeId;
  if (routeId && CATALOG_TO_CURATED[routeId]) return CATALOG_TO_CURATED[routeId];

  const id = (routeId ?? "").toLowerCase();
  const note = (hint ?? "").toLowerCase();

  if (id.includes("arb") || note.includes("arboretum") || note.includes("furstenberg")) return "arb-and-river";
  if (note.includes("huron river") || note.includes("river road") || note.includes("barton pond")) {
    return "huron-river-drive";
  }
  if (note.includes("main street") || note.includes("holiday light") || note.includes("kerry")) {
    return "main-street-lights";
  }
  if (note.includes("hill street") || note.includes("burns park") || note.includes("washtenaw")) {
    return "washtenaw-hill-burns-park";
  }
  if (note.includes("dixboro") || note.includes("matthaei")) return "geddes-dixboro";
  if (note.includes("more nature") || note.includes("by the river") || note.includes("stay by the trees")) {
    return "huron-river-drive";
  }
  return "arb-and-river";
}

export function pointAlongPolyline(line: [number, number][], t: number): [number, number] {
  if (line.length === 0) return [42.2808, -83.743];
  if (line.length === 1) return line[0];
  const lengths: number[] = [];
  let total = 0;
  for (let index = 1; index < line.length; index += 1) {
    const [lat0, lng0] = line[index - 1];
    const [lat1, lng1] = line[index];
    const dLat = (lat1 - lat0) * 111_320;
    const dLng = (lng1 - lng0) * 111_320 * Math.cos((lat0 * Math.PI) / 180);
    const length = Math.hypot(dLat, dLng);
    lengths.push(length);
    total += length;
  }
  if (total <= 0) return line[0];
  let remain = Math.min(1, Math.max(0, t)) * total;
  for (let index = 1; index < line.length; index += 1) {
    const length = lengths[index - 1] ?? 0;
    if (remain <= length || index === line.length - 1) {
      const share = length === 0 ? 0 : remain / length;
      const [lat0, lng0] = line[index - 1];
      const [lat1, lng1] = line[index];
      return [lat0 + (lat1 - lat0) * share, lng0 + (lng1 - lng0) * share];
    }
    remain -= length;
  }
  return line[line.length - 1];
}

export function statusLabel(status: FleetStatus) {
  if (status === "idle") return "Idle";
  if (status === "arriving") return "Arriving";
  if (status === "rerouting") return "Rerouting";
  return "On the way";
}

export function createInitialFleet(now = Date.now()): FleetCar[] {
  const routes = loadFleetRoutes();
  const chosen = FLEET_ROUTE_IDS.map((id) => routes.find((route) => route.routeId === id)).filter(
    (route): route is FleetRoute => Boolean(route),
  );
  const seed = chosen.length >= 3 ? chosen : routes.slice(0, 3);
  const labels = ["Y-14", "Y-22", "Y-31"];
  const plates = ["RTX 014", "RTX 022", "RTX 031"];
  const starts = [0.12, 0.38, 0.61];
  return seed.map((route, index) => {
    const t = starts[index] ?? 0.2;
    return {
      id: `robotaxi-${index + 1}`,
      label: labels[index] ?? `Y-${index + 1}`,
      model: "Model Y",
      routeId: route.routeId,
      routeName: route.name,
      status: index === 0 ? "en_route" : index === 1 ? "arriving" : "en_route",
      t,
      position: pointAlongPolyline(route.polyline, t),
      riderPlan: `${route.name} · ${route.destination || "campus"}`,
      plate: plates[index] ?? `RTX ${index + 1}`,
    };
  });
}

export function advanceFleet(cars: FleetCar[], dtSeconds: number): FleetCar[] {
  return cars.map((car, index) => {
    if (car.status === "idle") return car;
    const route = getFleetRoute(car.routeId);
    if (!route) return car;
    const speed = 0.012 + index * 0.003;
    let nextT = car.t + speed * dtSeconds;
    let status = car.status;
    if (nextT >= 0.97) {
      nextT = 0.04;
      status = "en_route";
    } else if (nextT > 0.85) {
      status = car.status === "rerouting" ? "rerouting" : "arriving";
    }
    return {
      ...car,
      t: nextT,
      status: car.status === "rerouting" ? "rerouting" : status,
      position: pointAlongPolyline(route.polyline, nextT),
    };
  });
}

export function assignCarRoute(car: FleetCar, routeId: string, riderPlan?: string): FleetCar {
  const route = getFleetRoute(routeId);
  if (!route) return car;
  const t = Math.min(0.9, Math.max(0.05, car.t));
  return {
    ...car,
    routeId: route.routeId,
    routeName: route.name,
    status: "rerouting",
    t,
    position: pointAlongPolyline(route.polyline, t),
    riderPlan: riderPlan ?? `${route.name} · ${route.destination || "campus"}`,
  };
}

/** Build a glance instruction (verb + street) from a plan-change note. */
export function instructionFromSuggestion(text: string, routeName?: string | null) {
  const lower = text.toLowerCase();
  if (lower.includes("huron") || lower.includes("river")) return "Turn right on Huron River Dr.";
  if (lower.includes("geddes") || lower.includes("arb")) return "Turn left on Geddes.";
  if (lower.includes("main") || lower.includes("light")) return "Continue on S Main St.";
  if (lower.includes("hill") || lower.includes("burns")) return "Turn right on Hill St.";
  if (lower.includes("dixboro")) return "Turn right on Dixboro Rd.";
  if (routeName?.toLowerCase().includes("river")) return "Turn right on Huron River Dr.";
  if (routeName?.toLowerCase().includes("arb")) return "Turn left on Geddes.";
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (cleaned.length <= 42) return cleaned.endsWith(".") ? cleaned : `${cleaned}.`;
  return "Take the new scenic way.";
}

export function riderNoteFromSuggestion(text: string) {
  const lower = text.toLowerCase();
  if (lower.includes("nature") || lower.includes("river")) return "Rider wants more nature.";
  if (lower.includes("arb") || lower.includes("tree")) return "Rider asked for the Arb.";
  if (lower.includes("light")) return "Rider asked for the lights.";
  if (lower.includes("quiet")) return "Rider asked for quiet.";
  return "Rider changed the plan.";
}

export function robotaxiAnnounce(routeId: string | null | undefined) {
  const route = getFleetRoute(routeId ?? "") ?? getFleetRoute(resolveScenicRouteId(routeId));
  if (!route) return "Your Robotaxi is taking the scenic way.";
  if (route.routeId === "huron-river-drive") return "Your Robotaxi is taking Huron River Drive.";
  return `Your Robotaxi is taking ${route.name}.`;
}

export const ROBOTAXI_COUNTDOWN_MS = 3000;
