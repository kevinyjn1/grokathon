import { feelingPhrase, roadPhrase } from "@/lib/persona-route";

export const SPARE_LEVELS = [0, 10, 15, 20, 30] as const;

export type SpareLevel = (typeof SPARE_LEVELS)[number];

export type Feeling = "sad" | "tired" | "anxious" | "celebrating";

const SPARE_WORDS: Record<SpareLevel, string> = {
  0: "none",
  10: "ten",
  15: "fifteen",
  20: "twenty",
  30: "thirty",
};

export function isSpareLevel(value: number): value is SpareLevel {
  return (SPARE_LEVELS as readonly number[]).includes(value);
}

/** Minutes the rider can spare, from a chip label or a typed sentence. */
export function parseSpareMinutes(text: string): SpareLevel | null {
  const value = text.toLowerCase();
  if (/\b30\b|\bthirty\b/.test(value)) return 30;
  if (/\b20\b|\btwenty\b/.test(value)) return 20;
  if (/\b15\b|\bfifteen\b/.test(value)) return 15;
  if (/\b10\b|\bten\b/.test(value)) return 10;
  if (/\bnone\b|\bno extra\b|\bno time\b|\bstraight there\b|\bdirect\b/.test(value)) return 0;
  return null;
}

/** One of the four feelings, from a chip or a typed sentence. */
export function parseFeeling(text: string): Feeling | null {
  const value = text.toLowerCase();
  if (/anxious|overwhelm|panic|on edge/.test(value)) return "anxious";
  if (/tired|exhausted|drained|wiped/.test(value)) return "tired";
  if (/celebrat|happy|excited|glad|bright/.test(value)) return "celebrating";
  if (/\bsad\b|\blow\b|\bdown\b|\bblue\b/.test(value)) return "sad";
  return null;
}

export function riderReason(input: { spareMinutes: number | null; mood: string | null; routeName: string }) {
  const road = roadPhrase(input.routeName);
  const time =
    input.spareMinutes == null
      ? "some time"
      : input.spareMinutes === 0
        ? "no extra time"
        : `${input.spareMinutes} minutes`;
  const feeling = input.mood ? `you are ${feelingPhrase(input.mood)}` : "you skipped how you feel";
  return `You have ${time} and ${feeling}, so I picked ${road}.`;
}

function mentionsSpare(reason: string, spare: number) {
  if (spare === 0) return /\b0\b|no extra|no spare|none|straight|direct|no time/i.test(reason);
  const word = SPARE_WORDS[spare as SpareLevel];
  if (!word) return new RegExp(`\\b${spare}\\b`, "i").test(reason);
  return new RegExp(`\\b${spare}\\b|\\b${word}\\b`, "i").test(reason);
}

function mentionsMood(reason: string, mood: string | null) {
  if (!mood) return /skip|did not say|didn't say|not say|how you feel/i.test(reason);
  if (mood === "tired") return /tired/i.test(reason);
  if (mood === "anxious") return /anxious|overwhelm/i.test(reason);
  if (mood === "celebrating") return /celebrat|glad|happy/i.test(reason);
  if (mood === "sad") return /\blow\b|\bsad\b|\bdown\b/i.test(reason);
  return reason.toLowerCase().includes(mood.toLowerCase());
}

/** Keep Grok's sentence. Add the spare time and the mood only when the sentence left them out. */
export function ensureReason(reason: string, spare: number | null, mood: string | null, routeName: string) {
  const text = reason.trim();
  if (spare == null) return text.slice(0, 280);
  if (text && mentionsSpare(text, spare) && mentionsMood(text, mood)) return text.slice(0, 280);
  const clause = riderReason({ spareMinutes: spare, mood, routeName });
  if (!text) return clause.slice(0, 280);
  return `${text} ${clause}`.replace(/\s+/g, " ").trim().slice(0, 280);
}
