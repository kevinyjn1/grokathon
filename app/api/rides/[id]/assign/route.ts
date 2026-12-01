import { connection, type NextRequest } from "next/server";
import { assertAgent } from "@/lib/auth";
import { HttpError } from "@/lib/errors";
import { readJson, respond } from "@/lib/http";
import { assignRide } from "@/lib/store";

type Context = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, context: Context) {
  await connection();
  const { id } = await context.params;
  return respond(async () => {
    assertAgent(req);
    const body = await readJson(req);
    const driverId = typeof body.driverId === "string" ? body.driverId : "";
    const pickupTime = typeof body.pickupTime === "string" ? body.pickupTime : "";
    const note = typeof body.note === "string" ? body.note : null;
    if (!driverId || !pickupTime) throw new HttpError(400, "driverId and pickupTime are required");
    const ride = assignRide({ rideId: id, driverId, pickupTime, note, actor: "grok" });
    return { ride };
  });
}
