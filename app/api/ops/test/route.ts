import { connection, type NextRequest } from "next/server";
import { callbackBaseFrom, readJson, respond } from "@/lib/http";
import { sendWorkflowTest } from "@/lib/store";

export async function POST(req: NextRequest) {
  await connection();
  return respond(async () => {
    const body = await readJson(req);
    const workflow = body.workflow === "dispatch" ? "dispatch" : body.workflow === "intake" ? "intake" : null;
    if (!workflow) return { error: "workflow must be intake or dispatch" };
    const result = await sendWorkflowTest(workflow, callbackBaseFrom(req));
    return {
      workflow: result.workflow,
      rideId: result.rideId,
      delivered: result.delivery,
    };
  });
}
