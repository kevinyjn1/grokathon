import assert from "node:assert/strict";
import test from "node:test";
import {
  buildGlide,
  distanceMeters,
  frameIndexForDistance,
  GLIDE_MAX_MS,
  GLIDE_MIN_MS,
  GLIDE_RANGE_MAX,
  GLIDE_RANGE_MIN,
  GLIDE_TILT_MAX,
  GLIDE_TILT_MIN,
  headingDegrees,
  lerpAngle,
  smootherstep,
  traceRoute,
} from "./route-path.ts";

const ARBORETUM = [
  [42.277103, -83.738014],
  [42.2764, -83.7342],
  [42.2789, -83.7284],
  [42.2815, -83.7253],
  [42.2801, -83.7185],
  [42.2784, -83.7055],
  [42.2806, -83.6847],
  [42.2852, -83.698],
  [42.2904, -83.712],
  [42.2914, -83.7162],
  [42.291176, -83.715767],
];

function nearest(point, line) {
  let best = Number.POSITIVE_INFINITY;
  for (let index = 0; index < line.length - 1; index += 1) {
    const start = line[index];
    const end = line[index + 1];
    const length = distanceMeters(start, end);
    const steps = Math.max(1, Math.ceil(length / 8));
    for (let step = 0; step <= steps; step += 1) {
      const t = step / steps;
      const lat = start.lat + (end.lat - start.lat) * t;
      const lng = start.lng + (end.lng - start.lng) * t;
      best = Math.min(best, distanceMeters(point, { lat, lng }));
    }
  }
  return best;
}

function headingDelta(from, to) {
  return Math.abs(((((to - from) % 360) + 540) % 360) - 180);
}

test("smootherstep eases in and out without moving the midpoint", () => {
  assert.equal(smootherstep(0), 0);
  assert.equal(smootherstep(1), 1);
  assert.equal(smootherstep(0.5), 0.5);
  assert.ok(smootherstep(0.1) < 0.1);
  assert.ok(smootherstep(0.9) > 0.9);
  assert.ok(smootherstep(-1) === 0);
  assert.ok(smootherstep(2) === 1);
});

test("lerpAngle takes the short way around north", () => {
  assert.ok(Math.abs(lerpAngle(350, 10, 0.5) - 0) < 1e-6);
  assert.ok(Math.abs(lerpAngle(10, 350, 0.5) - 0) < 1e-6);
  assert.ok(Math.abs(lerpAngle(0, 90, 0.5) - 45) < 1e-6);
});

test("frameIndexForDistance follows the traveled distance", () => {
  const distances = [0, 100, 200];
  assert.equal(frameIndexForDistance(distances, 0), 0);
  assert.equal(frameIndexForDistance(distances, 50), 0);
  assert.equal(frameIndexForDistance(distances, 100), 1);
  assert.equal(frameIndexForDistance(distances, 250), 2);
  assert.equal(frameIndexForDistance([], 10), 0);
});

test("a northbound line keeps its heading and a steady pace", () => {
  const path = buildGlide(
    [
      [42.27, -83.74],
      [42.29, -83.74],
    ],
    ["Fuller"],
  );
  const start = path.sample(0);
  const end = path.sample(1);
  assert.ok(distanceMeters(start, { lat: 42.27, lng: -83.74 }) < 2);
  assert.ok(distanceMeters(end, { lat: 42.29, lng: -83.74 }) < 2);
  assert.ok(Math.abs(path.atDistance(path.total / 2).lat - 42.28) < 0.0004);
  for (let step = 0; step <= 10; step += 1) {
    const pose = path.atDistance((path.total * step) / 10);
    assert.ok(headingDelta(pose.heading, 0) < 5, `heading ${pose.heading}`);
  }
  let previous = -1;
  for (let step = 0; step <= 20; step += 1) {
    const distance = path.sample(step / 20).distance;
    assert.ok(distance >= previous - 0.01);
    previous = distance;
  }
});

test("an east-then-north corner turns instead of snapping", () => {
  const line = [
    { lat: 42.27, lng: -83.75 },
    { lat: 42.27, lng: -83.74 },
    { lat: 42.28, lng: -83.74 },
  ];
  const path = buildGlide(
    line.map((point) => [point.lat, point.lng]),
    ["East", "North"],
  );
  assert.ok(headingDelta(path.atDistance(0).heading, 90) < 12);
  assert.ok(headingDelta(path.atDistance(path.total).heading, 0) < 12);
  assert.equal(path.atDistance(0).leg, "East");
  assert.equal(path.atDistance(path.total).leg, "North");
  let sawTurn = false;
  let previous = path.atDistance(0).heading;
  for (let distance = 20; distance <= path.total; distance += 20) {
    const pose = path.atDistance(distance);
    const delta = headingDelta(previous, pose.heading);
    assert.ok(delta < 50, `heading jumped ${delta}`);
    if (pose.heading > 15 && pose.heading < 75) sawTurn = true;
    assert.ok(nearest(pose, line) <= 21, `left the road by ${nearest(pose, line)}`);
    previous = pose.heading;
  }
  assert.equal(sawTurn, true);
});

test("camera range, tilt, and duration stay in the flyover window", () => {
  const path = buildGlide(ARBORETUM, ["Diag", "Nichols Arboretum", "Geddes", "Gallup", "Bonisteel", "Duderstadt"]);
  assert.ok(path.durationMs >= GLIDE_MIN_MS && path.durationMs <= GLIDE_MAX_MS);
  assert.equal(path.sample(0).leg, "Diag");
  assert.equal(path.sample(1).leg, "Duderstadt");
  assert.ok(distanceMeters(path.sample(0), { lat: ARBORETUM[0][0], lng: ARBORETUM[0][1] }) < 2);
  assert.ok(distanceMeters(path.sample(1), { lat: ARBORETUM.at(-1)[0], lng: ARBORETUM.at(-1)[1] }) < 2);
  const road = ARBORETUM.map(([lat, lng]) => ({ lat, lng }));
  let previous = path.atDistance(0).heading;
  for (let distance = 30; distance <= path.total; distance += 30) {
    const along = path.atDistance(distance);
    assert.ok(nearest(along, road) <= 21, `arboretum left the road by ${nearest(along, road)}`);
    assert.ok(headingDelta(previous, along.heading) < 70, `heading jumped ${headingDelta(previous, along.heading)}`);
    previous = along.heading;
  }
  for (let step = 0; step <= 20; step += 1) {
    const pose = path.sample(step / 20);
    assert.ok(pose.range >= GLIDE_RANGE_MIN && pose.range <= GLIDE_RANGE_MAX);
    assert.ok(pose.tilt >= GLIDE_TILT_MIN && pose.tilt <= GLIDE_TILT_MAX);
    assert.ok(Number.isFinite(pose.heading));
  }
});

test("traceRoute still anchors the first and last sample", () => {
  const trace = traceRoute(
    [
      [42.27, -83.74],
      [42.28, -83.74],
    ],
    ["Fuller", "Campus"],
  );
  assert.equal(trace.samples[0].leg, "Fuller");
  assert.ok(Math.abs(trace.samples[0].lat - 42.27) < 1e-6);
  assert.equal(trace.samples.at(-1).leg, "Campus");
  assert.ok(headingDelta(trace.samples[0].heading, headingDegrees(trace.samples[0], trace.samples.at(-1))) < 5);
});
