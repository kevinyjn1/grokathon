import assert from "node:assert/strict";
import test from "node:test";
import { roadsForSpare } from "../lib/route-options";
import { ensureReason, parseFeeling, parseSpareMinutes, riderReason } from "../lib/spare";
import { intakeRequestInstructions } from "../lib/webhook";

const union = { lat: 42.27505, lng: -83.74255 };
const duderstadt = { lat: 42.29145, lng: -83.71655 };

test("a typed sentence carries spare minutes and a feeling", () => {
  const text = "I have twenty minutes and I am tired";
  assert.equal(parseSpareMinutes(text), 20);
  assert.equal(parseFeeling(text), "tired");
  assert.equal(parseSpareMinutes("None"), 0);
  assert.equal(parseFeeling("I feel overwhelmed"), "anxious");
});

test("none is only the direct ride, and 10 and 30 minutes cannot share a road", () => {
  const none = roadsForSpare(union, duderstadt, 0);
  const ten = roadsForSpare(union, duderstadt, 10);
  const thirty = roadsForSpare(union, duderstadt, 30);
  assert.deepEqual(
    none.options.map((option) => option.routeId),
    ["direct"],
  );
  assert.equal(none.options[0]?.extraMinutes, 0);
  assert.ok(ten.options.length > 0);
  assert.ok(thirty.options.length > 0);
  assert.ok(ten.options.every((option) => option.extraMinutes <= 10));
  assert.ok(thirty.options.every((option) => option.extraMinutes <= 30));
  const tenIds = new Set(ten.options.map((option) => option.routeId));
  assert.ok(thirty.options.some((option) => !tenIds.has(option.routeId ?? "")));
  assert.notEqual(ten.options[0]?.routeId, thirty.options[0]?.routeId);
});

test("the reason names the spare minutes and the mood", () => {
  const line = riderReason({ spareMinutes: 10, mood: "tired", routeName: "The River Road" });
  assert.match(line, /10 minutes/);
  assert.match(line, /tired/i);
  const kept = ensureReason("The river is the one I would not skip.", 30, "celebrating", "Main Street Lights");
  assert.match(kept, /30 minutes/);
  assert.match(kept, /celebrat/i);
  const already = ensureReason("You have 10 minutes and you are tired, so I picked the river.", 10, "tired", "The River Road");
  assert.equal(already, "You have 10 minutes and you are tired, so I picked the river.");
  const instructions = intakeRequestInstructions("https://example.test", "r_1", 10);
  assert.match(instructions, /10 minutes/);
  assert.match(instructions, /how they feel/i);
});
