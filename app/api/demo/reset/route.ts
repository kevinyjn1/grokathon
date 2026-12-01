import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { getDemoMeta, resetDemoDrivers } from "@/lib/demo/drivers";
import { buildDemoState } from "@/lib/demo/state";
import { respond } from "@/lib/http";

function clearDemoRides() {
  const meta = getDemoMeta();
  const database = getDb();
  try {
    if (meta.runRideId) {
      database.prepare("DELETE FROM rides WHERE id = ?").run(meta.runRideId);
    }
    // Demo judge view needs an empty driver queue after reset.
    database.prepare("DELETE FROM rides WHERE status IN ('filed', 'assigned', 'en_route', 'done')").run();
  } catch {
    // Shared DB may be locked; iframe bump still reloads the phones.
  }
}

export async function POST() {
  await connection();
  return respond(async () => {
    clearDemoRides();
    resetDemoDrivers();
    return { ok: true, state: buildDemoState() };
  });
}
