import { connection, type NextRequest } from "next/server";
import { HttpError } from "@/lib/errors";
import { readJson, respond } from "@/lib/http";
import { requestRideMood } from "@/lib/store";

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  await connection();
  return respond(async () => {
    const { id } = await context.params;
    const body = await readJson(req);
    const mood = body.mood;
    if (mood !== "nature" && mood !== "lights" && mood !== "quiet") {
      throw new HttpError(400, "mood must be nature, lights, or quiet");
    }
    return { ride: requestRideMood(id, mood) };
  });
}