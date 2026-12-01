import { connection, type NextRequest } from "next/server";
import { assertAgent, skipFallback } from "@/lib/auth";
import { callbackBaseFrom, readJson, respond } from "@/lib/http";
import { fileRide } from "@/lib/store";

type Context = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, context: Context) {
  await connection();
  const { id } = await context.params;
  return respond(async () => {
    assertAgent(req);
    const body = await readJson(req);
    const ride = await fileRide(id, body, {
      skipFallback: skipFallback(req),
      callbackBaseUrl: callbackBaseFrom(req),
    });
    return { ride };
  });
}
