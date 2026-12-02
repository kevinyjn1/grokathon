/** City pace for a straight-line estimate when the Routes API has no drive time. 27 km/h. */
export const CITY_KM_PER_MIN = 0.45;

export type LatLng = { lat: number; lng: number };

export function kmBetween(origin: LatLng, destination: LatLng) {
  const earth = 6371;
  const dLat = ((destination.lat - origin.lat) * Math.PI) / 180;
  const dLng = ((destination.lng - origin.lng) * Math.PI) / 180;
  const lat1 = (origin.lat * Math.PI) / 180;
  const lat2 = (destination.lat * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * earth * Math.asin(Math.min(1, Math.sqrt(h)));
}

function finitePoint(point: LatLng | null | undefined): point is LatLng {
  return Boolean(point && Number.isFinite(point.lat) && Number.isFinite(point.lng));
}

/** Minutes along a straight line. Null when either point is missing. */
export function straightLineMinutes(origin: LatLng | null | undefined, destination: LatLng | null | undefined) {
  if (!finitePoint(origin) || !finitePoint(destination)) return null;
  const distance = kmBetween(origin, destination);
  if (!Number.isFinite(distance)) return null;
  return Math.max(1, Math.round(distance / CITY_KM_PER_MIN));
}

/**
 * Minutes left while the driver closes the distance.
 * At the start this is the computed drive time. It falls as that drive elapses.
 */
export function minutesAsDriverMoves(baseMinutes: number, startedAt: string, now = Date.now()) {
  const start = Date.parse(startedAt);
  if (!Number.isFinite(baseMinutes) || baseMinutes < 1) return null;
  if (!Number.isFinite(start)) return Math.max(1, Math.round(baseMinutes));
  const elapsedMin = Math.max(0, (now - start) / 60_000);
  const fractionLeft = Math.max(0, 1 - elapsedMin / baseMinutes);
  return Math.max(1, Math.ceil(baseMinutes * fractionLeft - 1e-9));
}

export function livePickupMinutes(
  plan: { pickupMinutes?: number | null; pickupEtaAt?: string | null; pickupArrived?: boolean; tripStarted?: boolean } | null | undefined,
  now = Date.now(),
) {
  if (!plan || plan.pickupArrived || plan.tripStarted) return null;
  if (plan.pickupMinutes == null || !plan.pickupEtaAt) return null;
  return minutesAsDriverMoves(plan.pickupMinutes, plan.pickupEtaAt, now);
}

export function pickupEtaLabel(minutes: number | null) {
  if (minutes == null) return "Pickup time soon";
  return `About ${minutes} min to pickup`;
}

/** Label for an assigned driver who has not reached the pickup. Null once the trip has started. */
export function assignedPickupLabel(
  plan: { driverName?: string | null; pickupMinutes?: number | null; pickupEtaAt?: string | null; pickupArrived?: boolean; tripStarted?: boolean } | null | undefined,
  now = Date.now(),
) {
  if (!plan?.driverName || plan.pickupArrived || plan.tripStarted) return null;
  return pickupEtaLabel(livePickupMinutes(plan, now));
}
