import { connection, type NextRequest } from "next/server";
import { callbackBaseFrom, readJson, respond } from "@/lib/http";
import { startIntake } from "@/lib/store";

export async function POST(req: NextRequest) {
  await connection();
  return respond(async () => {
    const body = await readJson(req);
    const spareMinutes = typeof body.spareMinutes === "number" ? body.spareMinutes : null;
    const result = await startIntake({
      pickupId: typeof body.pickupId === "string" ? body.pickupId : "",
      destinationId: typeof body.destinationId === "string" ? body.destinationId : "",
      mood: typeof body.mood === "string" ? body.mood : null,
      persona: typeof body.persona === "string" ? body.persona : null,
      major: typeof body.major === "string" ? body.major : null,
      said: typeof body.said === "string" ? body.said : null,
      spareMinutes,
      callbackBaseUrl: callbackBaseFrom(req),
    });
    return { ride: result.ride };
  }, 201);
}
