import { connection, type NextRequest } from "next/server";
import { skipFallback } from "@/lib/auth";
import { chatError, rideEventStream } from "@/lib/chat-stream";
import { callbackBaseFrom, readJson } from "@/lib/http";
import { cleanRiderId } from "@/lib/riders";
import { postRiderMessage } from "@/lib/store";

export async function POST(req: NextRequest) {
  await connection();
  try {
    const body = await readJson(req);
    const text = typeof body.text === "string" ? body.text : typeof body.message === "string" ? body.message : "";
    const ride = await postRiderMessage(null, text, {
      skipFallback: skipFallback(req),
      callbackBaseUrl: callbackBaseFrom(req),
      riderId: cleanRiderId(req.headers.get("x-rider-id")),
    });
    return rideEventStream(0, ride);
  } catch (error) {
    return chatError(error);
  }
}
