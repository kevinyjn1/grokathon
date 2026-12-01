import { connection, type NextRequest } from "next/server";
import { skipFallback } from "@/lib/auth";
import { chatError, rideEventStream } from "@/lib/chat-stream";
import { callbackBaseFrom, readJson } from "@/lib/http";
import { cleanRiderId } from "@/lib/riders";
import { getPublicRide, postRiderMessage } from "@/lib/store";

type Context = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, context: Context) {
  await connection();
  const { id } = await context.params;
  try {
    const body = await readJson(req);
    const text = typeof body.text === "string" ? body.text : typeof body.message === "string" ? body.message : "";
    const before = getPublicRide(id)?.messages.length ?? 0;
    const ride = await postRiderMessage(id, text, {
      skipFallback: skipFallback(req),
      callbackBaseUrl: callbackBaseFrom(req),
      riderId: cleanRiderId(req.headers.get("x-rider-id")),
    });
    return rideEventStream(before, ride);
  } catch (error) {
    return chatError(error);
  }
}
