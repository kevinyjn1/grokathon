import { connection, type NextRequest } from "next/server";
import {
  beginDemoRun,
  getDemoMeta,
  prepareRosterForRobotaxiRun,
  prepareRosterForRun,
} from "@/lib/demo/drivers";
import { clearDemoRides } from "@/lib/demo/rides";
import { buildScriptedBookingOption } from "@/lib/demo/script";
import { buildDemoState } from "@/lib/demo/state";
import { HttpError } from "@/lib/errors";
import { callbackBaseFrom, respond } from "@/lib/http";
import { bookRide } from "@/lib/store";
import { getDb } from "@/lib/db";

function deleteRide(rideId: string | null) {
  if (!rideId) return;
  const database = getDb();
  try {
    database.prepare("DELETE FROM messages WHERE ride_id = ?").run(rideId);
    database.prepare("DELETE FROM rides WHERE id = ?").run(rideId);
  } catch {
    // Shared DB may be locked.
  }
}

export async function POST(req: NextRequest) {
  await connection();
  return respond(async () => {
    let preferRobotaxi = false;
    try {
      const body = (await req.json()) as { preferRobotaxi?: boolean };
      preferRobotaxi = Boolean(body?.preferRobotaxi);
    } catch {
      preferRobotaxi = false;
    }

    // Remember prior scripted ride; delete it only after the new ride is live.
    const previousRideId = getDemoMeta().runRideId;
    const driver = preferRobotaxi ? prepareRosterForRobotaxiRun() : prepareRosterForRun();
    if (!driver) throw new HttpError(409, "No free drivers");
    // prepareRoster clears runRideId; clearDemoRides no longer sees the old id — delete explicitly later.
    if (!preferRobotaxi) clearDemoRides();

    const booking = await buildScriptedBookingOption();
    const ride = await bookRide({
      pickupId: booking.pickupId,
      destinationId: booking.destinationId,
      option: {
        ...booking.option,
      },
      callbackBaseUrl: callbackBaseFrom(req),
      driverName: driver.name,
    });
    beginDemoRun(ride.rideId, driver.id);
    if (previousRideId && previousRideId !== ride.rideId) deleteRide(previousRideId);
    return { ok: true, ride, state: buildDemoState() };
  }, 201);
}
