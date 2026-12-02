import assert from "node:assert/strict";
import { arrivingEtaMinutes, isArrivingPhase, tripElapsedMs, tripEtaMinutes } from "../lib/ride-eta";
import type { Ride } from "../lib/types";

function ride(partial: Partial<Ride>): Ride {
  return {
    rideId: "r_test",
    status: "en_route",
    accepted: true,
    pickup: "Michigan Union",
    destination: "North Campus",
    mood: null,
    talk: "silence",
    extraMinutes: 17,
    rideType: "scenic",
    urgent: false,
    fare: null,
    plan: null,
    scenic: null,
    suggestions: [],
    messages: [],
    story: null,
    riderId: null,
    persona: null,
    major: null,
    occasion: null,
    offeredRouteIds: [],
    decision: { road: null, dispatch: null },
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...partial,
  };
}

const started = "2026-12-01T12:00:00.000Z";
const t0 = Date.parse(started);

assert.equal(isArrivingPhase(0), false);
assert.equal(isArrivingPhase(27_999), false);
assert.equal(isArrivingPhase(28_000), true);
assert.equal(arrivingEtaMinutes(28_000), 2);
assert.equal(arrivingEtaMinutes(31_000), 2);
assert.equal(arrivingEtaMinutes(32_000), 1);
assert.equal(arrivingEtaMinutes(40_000), 1);

const moving = ride({
  plan: {
    routeId: "huron-river-drive",
    soundtrackId: null,
    soundtrackName: null,
    driverName: "Alex",
    brief: "The River Road. Quiet ride.",
    pickupTime: "12:03 PM",
    pickupArrived: true,
    tripStarted: true,
    tripStartedAt: started,
  },
});

assert.equal(tripElapsedMs(moving, t0 + 12_000), 12_000);
assert.equal(tripEtaMinutes(moving, t0 + 12_000), null);
assert.equal(tripEtaMinutes(moving, t0 + 29_000), 2);
assert.equal(tripEtaMinutes(moving, t0 + 34_000), 1);
assert.equal(tripEtaMinutes(moving, t0 + 60_000), 1);

console.log("ride-eta ok");
