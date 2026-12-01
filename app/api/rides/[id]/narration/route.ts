import { connection, type NextRequest } from "next/server";
import { HttpError } from "@/lib/errors";
import { readJson, respond } from "@/lib/http";
import { setNarrationIndex } from "@/lib/store";

type Context = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, context: Context) {
  await connection();
  const { id } = await context.params;
  return respond(async () => {
    const body = await readJson(req);
    if (typeof body.index !== "number") throw new HttpError(400, "index is required");
    const ride = setNarrationIndex(id, body.index);
    return { ride };
  });
}
