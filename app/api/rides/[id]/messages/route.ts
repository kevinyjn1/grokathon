import { connection, type NextRequest } from "next/server";
import { skipFallback } from "@/lib/auth";
import { callbackBaseFrom, readJson, respond } from "@/lib/http";
import { cleanRiderId } from "@/lib/riders";
import { postRiderMessage } from "@/lib/store";

type Context = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, context: Context) {
  await connection();
  const { id } = await context.params;
  return respond(async () => {
    const body = await readJson(req);
    const text = typeof body.text === "string" ? body.text : typeof body.message === "string" ? body.message : "";
    const ride = await postRiderMessage(id, text, {
      skipFallback: skipFallback(req),
      callbackBaseUrl: callbackBaseFrom(req),
      riderId: cleanRiderId(req.headers.get("x-rider-id")),
    });
    const nowPlaying = "nowPlaying" in ride ? ride.nowPlaying : null;
    return { ride, nowPlaying };
  });
}
