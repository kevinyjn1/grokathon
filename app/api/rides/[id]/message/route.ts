import { connection, type NextRequest } from "next/server";
import { assertAgent } from "@/lib/auth";
import { readJson, respond } from "@/lib/http";
import { addMessage } from "@/lib/store";

type Context = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, context: Context) {
  await connection();
  const { id } = await context.params;
  return respond(async () => {
    assertAgent(req);
    const body = await readJson(req);
    const text = typeof body.body === "string" ? body.body : typeof body.message === "string" ? body.message : "";
    const ride = addMessage({ rideId: id, body: text, author: "grok" });
    return { ride };
  });
}
