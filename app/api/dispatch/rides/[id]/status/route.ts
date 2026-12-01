import { connection, type NextRequest } from "next/server";
import { HttpError } from "@/lib/errors";
import { readJson, respond } from "@/lib/http";
import { addMessage, getRide, setStatus } from "@/lib/store";

type Context = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, context: Context) {
  await connection();
  const { id } = await context.params;
  return respond(async () => {
    const body = await readJson(req);
    const status = typeof body.status === "string" ? body.status : "";
    const reason = typeof body.reason === "string" ? body.reason : null;
    if (!status) throw new HttpError(400, "status is required");
    const ride = await setStatus({ rideId: id, status, reason, actor: "driver" });
    if (status === "en_route") {
      addMessage({
        rideId: id,
        author: "driver",
        body: `On my way to ${ride.pickupAddress}.`,
      });
    }
    return { ride: getRide(id) };
  });
}
