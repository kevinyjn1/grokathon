import { connection, type NextRequest } from "next/server";
import { HttpError } from "@/lib/errors";
import { readJson, respond } from "@/lib/http";
import { reviewRide } from "@/lib/store";

type Context = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, context: Context) {
  await connection();
  const { id } = await context.params;
  return respond(async () => {
    const body = await readJson(req);
    if (typeof body.rating !== "number") throw new HttpError(400, "rating is required");
    const comment = typeof body.comment === "string" ? body.comment : undefined;
    const ride = reviewRide(id, body.rating, comment);
    return { ride };
  });
}
