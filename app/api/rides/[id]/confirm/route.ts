import { connection, type NextRequest } from "next/server";
import { callbackBaseFrom, respond } from "@/lib/http";
import { confirmDispatch } from "@/lib/store";

type Context = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, context: Context) {
  await connection();
  const { id } = await context.params;
  return respond(async () => {
    const result = await confirmDispatch(id, { callbackBaseUrl: callbackBaseFrom(req) });
    return { ride: result.ride };
  });
}
