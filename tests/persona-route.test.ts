import assert from "node:assert/strict";
import test from "node:test";
import {
  pickRouteIdForPrefs,
  pickSoundtrackForPrefs,
  quoteReason,
  writePersonaBrief,
} from "@/lib/persona-route";

test("sad and celebrating pick different roads and soundtracks", () => {
  assert.equal(pickRouteIdForPrefs({ mood: "sad" }), "huron-river-drive");
  assert.equal(pickRouteIdForPrefs({ mood: "celebrating" }), "main-street-lights");
  assert.equal(pickRouteIdForPrefs({ mood: "anxious" }), "arb-and-river");
  assert.equal(pickRouteIdForPrefs({ persona: "prospective_student" }), "washtenaw-hill-burns-park");
  assert.equal(
    pickRouteIdForPrefs({ mood: "celebrating", persona: "current_student" }),
    "main-street-lights",
  );
  assert.equal(
    pickRouteIdForPrefs({ mood: "celebrating", persona: "prospective_student" }),
    "geddes-dixboro",
  );
  assert.equal(pickRouteIdForPrefs({ mood: "tired", persona: "current_student" }), "arb-and-river");
  assert.equal(pickRouteIdForPrefs({ mood: "tired", persona: "family" }), "geddes-dixboro");
  assert.doesNotMatch(
    quoteReason({ mood: "celebrating", persona: "current_student", routeName: "Main Street Lights" }),
    /—|–/,
  );

  assert.equal(pickSoundtrackForPrefs({ mood: "anxious" }).soundtrackId, "still-water");
  assert.equal(pickSoundtrackForPrefs({ mood: "celebrating" }).soundtrackId, "window-down");
  assert.equal(pickSoundtrackForPrefs({ mood: "tired" }).soundtrackId, "soft-landing");
});

test("driver brief includes mood, persona and major", () => {
  const brief = writePersonaBrief({
    mood: "tired",
    persona: "prospective_student",
    major: "Engineering",
    routeName: "Washtenaw · Hill · Burns Park",
  });
  assert.match(brief, /Tired/i);
  assert.match(brief, /prospective student/i);
  assert.match(brief, /Engineering/);
  assert.match(brief, /Washtenaw/);
});

test("reason quotes what the rider said", () => {
  const line = quoteReason({
    said: "I'm feeling low",
    mood: "sad",
    routeName: "The River Road",
  });
  assert.match(line, /feeling low/i);
  assert.match(line, /River Road/);
});
