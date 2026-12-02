import assert from "node:assert/strict";
import test from "node:test";
import { CAMPUS_PLACES } from "@/lib/campus-places";
import { offerReachingRoadsFromLegs, reachesPlace, type RoadLeg } from "@/lib/road-reach";
import { distanceMeters } from "@/lib/route-path";

function wiggle(from: { lat: number; lng: number }, to: { lat: number; lng: number }, minutes: number): RoadLeg {
  const steps = 12;
  const polyline: [number, number][] = [];
  for (let index = 0; index <= steps; index += 1) {
    const t = index / steps;
    const bend = Math.sin(t * Math.PI) * 0.004;
    polyline.push([from.lat + (to.lat - from.lat) * t + bend, from.lng + (to.lng - from.lng) * t]);
  }
  polyline[0] = [from.lat, from.lng];
  polyline[polyline.length - 1] = [to.lat, to.lng];
  return { polyline, minutes };
}

test("every offered road starts at the pickup and ends within 150 m of the destination", () => {
  const places = CAMPUS_PLACES;
  for (const pickup of places) {
    for (const destination of places) {
      if (pickup.id === destination.id) continue;
      const offered = offerReachingRoadsFromLegs({
        origin: pickup,
        destination,
        directMinutes: 12,
        spare: 30,
        connect: (from, to) => wiggle(from, to, 4),
      });
      assert.ok(offered.options.length > 0, `${pickup.id} to ${destination.id} offered nothing`);
      for (const option of offered.options) {
        assert.ok(option.polyline.length >= 2, option.title);
        assert.equal(reachesPlace(option.polyline, pickup, false), true, `${option.title} misses ${pickup.name}`);
        assert.equal(reachesPlace(option.polyline, destination, true), true, `${option.title} misses ${destination.name}`);
        const end = option.polyline[option.polyline.length - 1];
        const gap = distanceMeters({ lat: end[0], lng: end[1] }, destination);
        assert.ok(gap <= 150, `${pickup.name} to ${destination.name} ${option.title} ends ${Math.round(gap)} m away`);
      }
    }
  }
});

test("a scenic road is not offered when it cannot be tied to the destination", () => {
  const union = CAMPUS_PLACES.find((place) => place.id === "union")!;
  const gallup = CAMPUS_PLACES.find((place) => place.id === "gallup")!;
  const offered = offerReachingRoadsFromLegs({
    origin: union,
    destination: gallup,
    directMinutes: 16,
    spare: 20,
    connect: () => null,
  });
  assert.ok(offered.options.every((option) => option.routeId === "direct"));
  assert.equal(reachesPlace(offered.options[0]?.polyline ?? null, gallup, true), true);
});
