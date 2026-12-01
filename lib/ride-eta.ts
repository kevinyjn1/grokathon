import type { Ride } from "@/lib/types";

/** Same 35s ease-in-out window the car dot uses. */
export const CAR_TRIP_MS = 35_000;
/** Last ~7s of the car trip → Arriving headline. */
export const ARRIVING_AFTER_MS = 28_000;

export function tripElapsedMs(ride: Pick<Ride, "plan">, now = Date.now()) {
  const stamp = ride.plan?.tripStartedAt;
  if (!stamp) return 0;
  const start = Date.parse(stamp);
  if (!Number.isFinite(start)) return 0;
  return Math.max(0, now - start);
}

/** True while the car is in the last stretch (or held at the curb). */
export function isArrivingPhase(elapsedMs: number) {
  return elapsedMs >= ARRIVING_AFTER_MS;
}

/**
 * Display minutes while Arriving. Never above 2.
 * First half of the arriving window shows 2, then 1 until Finish.
 */
export function arrivingEtaMinutes(elapsedMs: number): 1 | 2 {
  if (elapsedMs < ARRIVING_AFTER_MS + 3_500) return 2;
  return 1;
}

/** Remaining minutes for the live trip headline. Null when not underway. */
export function tripEtaMinutes(ride: Pick<Ride, "status" | "plan" | "accepted">, now = Date.now()) {
  if (ride.status === "done") return null;
  if (!ride.plan?.tripStarted) {
    if (ride.accepted || ride.status === "assigned") return 3;
    return 3;
  }
  const elapsed = tripElapsedMs(ride, now);
  if (!isArrivingPhase(elapsed)) return null;
  return arrivingEtaMinutes(elapsed);
}
