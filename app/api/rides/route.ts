import { connection, type NextRequest } from "next/server";
import { skipFallback } from "@/lib/auth";
import { callbackBaseFrom, readJson, respond } from "@/lib/http";
import { cleanRiderId } from "@/lib/riders";
import { catchUpBoard, listActivity, listBoard, postRiderMessage } from "@/lib/store";

export async function GET() {
  await connection();
  return respond(async () => {
    await catchUpBoard();
    return { rides: listBoard(), activity: listActivity(40) };
  });
}

export async function POST(req: NextRequest) {
  await connection();
  return respond(async () => {
    const body = await readJson(req);
    const text = typeof body.text === "string" ? body.text : typeof body.message === "string" ? body.message : "";
    const ride = await postRiderMessage(null, text, {
      skipFallback: skipFallback(req),
      callbackBaseUrl: callbackBaseFrom(req),
      riderId: cleanRiderId(req.headers.get("x-rider-id")),
    });
    return { ride };
  }, 201);
}
