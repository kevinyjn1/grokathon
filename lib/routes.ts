import catalog from "@/data/geometry.json";
import type { ScenicRoute } from "@/lib/types";

const badges: Record<string, string> = {
  "south-main-lights": "Date night favorite",
  "campus-tour": "For prospective students",
};

export const routes = (catalog.routes as ScenicRoute[]).map((route) => ({
  ...route,
  badge: badges[route.id],
}));

export function getRoute(id: string) {
  return routes.find((route) => route.id === id) ?? null;
}

export const VIBES = ["Holiday lights", "Quiet", "Celebration", "First date", "Just because"] as const;
