import approved from "@/data/routes.json";
import { densifyRoadLine } from "@/lib/road-line";
import type { DriverProfile, RouteRecord, Soundtrack } from "@/lib/types";

type ApprovedRoute = {
  id: string;
  name: string;
  destination: string;
  extraMinutes: number;
  moods?: string[];
  tags?: string[];
  direct?: boolean;
  waypoints?: { name: string }[];
  coordinates: [number, number][];
};

export const approvedRoutes: Array<RouteRecord & { road: true }> = (
  (approved as unknown as { routes: ApprovedRoute[] }).routes ?? []
).map((route) => ({
  routeId: route.id,
  name: route.name,
  destination: route.destination,
  extraMinutes: route.extraMinutes,
  moods: route.moods ?? route.tags ?? [],
  legs: (route.waypoints ?? []).map((waypoint) => waypoint.name),
  direct: route.direct === true,
  coordinates: densifyRoadLine(route.coordinates as [number, number][]),
  road: true as const,
}));

// Legacy sketches stay for classic filing fallbacks only. The live map refuses them.
export const routes: RouteRecord[] = [
  {
    routeId: "fuller-direct",
    name: "Fuller Direct",
    destination: "Duderstadt",
    extraMinutes: 0,
    moods: ["direct", "unsafe"],
    legs: ["Fuller Road", "Bonisteel", "Duderstadt"],
    direct: true,
    coordinates: [
      [42.28295, -83.7348],
      [42.28455, -83.7296],
      [42.2867, -83.7244],
      [42.2889, -83.7201],
      [42.2908, -83.7174],
      [42.29118, -83.71577],
    ],
  },
  {
    routeId: "arboretum",
    name: "Arboretum",
    destination: "Duderstadt",
    extraMinutes: 11,
    moods: ["post-exam low", "low", "tired", "anxious"],
    legs: ["Diag", "Nichols Arboretum", "Geddes", "Gallup", "Bonisteel", "Duderstadt"],
    direct: false,
    coordinates: [
      [42.277103, -83.738014],
      [42.2764, -83.7342],
      [42.2789, -83.7284],
      [42.2815, -83.7253],
      [42.2801, -83.7185],
      [42.2784, -83.7055],
      [42.2806, -83.6847],
      [42.2852, -83.698],
      [42.2904, -83.712],
      [42.2914, -83.7162],
      [42.291176, -83.715767],
    ],
  },
  {
    routeId: "argo",
    name: "Argo River",
    destination: "Duderstadt",
    extraMinutes: 15,
    moods: ["tired", "low", "bright"],
    legs: ["Diag", "Argo Park", "Huron River", "Barton", "Plymouth", "Duderstadt"],
    direct: false,
    coordinates: [
      [42.277103, -83.738014],
      [42.2842, -83.7434],
      [42.289949, -83.741412],
      [42.2985, -83.7482],
      [42.308401, -83.754371],
      [42.3128, -83.736],
      [42.3065, -83.7205],
      [42.2978, -83.7178],
      [42.291176, -83.715767],
    ],
  },
  {
    routeId: "bursley",
    name: "Bursley Loop",
    destination: "Bursley",
    extraMinutes: 11,
    moods: ["post-exam low", "tired", "low"],
    legs: ["Diag", "Nichols Arboretum", "Bonisteel", "Baits", "Bursley"],
    direct: false,
    coordinates: [
      [42.277103, -83.738014],
      [42.2815, -83.7253],
      [42.2884, -83.7192],
      [42.2914, -83.7162],
      [42.2936, -83.7172],
      [42.2946, -83.7206],
    ],
  },
  {
    routeId: "bursley-direct",
    name: "Bursley Direct",
    destination: "Bursley",
    extraMinutes: 0,
    moods: ["direct", "unsafe"],
    legs: ["Fuller Road", "Bonisteel", "Baits", "Bursley"],
    direct: true,
    coordinates: [
      [42.28295, -83.7348],
      [42.2889, -83.7201],
      [42.2914, -83.7162],
      [42.2936, -83.7172],
      [42.2946, -83.7206],
    ],
  },
  {
    routeId: "union-direct",
    name: "Union Direct",
    destination: "Michigan Union",
    extraMinutes: 0,
    moods: ["unsafe", "direct"],
    legs: ["Diag", "State Street", "Michigan Union"],
    direct: true,
    coordinates: [
      [42.277103, -83.738014],
      [42.2762, -83.7399],
      [42.27517, -83.741513],
    ],
  },
];

export const soundtracks: Soundtrack[] = [
  { soundtrackId: "soft-landing", name: "Soft Landing", moods: ["post-exam low", "low", "tired"] },
  { soundtrackId: "still-water", name: "Still Water", moods: ["anxious"] },
  { soundtrackId: "window-down", name: "Window Down", moods: ["bright"] },
];

export const drivers: DriverProfile[] = [
  { name: "Maya", car: "Volvo XC60" },
  { name: "Jordan", car: "Subaru Outback" },
  { name: "Alex", car: "Honda Accord" },
];

export function getRoute(routeId: string | null | undefined) {
  if (!routeId) return null;
  const approvedHit = approvedRoutes.find((route) => route.routeId === routeId);
  if (approvedHit) return approvedHit;
  const base = routes.find((route) => route.routeId === routeId);
  if (!base) return null;
  // The baked-in coordinates are sketches, not drivable roads. The map ignores them.
  return { ...base, road: false as const };
}

export function listScenicRoutes() {
  return approvedRoutes.filter((route) => !route.direct);
}

export function directRouteFor(destination: string) {
  return routes.find((route) => route.destination === destination && route.direct) ?? null;
}

export function knownDestination(destination: string) {
  return routes.some((route) => route.destination === destination);
}

export function getSoundtrack(soundtrackId: string | null | undefined) {
  if (!soundtrackId) return null;
  return soundtracks.find((track) => track.soundtrackId === soundtrackId) ?? null;
}

export function getDriver(name: string | null | undefined) {
  if (!name) return null;
  return drivers.find((driver) => driver.name === name) ?? null;
}

export function destinationLabel(destination: string | null | undefined) {
  if (destination === "Duderstadt") return "North Campus";
  if (destination === "Michigan Union") return "the Union";
  if (!destination) return "Unset";
  return destination;
}

export function catalogForAgent() {
  return routes.map(({ routeId, name, destination, extraMinutes, moods, legs, direct }) => ({
    routeId,
    name,
    destination,
    extraMinutes,
    moods,
    legs,
    direct,
  }));
}
