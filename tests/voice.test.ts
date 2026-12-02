import assert from "node:assert/strict";
import test from "node:test";
import { isMicDenied, micHint } from "../lib/voice";

test("the mic stays available and a block is explained", () => {
  assert.equal(micHint({ supported: true, denied: false, insecure: false }), "");
  assert.match(micHint({ supported: false, denied: false, insecure: false }), /browser/i);
  assert.match(micHint({ supported: true, denied: true, insecure: false }), /blocked/i);
  assert.match(micHint({ supported: true, denied: false, insecure: true }), /https/i);
  assert.match(micHint({ supported: false, denied: false, insecure: false, ios: true }), /Siri and Dictation/);
  assert.match(micHint({ supported: true, denied: true, insecure: false, ios: true }), /Siri and Dictation/);
  assert.equal(isMicDenied("not-allowed"), true);
  assert.equal(isMicDenied("service-not-allowed"), true);
  assert.equal(isMicDenied("no-speech"), false);
});
