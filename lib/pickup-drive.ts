import { campusPlaceByName } from "@/lib/campus-places";
import { crewHome } from "@/lib/crew";
import { listDemoDrivers } from "@/lib/demo/drivers";
import { straightLineMinutes, type LatLng } from "@/lib/pickup-eta";
import { driveBetween } from "@/lib/roads";
import type { RidePlan } from "@/lib/types";

export type PickupEstimate = {
  minutes: number | null;
  driverName: string | null;
  source: "routes" | "straight" | null;
};

const cache = new Map<string, PickupEstimate & { at: number }>();

/** Routes API first. A straight-line city estimate when that call returns nothing. */
export async function driveMinutes(origin: LatLng, destination: LatLng): Promise<PickupEstimate> {
  const driven = await driveBetween({ origin, destination });
  if (driven?.minutes) return { minutes: driven.minutes, driverName: null, source: "routes" };
  const minutes = straightLineMinutes(origin, destination);
  if (minutes == null) return { minutes: null, driverName: null, source: null };
  return { minutes, driverName: null, source: "straight" };
}

/** Nearest free driver who has a home position, then that driver's drive time to the pickup. */
export async function nearestPickupEstimate(pickup: LatLng): Promise<PickupEstimate> {
  const free = listDemoDrivers().filter((driver) => driver.duty === "free");
  let nearest: { name: string; home: LatLng; rank: number } | null = null;
  for (const driver of free) {
    const home = crewHome(driver.name);
    const rank = straightLineMinutes(home, pickup);
    if (!home || rank == null) continue;
    if (!nearest || rank < nearest.rank) nearest = { name: driver.name, home, rank };
  }
  if (!nearest) return { minutes: null, driverName: null, source: null };
  const key = `${nearest.name}:${pickup.lat.toFixed(4)}:${pickup.lng.toFixed(4)}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 120_000) {
    return { minutes: hit.minutes, driverName: hit.driverName, source: hit.source };
  }
  const estimate = await driveMinutes(nearest.home, pickup);
  const result = { ...estimate, driverName: nearest.name };
  if (result.minutes != null) cache.set(key, { ...result, at: Date.now() });
  return result;
}

export async function withPickupEta(pickupName: string | null, plan: RidePlan): Promise<RidePlan> {
  const home = crewHome(plan.driverName);
  if (!home || !pickupName) return plan;
  const place = campusPlaceByName(pickupName);
  if (!place) return plan;
  const estimate = await driveMinutes(home, place);
  if (estimate.minutes == null) return plan;
  return {
    ...plan,
    pickupMinutes: estimate.minutes,
    pickupEtaAt: new Date().toISOString(),
  };
}
