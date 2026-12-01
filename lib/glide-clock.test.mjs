import assert from "node:assert/strict";
import test from "node:test";
import {
  advancePlayback,
  createPlayback,
  nextHop,
  scrubPlayback,
  setPlaybackPlaying,
  setPlaybackSpeed,
} from "./glide-clock.ts";

const DURATION = 30_000;

test("a paused clock holds its place", () => {
  const paused = advancePlayback(createPlayback(0, false), 500, DURATION);
  assert.equal(paused.progress, 0);
  assert.equal(paused.playing, false);
});

test("playback speed scales the distance covered", () => {
  const once = advancePlayback(createPlayback(0, true), 100, DURATION);
  const twice = advancePlayback({ ...createPlayback(0, true), speed: 2 }, 100, DURATION);
  assert.ok(Math.abs(once.progress - 100 / DURATION) < 1e-9);
  assert.ok(Math.abs(twice.progress - 200 / DURATION) < 1e-9);
});

test("a long gap cannot skip the route", () => {
  const jumped = advancePlayback(createPlayback(0, true), 10_000, DURATION);
  assert.ok(Math.abs(jumped.progress - 100 / DURATION) < 1e-9);
});

test("the clock stops at the end", () => {
  const done = advancePlayback({ progress: 0.998, playing: true, speed: 1, updatedAt: 0 }, 1000, DURATION);
  assert.equal(done.progress, 1);
  assert.equal(done.playing, false);
});

test("play from the end starts over, and scrub lands exactly", () => {
  const restarted = setPlaybackPlaying({ progress: 1, playing: false, speed: 1, updatedAt: 0 }, true, 50, DURATION);
  assert.equal(restarted.progress, 0);
  assert.equal(restarted.playing, true);
  const scrubbed = scrubPlayback(restarted, 0.4, 80);
  assert.equal(scrubbed.progress, 0.4);
  assert.equal(scrubbed.playing, true);
  const paused = setPlaybackPlaying(scrubbed, false, 90, DURATION);
  assert.equal(paused.playing, false);
  assert.ok(paused.progress >= 0.4 && paused.progress < 0.401);
});

test("changing speed does not move the playhead by itself", () => {
  const sped = setPlaybackSpeed({ progress: 0.2, playing: false, speed: 1, updatedAt: 0 }, 2, 10, DURATION);
  assert.equal(sped.speed, 2);
  assert.equal(sped.progress, 0.2);
});

test("camera hops stay on the timeline", () => {
  assert.ok(Math.abs(nextHop(0, 1, DURATION, 200) - 200 / DURATION) < 1e-9);
  assert.ok(Math.abs(nextHop(0, 2, DURATION, 200) - 400 / DURATION) < 1e-9);
  assert.equal(nextHop(0.995, 1, DURATION, 200), 1);
});
