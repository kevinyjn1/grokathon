import { feelingPhrase, roadPhrase } from "@/lib/persona-route";

export const SPARE_LEVELS = [0, 10, 15, 20, 30] as const;

export type SpareLevel = (typeof SPARE_LEVELS)[number];

export type Feeling = "sad" | "tired" | "anxious" | "celebrating";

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
  const named = road.charAt(0).toUpperCase() + road.slice(1);
  const feeling = input.mood ? feelingPhrase(input.mood) : null;
  const direct = /straight|direct/i.test(input.routeName);
  const who = feeling ? ` You're ${feeling}.` : "";
  if (input.spareMinutes === 0) {
    return `Straight there, no extra stops.${who}`;
  }
  if (input.spareMinutes == null) {
    return feeling ? `${named}.${who}` : named;
  }
  if (direct) {
    return `You have ${input.spareMinutes} minutes to spare.${who} This stop only has the direct road, so that's the one.`;
  }
  return `${named}. You have ${input.spareMinutes} minutes to spare.${who}`;
}

/**
 * The sentence on the card is built from the spare-time and feeling buttons.
 * Grok's wording is not shown, so it cannot say "0 spare minutes" or "skipped how you feel"
 * when those buttons were something else.
 */
export function ensureReason(_reason: string, spare: number | null, mood: string | null, routeName: string) {
  if (spare == null) return _reason.trim().slice(0, 280);
  return riderReason({ spareMinutes: spare, mood, routeName }).slice(0, 280);
}
