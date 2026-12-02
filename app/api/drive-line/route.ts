import { connection, type NextRequest } from "next/server";
import { HttpError } from "@/lib/errors";
import { respond } from "@/lib/http";
import { distanceMeters } from "@/lib/route-path";
import { driveBetween } from "@/lib/roads";

const CAMPUS = { lat: 42.28, lng: -83.74 };

function num(value: string | null) {
  if (value == null || value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export async function GET(req: NextRequest) {
  await connection();
  return respond(async () => {
    const url = new URL(req.url);
    const fromLat = num(url.searchParams.get("fromLat"));
    const fromLng = num(url.searchParams.get("fromLng"));
    const toLat = num(url.searchParams.get("toLat"));
    const toLng = num(url.searchParams.get("toLng"));
    if (fromLat == null || fromLng == null || toLat == null || toLng == null) {
      throw new HttpError(400, "Need two places");
    }
    const origin = { lat: fromLat, lng: fromLng };
    const destination = { lat: toLat, lng: toLng };
    if (distanceMeters(origin, CAMPUS) > 40_000 || distanceMeters(destination, CAMPUS) > 40_000) {
      throw new HttpError(400, "That place is outside Ann Arbor");
    }
    if (distanceMeters(origin, destination) < 30) throw new HttpError(400, "Pickup and destination are the same");
    const driven = await driveBetween({ origin, destination });
    if (!driven) throw new HttpError(503, "No driving road for that trip");
    return { minutes: driven.minutes, polyline: driven.polyline };
  });
}
