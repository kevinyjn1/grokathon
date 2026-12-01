import { connection } from "next/server";
import { respond } from "@/lib/http";
import { getLatestPublicRide } from "@/lib/store";

export async function GET() {
  await connection();
  return respond(async () => {
    const ride = getLatestPublicRide();
    if (!ride) return { ride: null };
    return {
      ride: {
        rideId: ride.rideId,
        status: ride.status,
        accepted: ride.accepted,
        pickup: ride.pickup,
        destination: ride.destination,
        routeId: ride.scenic?.routeId ?? ride.plan?.routeId ?? null,
        routeName: ride.scenic?.title ?? null,
        alternatives: (ride.scenic?.prompts ?? []).map((prompt) => prompt.label),
        driverName: ride.plan?.driverName ?? null,
        scenic: ride.scenic
          ? {
              routeId: ride.scenic.routeId,
              title: ride.scenic.title,
              polyline: ride.scenic.polyline,
              stops: ride.scenic.stops,
              deltaMinutes: ride.scenic.deltaMinutes,
              pickupName: ride.scenic.pickupName,
              destinationName: ride.scenic.destinationName,
            }
          : null,
        updatedAt: ride.updatedAt,
      },
    };
  });
}
