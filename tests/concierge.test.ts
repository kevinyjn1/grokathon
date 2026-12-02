import assert from "node:assert/strict";
import test from "node:test";
import { decideTurn } from "@/lib/concierge";
import { lineForMap } from "@/lib/road-line";
import { chooseCurated, parseCuratedFile } from "@/lib/curated-routes";
import { greetingFor } from "@/lib/riders";
import { drawableRoadLine, ROAD_LINE_RULES, withoutSelfCrossings } from "@/lib/road-line";
import { conciergeModelEnabled, grokModel } from "@/lib/grok";
import type { RideMessage, ScenicPlan } from "@/lib/types";

const tonight = { seasonal: null, weather: null, midnightMadness: false, closureNote: null };

function ride(lines: string[], grok: string[] = []) {
  const messages: RideMessage[] = [];
  lines.forEach((text, index) => {
    messages.push({ from: "rider", text });
    const reply = grok[index];
    if (reply) messages.push({ from: "grok", text: reply });
  });
  return messages;
}

test("a sad rider is acknowledged once and not asked the same question again", async () => {
  const first = await decideTurn({
    messages: ride(["i feel so sad"]),
    status: "talking",
    accepted: false,
    scenic: null,
    profile: null,
    tonight,
    routes: [],
    lookup: async () => null,
  });
  assert.match(first.reply ?? "", /sorry today was heavy/i);
  assert.doesNotMatch(first.reply ?? "", /^Where are you headed\?$/);
  assert.equal(first.file, null);

  const second = await decideTurn({
    messages: ride(["i feel so sad", "i feel so sad"], [first.reply ?? ""]),
    status: "talking",
    accepted: false,
    scenic: first.scenic,
    profile: null,
    tonight,
    routes: [],
    lookup: async () => null,
  });
  assert.notEqual(second.reply, first.reply);
  assert.match(second.reply ?? "", /where should i drop you/i);
});

test("ross resolves to a pinned plan with no invented road line", async () => {
  const asked = await decideTurn({
    messages: ride(["i feel so sad"]),
    status: "talking",
    accepted: false,
    scenic: null,
    profile: null,
    tonight,
    routes: [],
    lookup: async () => null,
  });
  const decision = await decideTurn({
    messages: ride(["i feel so sad", "i want to go to ross building"], [asked.reply ?? ""]),
    status: "talking",
    accepted: false,
    scenic: asked.scenic,
    profile: null,
    tonight,
    routes: [],
    lookup: async () => null,
  });
  assert.equal(decision.file, "custom");
  assert.equal(decision.custom?.destination, "Ross School of Business");
  assert.equal(decision.scenic?.polyline, null);
  assert.equal(decision.scenic?.geometry, null);
  assert.ok((decision.scenic?.stops.length ?? 0) >= 1);
  assert.match(decision.reply ?? "", /Ross/);
  assert.match(decision.reply ?? "", /Scenic pins are ready|real road/i);
  assert.equal(decision.scenic?.stops.some((stop) => /arboretum/i.test(stop.name)), true);
});

test("the classic north campus intake still asks for minutes, then files", async () => {
  const first = await decideTurn({
    messages: ride(["I'm sad, I need to go to North Campus"]),
    status: "talking",
    accepted: false,
    scenic: null,
    profile: null,
    tonight,
    routes: [],
    lookup: async () => null,
  });
  assert.match(first.reply ?? "", /extra minutes/);
  assert.match(first.reply ?? "", /sorry today was heavy/i);
  assert.equal(first.file, null);

  const second = await decideTurn({
    messages: ride(["I'm sad, I need to go to North Campus", "8"], [first.reply ?? ""]),
    status: "talking",
    accepted: false,
    scenic: null,
    profile: null,
    tonight,
    routes: [],
    lookup: async () => null,
  });
  assert.match(second.reply ?? "", /silence/);
  assert.equal(second.file, null);

  const third = await decideTurn({
    messages: ride(["I'm sad, I need to go to North Campus", "8", "silence"], [first.reply ?? "", second.reply ?? ""]),
    status: "talking",
    accepted: false,
    scenic: null,
    profile: null,
    tonight,
    routes: [],
    lookup: async () => null,
  });
  assert.equal(third.file, "classic");
  assert.equal(third.reply, null);
});

test("an unsafe rider is filed direct with no scenic upsell", async () => {
  const decision = await decideTurn({
    messages: ride(["I don't feel safe"]),
    status: "talking",
    accepted: false,
    scenic: null,
    profile: null,
    tonight,
    routes: [],
    lookup: async () => null,
  });
  assert.equal(decision.file, "classic");
  assert.equal(decision.scenic, null);
  assert.equal(decision.reply, null);
});

test("more nature changes the stops and says what changed", async () => {
  const asked = await decideTurn({
    messages: ride(["i feel so sad"]),
    status: "talking",
    accepted: false,
    scenic: null,
    profile: null,
    tonight,
    routes: [],
    lookup: async () => null,
  });
  const planned = await decideTurn({
    messages: ride(["i feel so sad", "more lights, Kerrytown"], [asked.reply ?? ""]),
    status: "talking",
    accepted: false,
    scenic: asked.scenic,
    profile: null,
    tonight,
    routes: [],
    lookup: async () => null,
  });
  const revised = await decideTurn({
    messages: [{ from: "rider", text: "i feel so sad" }, { from: "grok", text: asked.reply ?? "" }, { from: "rider", text: "Kerrytown" }, { from: "grok", text: planned.reply ?? "" }, { from: "rider", text: "more nature" }],
    status: "assigned",
    accepted: true,
    scenic: planned.scenic,
    profile: null,
    tonight,
    routes: [],
    lookup: async () => null,
  });
  assert.match(revised.reply ?? "", /huron river drive/i);
  assert.equal(revised.suggestionText != null, true);
  assert.equal(revised.scenic?.polyline, null);
  const names = revised.scenic?.stops.map((stop) => stop.id) ?? [];
  assert.equal(names.includes("south-main"), false);
  assert.equal(names.includes("arb"), true);
});

test("road lines reject shortcuts and accept a dense trace", () => {
  assert.equal(drawableRoadLine([[42.27, -83.74], [42.29, -83.71]]), null);
  const straight: [number, number][] = [];
  for (let step = 0; step < 12; step += 1) straight.push([42.27 + step * 0.001, -83.75]);
  assert.equal(drawableRoadLine(straight), null);
  const dense: [number, number][] = [];
  for (let step = 0; step < 12; step += 1) dense.push([42.27 + step * 0.002, -83.75 + (step % 2) * 0.004]);
  assert.equal(drawableRoadLine(dense)?.length, 12);
  assert.equal(ROAD_LINE_RULES.minPoints >= 6, true);
  const sketch = {
    road: false,
    coordinates: [
      [42.277, -83.738],
      [42.275, -83.742],
    ] as [number, number][],
  };
  assert.equal(lineForMap(sketch, null), null);
});

test("a simplified trace loses the loop that crosses itself", () => {
  const line: [number, number][] = [
    [42.27, -83.75],
    [42.271, -83.748],
    [42.272, -83.746],
    [42.273, -83.744],
    [42.274, -83.742],
    [42.273, -83.74],
    [42.272, -83.738],
    [42.276, -83.741],
    [42.277, -83.743],
    [42.271, -83.736],
    [42.272, -83.734],
    [42.273, -83.732],
  ];
  const open = withoutSelfCrossings(line);
  assert.equal(open.some((point) => point[0] > 42.275), false);
  assert.equal(open.length < line.length, true);
  const drawn = drawableRoadLine(line);
  assert.equal(drawn != null, true);
  assert.equal(drawn?.some((point) => point[0] > 42.275), false);
});

test("curated routes are chosen only when their polyline is a real trace", () => {
  const dense: [number, number][] = [];
  for (let step = 0; step < 12; step += 1) dense.push([42.28 + step * 0.002, -83.74 + (step % 2) * 0.004]);
  const routes = parseCuratedFile({
    routes: [
      {
        routeId: "river-road",
        name: "River road",
        pitch: "Along the Huron.",
        destination: "Duderstadt",
        tags: ["river", "quiet"],
        moods: ["tired"],
        extraMinutes: 12,
        direct: false,
        durationMinutes: 22,
        waypoints: [{ name: "Gallup Park", lat: 42.2736, lng: -83.6918, tags: ["river"] }],
        polyline: dense,
      },
      {
        routeId: "shortcut",
        name: "Through the Diag",
        destination: "Michigan Union",
        tags: ["city"],
        polyline: [
          [42.277, -83.738],
          [42.275, -83.742],
        ],
      },
    ],
  });
  assert.equal(routes.length, 1);
  assert.equal(routes[0].routeId, "river-road");
  const chosen = chooseCurated(routes, { destination: "Duderstadt", tags: ["quiet", "river"], avoid: [], direct: false, targetExtra: 8 });
  assert.equal(chosen?.routeId, "river-road");
});

test("a returning rider is greeted from the last quiet stop", () => {
  const greeting = greetingFor({
    id: "rider-1",
    name: null,
    rides: [
      {
        rideId: "r_1",
        destination: "Ross School of Business",
        mood: "post-exam low",
        stops: ["Nichols Arboretum"],
        tags: ["quiet"],
        talk: "silence",
        at: "2026-12-01T00:00:00.000Z",
      },
    ],
  });
  assert.equal(greeting, "Welcome back. Back to the Arb, or somewhere new?");
});

test("the model hook stays off unless explicitly enabled", () => {
  const previous = {
    flag: process.env.XAI_CONCIERGE,
    key: process.env.XAI_API_KEY,
    model: process.env.XAI_MODEL,
  };
  delete process.env.XAI_CONCIERGE;
  process.env.XAI_API_KEY = "present";
  delete process.env.XAI_MODEL;
  assert.equal(conciergeModelEnabled(), false);
  assert.equal(grokModel(), "grok-4.20-0309-non-reasoning");
  process.env.XAI_CONCIERGE = "1";
  assert.equal(conciergeModelEnabled(), true);
  if (previous.flag == null) delete process.env.XAI_CONCIERGE;
  else process.env.XAI_CONCIERGE = previous.flag;
  if (previous.key == null) delete process.env.XAI_API_KEY;
  else process.env.XAI_API_KEY = previous.key;
  if (previous.model == null) delete process.env.XAI_MODEL;
  else process.env.XAI_MODEL = previous.model;
});

test("scenic type stays optional on an empty plan", () => {
  const scenic: ScenicPlan | null = null;
  assert.equal(scenic, null);
});
