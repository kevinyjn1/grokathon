import assert from "node:assert/strict";
import { CAMPUS_PLACES } from "../lib/campus-places";
import { CREW } from "../lib/crew";
import { minutesAsDriverMoves, pickupEtaLabel, straightLineMinutes } from "../lib/pickup-eta";

const union = CAMPUS_PLACES.find((place) => place.id === "union")!;
const pierpont = CAMPUS_PLACES.find((place) => place.id === "pierpont")!;
const free = CREW.filter((driver) => driver.id !== "priya");

function nearest(place: { lat: number; lng: number }) {
  const ranked = free
    .map((driver) => straightLineMinutes(driver, place))
    .filter((minutes): minutes is number => minutes != null)
    .sort((a, b) => a - b);
  return ranked[0] ?? null;
}

const unionMinutes = nearest(union);
const pierpontMinutes = nearest(pierpont);
assert.notEqual(unionMinutes, null);
assert.notEqual(pierpontMinutes, null);
assert.notEqual(unionMinutes, pierpontMinutes);

const started = "2026-12-01T20:00:00.000Z";
const t0 = Date.parse(started);
assert.equal(minutesAsDriverMoves(unionMinutes!, started, t0), unionMinutes);
assert.ok(minutesAsDriverMoves(unionMinutes!, started, t0 + 60_000)! < unionMinutes!);
assert.equal(pickupEtaLabel(null), "Pickup time soon");
assert.equal(pickupEtaLabel(unionMinutes), `About ${unionMinutes} min to pickup`);
assert.equal(straightLineMinutes(null, union), null);

console.log("pickup-eta ok", unionMinutes, pierpontMinutes);
