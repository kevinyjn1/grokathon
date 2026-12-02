import { connection, type NextRequest } from "next/server";
import { assertAgent } from "@/lib/auth";
import { readJson, respond } from "@/lib/http";
import { assignDriver } from "@/lib/store";

type Context = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, context: Context) {
  await connection();
  const { id } = await context.params;
  return respond(async () => {
    assertAgent(req);
    const body = await readJson(req);
    return { ride: await assignDriver(id, body) };
  });
}
