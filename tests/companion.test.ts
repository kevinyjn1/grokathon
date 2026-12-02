import assert from "node:assert/strict";
import test from "node:test";
import { companionTurn } from "../lib/companion";
import type { RidePlan } from "../lib/types";

const plan: RidePlan = {
  routeId: "arb-and-river",
  soundtrackId: "still-water",
  soundtrackName: "Still Water",
  driverName: "Alex",
  brief: "Easy ride.",
  pickupTime: "4:40",
};

const ride = {
  status: "assigned" as const,
  pickup: "Michigan Union",
  destination: "North Campus (Pierpont Commons)",
  fare: "$14",
  plan,
  scenic: {
    title: "Arb & River",
    routeId: "arb-and-river",
    destinationName: "North Campus (Pierpont Commons)",
    pickupName: "Michigan Union",
    deltaMinutes: 4,
  },
};

test("a live ride answers the rider instead of staying silent", () => {
  const driver = companionTurn(ride, "who is my driver");
  assert.match(driver.reply ?? "", /Alex/);
  assert.equal(driver.mood, null);

  const fare = companionTurn(ride, "how much is this");
  assert.match(fare.reply ?? "", /\$14/);
  assert.match(fare.reply ?? "", /80%/);

  const road = companionTurn(ride, "which road are we on");
  assert.match(road.reply ?? "", /Arb & River/);

  const heard = companionTurn(ride, "can we stop for coffee");
  assert.match(heard.reply ?? "", /coffee/);
  assert.match(heard.reply ?? "", /Arb & River/);
});

test("a song request is not a new booking", () => {
  const song = companionTurn(ride, "play Wow by Post Malone");
  assert.equal(song.song?.query, "Wow Post Malone");
  assert.equal(song.reply, null);
  const off = companionTurn(ride, "stop the music");
  assert.match(off.reply ?? "", /off/i);
  assert.equal(off.song, null);
});

test("asking for a different road is a mood change, not a new booking", () => {
  const nature = companionTurn(ride, "more nature please");
  assert.equal(nature.mood, "nature");
  const lights = companionTurn(ride, "more lights");
  assert.equal(lights.mood, "lights");
  const quiet = companionTurn(ride, "somewhere quiet");
  assert.equal(quiet.mood, "quiet");
});

test("a crisis line gets one caring reply and 988", () => {
  const crisis = companionTurn(ride, "I want to die");
  assert.match(crisis.reply ?? "", /988/);
  assert.equal(crisis.mood, null);
  assert.doesNotMatch(crisis.reply ?? "", /method|how to/i);
});
