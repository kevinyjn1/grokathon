import { getRoute } from "@/lib/catalog";
import { getCampusPlace } from "@/lib/campus-places";
import { writeBrief } from "@/lib/dispatch";
import { pickFreeDriver } from "@/lib/demo/drivers";
import { computeRouteOptions } from "@/lib/route-options";
import type { Ride } from "@/lib/types";
import approved from "@/data/routes.json";

type ApprovedRoute = {
  id: string;
  name: string;
  extraMinutes: number;
};

function riverRoad() {
  const routes = (approved as unknown as { routes: ApprovedRoute[] }).routes ?? [];
  return routes.find((route) => route.id === "huron-river-drive") ?? routes[0] ?? null;
}

export function intakeAnswer(ride: Ride | null) {
  if (ride?.scenic?.title && ride.scenic.deltaMinutes != null) {
    return `${ride.scenic.title}, +${ride.scenic.deltaMinutes} min`;
  }
  if (ride?.plan?.routeId) {
    const route = getRoute(ride.plan.routeId);
    if (route) return `${route.name}, +${route.extraMinutes} min`;
  }
  const river = riverRoad();
  if (river) return `${river.name}, +${river.extraMinutes} min`;
  return "The River Road, +17 min";
}

export function dispatchBrief(ride: Ride | null, driverName: string) {
  if (ride?.plan?.brief) return ride.plan.brief;
  const route = ride?.plan?.routeId ? getRoute(ride.plan.routeId) : getRoute("huron-river-drive");
  if (!route) return `${driverName} takes the river road. Quiet ride.`;
  return writeBrief({
    mood: ride?.mood ?? "post-exam low",
    talk: ride?.talk ?? "silence",
    route,
    urgent: Boolean(ride?.urgent),
  });
}

export function rideLabel(ride: Ride | null) {
  if (!ride) return null;
  const from = ride.scenic?.pickupName ?? ride.pickup ?? "Union";
  const to = ride.scenic?.destinationName ?? ride.destination ?? "North Campus";
  const shortFrom = /union/i.test(from) ? "Union" : from;
  const shortTo = /north campus|pierpont|duderstadt|bonisteel/i.test(to) ? "North Campus" : to;
  return `${shortFrom} → ${shortTo}`;
}

export async function buildScriptedBookingOption() {
  const pickup = getCampusPlace("union");
  const destination = getCampusPlace("pierpont");
  if (!pickup || !destination) throw new Error("Campus places missing");
  const options = await computeRouteOptions(
    { lat: pickup.lat, lng: pickup.lng },
    { lat: destination.lat, lng: destination.lng },
  );
  // Default scripted pick is the modest scenic option (Arb & River), not the long river.
  const scenic =
    options.find((option) => option.routeId === "arb-and-river") ??
    options.find((option) => option.kind === "scenic") ??
    options[0];
  if (!scenic) throw new Error("No route option");
  const driver = pickFreeDriver();
  return {
    pickupId: pickup.id,
    destinationId: destination.id,
    option: scenic,
    driver,
  };
}

export function webhooksConfigured() {
  return Boolean(process.env.GROK_WEBHOOK_URL_INTAKE?.trim() && process.env.GROK_WEBHOOK_URL_DISPATCH?.trim());
}
