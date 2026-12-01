import { getDb } from "@/lib/db";
import { getDemoMeta } from "@/lib/demo/drivers";

/** Clear prior demo rides so the driver board shows only the scripted ride. */
export function clearDemoRides() {
  const meta = getDemoMeta();
  const database = getDb();
  try {
    if (meta.runRideId) {
      database.prepare("DELETE FROM rides WHERE id = ?").run(meta.runRideId);
    }
    database.prepare("DELETE FROM rides WHERE status IN ('filed', 'assigned', 'en_route', 'done')").run();
  } catch {
    // Shared DB may be locked; iframe bump still reloads the phones.
  }
}
