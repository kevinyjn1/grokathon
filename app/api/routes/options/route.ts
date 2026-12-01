import { connection, type NextRequest } from "next/server";
import { HttpError } from "@/lib/errors";
import { readJson, respond } from "@/lib/http";
import { computeRouteOptions } from "@/lib/route-options";

export async function POST(req: NextRequest) {
  await connection();
  return respond(async () => {
    const body = await readJson(req);
    const origin = body.origin as { lat?: number; lng?: number } | undefined;
    const destination = body.destination as { lat?: number; lng?: number } | undefined;
    if (
      !origin ||
      !destination ||
      !Number.isFinite(origin.lat) ||
      !Number.isFinite(origin.lng) ||
      !Number.isFinite(destination.lat) ||
      !Number.isFinite(destination.lng)
    ) {
      throw new HttpError(400, "origin and destination required");
    }
    const options = await computeRouteOptions(
      { lat: origin.lat as number, lng: origin.lng as number },
      { lat: destination.lat as number, lng: destination.lng as number },
    );
    return { options };
  });
}
