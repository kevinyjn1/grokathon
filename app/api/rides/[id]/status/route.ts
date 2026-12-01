import { connection, type NextRequest } from "next/server";
import { assertAgent, skipDemoAgent } from "@/lib/auth";
import { HttpError } from "@/lib/errors";
import { readJson, respond } from "@/lib/http";
import { setStatus } from "@/lib/store";

type Context = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, context: Context) {
  await connection();
  const { id } = await context.params;
  return respond(async () => {
    assertAgent(req);
    const body = await readJson(req);
    const status = typeof body.status === "string" ? body.status : "";
    const reason = typeof body.reason === "string" ? body.reason : null;
    if (!status) throw new HttpError(400, "status is required");
    const ride = await setStatus({
      rideId: id,
      status,
      reason,
      actor: "grok",
      skipDemoAgent: skipDemoAgent(req),
    });
    return { ride };
  });
}
