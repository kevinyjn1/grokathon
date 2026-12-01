import { connection, type NextRequest } from "next/server";
import { readJson, respond } from "@/lib/http";
import { applyAction, catchUp, getPublicRide } from "@/lib/store";

type Context = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, context: Context) {
  await connection();
  const { id } = await context.params;
  return respond(async () => {
    await catchUp(id);
    const ride = getPublicRide(id);
    // Soft-miss during demo iframe handoff (reset / robotaxi next) so browsers
    // do not log a 404 console error while the phone URL catches up.
    if (!ride) return { ride: null, error: "Ride not found" };
    return { ride };
  });
}

export async function PATCH(req: NextRequest, context: Context) {
  await connection();
  const { id } = await context.params;
  return respond(async () => {
    const body = await readJson(req);
    const action = typeof body.action === "string" ? body.action : "";
    const suggestionId = typeof body.suggestionId === "string" ? body.suggestionId : undefined;
    return { ride: applyAction(id, action, suggestionId) };
  });
}
