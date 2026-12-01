import { connection, type NextRequest } from "next/server";
import { beginDemoRun, pickFreeDriver } from "@/lib/demo/drivers";
import { buildScriptedBookingOption } from "@/lib/demo/script";
import { buildDemoState } from "@/lib/demo/state";
import { HttpError } from "@/lib/errors";
import { callbackBaseFrom, respond } from "@/lib/http";
import { bookRide } from "@/lib/store";

export async function POST(req: NextRequest) {
  await connection();
  return respond(async () => {
    const driver = pickFreeDriver();
    if (!driver) throw new HttpError(409, "No free drivers");
    const booking = await buildScriptedBookingOption();
    const ride = await bookRide({
      pickupId: booking.pickupId,
      destinationId: booking.destinationId,
      option: {
        ...booking.option,
      },
      callbackBaseUrl: callbackBaseFrom(req),
    });
    beginDemoRun(ride.rideId, driver.id);
    return { ok: true, ride, state: buildDemoState() };
  }, 201);
}
