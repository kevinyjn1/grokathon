import { connection, type NextRequest } from "next/server";
import {
  beginDemoRun,
  prepareRosterForRobotaxiRun,
  prepareRosterForRun,
} from "@/lib/demo/drivers";
import { clearDemoRides } from "@/lib/demo/rides";
import { buildScriptedBookingOption } from "@/lib/demo/script";
import { buildDemoState } from "@/lib/demo/state";
import { callbackBaseFrom, respond } from "@/lib/http";
import { catchUp, confirmDispatch, getPublicRide, startIntake } from "@/lib/store";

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

    const booking = await buildScriptedBookingOption();
    const base = callbackBaseFrom(req);
    const started = await startIntake({
      pickupId: booking.pickupId,
      destinationId: booking.destinationId,
      mood: "tired",
      persona: "current_student",
      said: "I am tired",
      callbackBaseUrl: base,
    });
    const seconds = Number(process.env.GROK_FALLBACK_AFTER_SECONDS) || 45;
    const deadline = Date.now() + seconds * 1000 + 800;
    let current = started.ride;
    while (current.status === "awaiting_road" && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 400));
      await catchUp(current.rideId);
      current = getPublicRide(current.rideId) ?? current;
    }
    if (current.status === "awaiting_road") await catchUp(current.rideId);
    const confirmed = await confirmDispatch(started.ride.rideId, { callbackBaseUrl: base });
    beginDemoRun(confirmed.ride.rideId, driver?.id ?? null);
    return { ok: true, ride: confirmed.ride, state: buildDemoState() };
  }, 201);
}
