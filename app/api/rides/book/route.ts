import { connection, type NextRequest } from "next/server";
import { HttpError } from "@/lib/errors";
import { callbackBaseFrom, readJson, respond } from "@/lib/http";
import { cleanRiderId } from "@/lib/riders";
import type { RouteOption } from "@/lib/route-options";
import { bookRide } from "@/lib/store";

export async function POST(req: NextRequest) {
  await connection();
  return respond(async () => {
    const body = await readJson(req);
    const pickupId = typeof body.pickupId === "string" ? body.pickupId : "";
    const destinationId = typeof body.destinationId === "string" ? body.destinationId : "";
    const option = body.option as RouteOption | undefined;
    if (!pickupId || !destinationId || !option) throw new HttpError(400, "pickupId, destinationId, and option required");
    const ride = await bookRide({
      pickupId,
      destinationId,
      option,
      riderId: cleanRiderId(req.headers.get("x-rider-id")),
      callbackBaseUrl: callbackBaseFrom(req),
    });
    return { ride };
  }, 201);
}
