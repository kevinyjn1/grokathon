import assert from "node:assert/strict";
import test from "node:test";
import { wantsCelebration } from "../lib/celebration";
import { playableRouteId } from "../lib/drive-preview";
import { isStraightChord } from "../lib/road-line";
import { songRequest, stopRequest } from "../lib/song";
import { ARRIVING_AFTER_MS } from "../lib/ride-eta";
import { customerStage, stageAllowsTalk, stageCopy } from "../lib/ride-stage";
import type { Ride, RidePlan } from "../lib/types";

function ride(partial: Partial<Ride> & { plan?: RidePlan | null }): Ride {
  return {
    rideId: "r_test",
    status: "assigned",
    pickup: "Michigan Union",
    destination: "Duderstadt Center",
    mood: null,
    talk: null,
    extraMinutes: 8,
    rideType: "scenic",
    urgent: false,
    fare: "$14",
    accepted: true,
    messages: [],
    plan: null,
    scenic: {
      title: "The River Road",
      destinationName: "Duderstadt Center",
      pickupName: "Michigan Union",
      stops: [],
      routeId: "huron-river-drive",
      polyline: null,
      geometry: "curated",
      directMinutes: 10,
      scenicMinutes: 27,
      deltaMinutes: 17,
      changeLine: null,
      prompts: [],
      tags: [],
      avoid: [],
      targetMinutes: null,
      quiet: false,
    },
    suggestions: [],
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

const plan = {
  routeId: "huron-river-drive",
  soundtrackId: "window-down",
  soundtrackName: "Window Down",
  driverName: "Alex",
  brief: "Quiet.",
  pickupTime: "6:24 PM",
  pickupMinutes: 6,
  pickupEtaAt: "2026-12-01T23:00:00.000Z",
} satisfies RidePlan;

test("the rider card changes with the trip", () => {
  assert.equal(customerStage(ride({ status: "awaiting_driver", plan: null })), "finding");
  assert.equal(customerStage(ride({ status: "assigned", plan })), "coming");
  assert.equal(customerStage(ride({ status: "en_route", plan: { ...plan, pickupArrived: true } })), "here");
  const started = "2026-12-01T23:10:00.000Z";
  assert.equal(
    customerStage(ride({ status: "en_route", plan: { ...plan, pickupArrived: true, tripStarted: true, tripStartedAt: started } }), Date.parse(started) + 5_000),
    "riding",
  );
  assert.equal(
    customerStage(
      ride({ status: "en_route", plan: { ...plan, pickupArrived: true, tripStarted: true, tripStartedAt: started } }),
      Date.parse(started) + ARRIVING_AFTER_MS + 1_000,
    ),
    "arriving",
  );
  assert.equal(customerStage(ride({ status: "done", story: "A good ride.", plan })), "arrived");
  assert.equal(customerStage(ride({ status: "done", story: "Cancelled", plan })), "cancelled");
});

test("each stage is one short line, and Grok stays available after the ride starts", () => {
  const finding = stageCopy(ride({ status: "awaiting_driver", plan: null }));
  assert.equal(finding.title, "Finding your driver");
  const waiting = stageCopy(ride({ status: "assigned", accepted: false, plan }));
  assert.equal(waiting.title, "Waiting for Alex to accept");
  const coming = stageCopy(ride({ status: "assigned", accepted: true, plan }));
  assert.equal(coming.title, "Alex is on the way");
  assert.equal(stageAllowsTalk(finding.stage), true);

  const here = stageCopy(ride({ status: "en_route", plan: { ...plan, pickupArrived: true } }));
  assert.equal(here.title, "Alex is here");
  assert.equal(stageAllowsTalk(here.stage), true);

  const started = "2026-12-01T23:10:00.000Z";
  const riding = stageCopy(
    ride({ status: "en_route", plan: { ...plan, pickupArrived: true, tripStarted: true, tripStartedAt: started } }),
    Date.parse(started) + 5_000,
  );
  assert.equal(riding.kicker, "On the ride");
  assert.match(riding.line, /North Campus/);
  assert.equal(stageAllowsTalk(riding.stage), true);

  const done = stageCopy(ride({ status: "done", story: "Arrived.", plan }));
  assert.equal(done.title, "You're here");
  assert.equal(stageAllowsTalk("arrived"), true);
  assert.equal(stageAllowsTalk("cancelled"), false);
});

test("a direct trip does not play a different road's video", () => {
  assert.equal(playableRouteId("direct"), "");
  assert.equal(playableRouteId("union-direct"), "");
  assert.equal(playableRouteId(""), "");
  assert.equal(playableRouteId("huron-river-drive"), "huron-river-drive");
  const chord: [number, number][] = [];
  for (let step = 0; step < 8; step += 1) chord.push([42.275 + step * 0.0001, -83.742 + step * 0.006]);
  assert.equal(isStraightChord(chord), true);
});

test("asking for Post Malone is a song, and stop is not", () => {
  assert.equal(songRequest("play Wow by Post Malone")?.query, "Wow Post Malone");
  assert.equal(songRequest("put on post malone")?.query, "Wow Post Malone");
  assert.equal(songRequest("more nature"), null);
  assert.equal(stopRequest("stop the music"), true);
  assert.equal(stopRequest("play Wow"), false);
});

test("only a celebrating mood asks for music", () => {
  assert.equal(wantsCelebration("celebrating"), true);
  assert.equal(wantsCelebration("I'm celebrating"), true);
  assert.equal(wantsCelebration("tired"), false);
  assert.equal(wantsCelebration(null), false);
});
