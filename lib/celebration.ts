import { normalizeMood } from "@/lib/persona-route";

/** Celebrating riders get an original loop. Not a commercial recording. */
export function wantsCelebration(mood: string | null | undefined) {
  return normalizeMood(mood) === "celebrating";
}
