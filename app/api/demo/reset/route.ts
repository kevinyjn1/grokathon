import { connection } from "next/server";
import { resetDemoDrivers } from "@/lib/demo/drivers";
import { buildDemoState } from "@/lib/demo/state";
import { respond } from "@/lib/http";

export async function POST() {
  await connection();
  return respond(async () => {
    // Demo-owned tables only. Shared rides store has no public reset helper.
    resetDemoDrivers();
    return { ok: true, state: buildDemoState() };
  });
}
