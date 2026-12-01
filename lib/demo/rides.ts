import { getDb } from "@/lib/db";

/** Wipe the demo rides DB so Reset / Run start from a clean idle. */
export function clearDemoRides() {
  const database = getDb();
  try {
    database.exec("DELETE FROM messages; DELETE FROM rides;");
  } catch {
    // Shared DB may be locked; iframe bump still reloads the phones.
  }
}
