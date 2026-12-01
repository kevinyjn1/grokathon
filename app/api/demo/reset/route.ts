import { connection } from "next/server";
import { resetDemoDrivers } from "@/lib/demo/drivers";
import { clearDemoRides } from "@/lib/demo/rides";
import { buildDemoState } from "@/lib/demo/state";
import { respond } from "@/lib/http";

export async function POST() {
  await connection();
  return respond(async () => {
    clearDemoRides();
    resetDemoDrivers();
    return { ok: true, state: buildDemoState() };
  });
}
