import { connection, type NextRequest } from "next/server";
import { assertAgent } from "@/lib/auth";
import { HttpError } from "@/lib/errors";
import { readJson, respond } from "@/lib/http";
import { postPayout } from "@/lib/store";

type Context = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, context: Context) {
  await connection();
  const { id } = await context.params;
  return respond(async () => {
    assertAgent(req);
    const body = await readJson(req);
    let amountCents: number | undefined;
    if (body.amountCents != null) {
      if (typeof body.amountCents !== "number") throw new HttpError(400, "amountCents must be a number");
      amountCents = body.amountCents;
    }
    const note = typeof body.note === "string" ? body.note : null;
    const ride = postPayout({ rideId: id, amountCents, note, actor: "grok" });
    return { ride };
  });
}
