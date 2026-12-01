import { connection, type NextRequest } from "next/server";
import {
  beginDemoRun,
  prepareRosterForRobotaxiRun,
  prepareRosterForRun,
} from "@/lib/demo/drivers";
import { clearDemoRides } from "@/lib/demo/rides";
import { buildScriptedBookingOption } from "@/lib/demo/script";
import { buildDemoState } from "@/lib/demo/state";
import { HttpError } from "@/lib/errors";
import { callbackBaseFrom, respond } from "@/lib/http";
import { bookRide } from "@/lib/store";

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

    // Reset leftover persona / prior demo rides so only this scripted booking exists.
    clearDemoRides();
    const driver = preferRobotaxi ? prepareRosterForRobotaxiRun() : prepareRosterForRun();
    if (!driver) throw new HttpError(409, "No free drivers");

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
    return { ok: true, ride, state: buildDemoState() };
  }, 201);
}
