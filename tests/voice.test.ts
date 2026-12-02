import assert from "node:assert/strict";
import test from "node:test";
import { isMicDenied, showMicButton } from "../lib/voice";

test("the mic hides when speech is missing or the microphone is denied", () => {
  assert.equal(showMicButton(true, false), true);
  assert.equal(showMicButton(false, false), false);
  assert.equal(showMicButton(true, true), false);
  assert.equal(isMicDenied("not-allowed"), true);
  assert.equal(isMicDenied("service-not-allowed"), true);
  assert.equal(isMicDenied("no-speech"), false);
});
