import { connection, type NextRequest } from "next/server";
import { getCampusPlace } from "@/lib/campus-places";
import { HttpError } from "@/lib/errors";
import { respond } from "@/lib/http";
import { nearestPickupEstimate } from "@/lib/pickup-drive";

export async function GET(req: NextRequest) {
  await connection();
  return respond(async () => {
    const url = new URL(req.url);
    const place = getCampusPlace(url.searchParams.get("pickupId") ?? "");
    const lat = Number(url.searchParams.get("lat"));
    const lng = Number(url.searchParams.get("lng"));
    const point = place ?? (Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null);
    if (!point) throw new HttpError(400, "Unknown pickup");
    const estimate = await nearestPickupEstimate(point);
    return { minutes: estimate.minutes, driverName: estimate.driverName, source: estimate.source };
  });
}
