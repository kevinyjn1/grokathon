import { connection, type NextRequest } from "next/server";
import { skipFallback } from "@/lib/auth";
import { readJson, respond } from "@/lib/http";
import { listActivity, listBoard, postRiderMessage } from "@/lib/store";

export async function GET() {
  await connection();
  return respond(() => ({ rides: listBoard(), activity: listActivity(40) }));
}

export async function POST(req: NextRequest) {
  await connection();
  return respond(async () => {
    const body = await readJson(req);
    const text = typeof body.text === "string" ? body.text : typeof body.message === "string" ? body.message : "";
    const ride = await postRiderMessage(null, text, { skipFallback: skipFallback(req) });
    return { ride };
  }, 201);
}
