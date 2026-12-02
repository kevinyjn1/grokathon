import { connection, type NextRequest } from "next/server";
import { getCampusPlace } from "@/lib/campus-places";
import { HttpError } from "@/lib/errors";
import { respond } from "@/lib/http";
import { directMinutesFor } from "@/lib/route-options";
import { driveBetween } from "@/lib/roads";

export async function GET(req: NextRequest) {
  await connection();
  return respond(async () => {
    const url = new URL(req.url);
    const pickup = getCampusPlace(url.searchParams.get("pickupId") ?? "");
    const destination = getCampusPlace(url.searchParams.get("destinationId") ?? "");
    if (!pickup || !destination) throw new HttpError(400, "Unknown place");
    if (pickup.id === destination.id) throw new HttpError(400, "Pickup and destination are the same");
    const origin = { lat: pickup.lat, lng: pickup.lng };
    const goal = { lat: destination.lat, lng: destination.lng };
    const driven = await driveBetween({ origin, destination: goal });
    return { minutes: driven?.minutes ?? directMinutesFor(origin, goal) };
  });
}
