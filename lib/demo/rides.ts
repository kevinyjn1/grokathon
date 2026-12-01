import { getDb } from "@/lib/db";
import { getDemoMeta } from "@/lib/demo/drivers";

/** Clear only the previous scripted demo ride. Never wipe live bookings. */
export function clearDemoRides() {
  const meta = getDemoMeta();
  if (!meta.runRideId) return;
  const database = getDb();
  try {
    database.prepare("DELETE FROM messages WHERE ride_id = ?").run(meta.runRideId);
    database.prepare("DELETE FROM rides WHERE id = ?").run(meta.runRideId);
  } catch {
    // Shared DB may be locked; iframe bump still reloads the phones.
  }
}
