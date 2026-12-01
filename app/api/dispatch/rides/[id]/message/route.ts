import { connection, type NextRequest } from "next/server";
import { readJson, respond } from "@/lib/http";
import { addMessage } from "@/lib/store";

type Context = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, context: Context) {
  await connection();
  const { id } = await context.params;
  return respond(async () => {
    const body = await readJson(req);
    const text = typeof body.body === "string" ? body.body : "";
    const ride = addMessage({ rideId: id, body: text, author: "driver" });
    return { ride };
  });
}
