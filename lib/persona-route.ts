import { getRoute, getSoundtrack } from "@/lib/catalog";
import type { RiderPersona, Talk } from "@/lib/types";

/** Until Stage 4 ships campus-tour, use the closest campus loop. */
const CAMPUS_STAND_IN = "washtenaw-hill-burns-park";

export function normalizeMood(mood: string | null | undefined) {
  const text = (mood ?? "").toLowerCase();
  if (!text) return null;
  if (/sad|low|heavy|down|blue|post-exam/.test(text)) return "sad";
  if (/tired|exhausted|drained|sleepy/.test(text)) return "tired";
  if (/anxious|overwhelm|nervous|stress|worried/.test(text)) return "anxious";
  if (/happy|celebrat|bright|good mood|excited|cheer/.test(text)) return "celebrating";
  if (/quiet|silence|peace/.test(text)) return "quiet";
  return text;
}

/**
 * Roads in the order Grok should try. Mood picks the first choice.
 * Rider type changes the order, so the same mood can land on a different road.
 */
export function routePreference(input: { mood?: string | null; persona?: RiderPersona | null }) {
  const mood = normalizeMood(input.mood);
  const persona = input.persona ?? null;
  if (mood === "celebrating") {
    if (persona === "prospective_student" || persona === "family") {
      return ["geddes-dixboro", "main-street-lights", "washtenaw-hill-burns-park", "arb-and-river"];
    }
    if (persona === "visitor") return ["main-street-lights", "huron-river-drive", "geddes-dixboro"];
    if (persona === "local") return ["main-street-lights", "geddes-dixboro", "arb-and-river"];
    return ["main-street-lights", "arb-and-river", "huron-river-drive"];
  }
  if (mood === "tired") {
    if (persona === "family") return ["geddes-dixboro", "washtenaw-hill-burns-park", "arb-and-river"];
    if (persona === "prospective_student") return ["washtenaw-hill-burns-park", "arb-and-river", "huron-river-drive"];
    if (persona === "visitor") return ["huron-river-drive", "arb-and-river", "geddes-dixboro"];
    if (persona === "local") return ["arb-and-river", "main-street-lights", "huron-river-drive"];
    return ["arb-and-river", "huron-river-drive", "main-street-lights"];
  }
  if (mood === "anxious" || mood === "quiet") {
    if (persona === "family" || persona === "visitor") return ["huron-river-drive", "arb-and-river", "geddes-dixboro"];
    if (persona === "prospective_student") return ["arb-and-river", "washtenaw-hill-burns-park", "huron-river-drive"];
    return ["arb-and-river", "huron-river-drive", "geddes-dixboro"];
  }
  if (mood === "sad") {
    if (persona === "family") return ["geddes-dixboro", "huron-river-drive", "arb-and-river"];
    if (persona === "prospective_student") return ["huron-river-drive", "washtenaw-hill-burns-park", "arb-and-river"];
    if (persona === "visitor") return ["huron-river-drive", "geddes-dixboro", "arb-and-river"];
    if (persona === "local") return ["huron-river-drive", "main-street-lights", "arb-and-river"];
    return ["huron-river-drive", "arb-and-river", "geddes-dixboro"];
  }
  if (persona === "prospective_student" || persona === "family") {
    return [getRoute("campus-tour")?.routeId ?? CAMPUS_STAND_IN, "arb-and-river", "geddes-dixboro"];
  }
  if (persona === "visitor") return ["huron-river-drive", "geddes-dixboro", "arb-and-river"];
  if (persona === "local") return ["geddes-dixboro", "main-street-lights", "arb-and-river"];
  return ["arb-and-river", "huron-river-drive", "main-street-lights"];
}

export function pickRouteIdForPrefs(input: {
  mood?: string | null;
  persona?: RiderPersona | null;
  urgent?: boolean;
  direct?: boolean;
}) {
  if (input.urgent || input.direct) return "fuller-direct";
  return routePreference(input)[0] ?? "arb-and-river";
}

export function pickSoundtrackForPrefs(input: {
  mood?: string | null;
  persona?: RiderPersona | null;
  direct?: boolean;
  urgent?: boolean;
}) {
  if (input.urgent || input.direct) return { soundtrackId: null as string | null, soundtrackName: null as string | null };
  const mood = normalizeMood(input.mood);
  if (mood === "anxious" || mood === "quiet") {
    const track = getSoundtrack("still-water");
    return { soundtrackId: track?.soundtrackId ?? "still-water", soundtrackName: track?.name ?? "Still Water" };
  }
  if (mood === "celebrating") {
    const track = getSoundtrack("window-down");
    return { soundtrackId: track?.soundtrackId ?? "window-down", soundtrackName: track?.name ?? "Window Down" };
  }
  const track = getSoundtrack("soft-landing");
  return { soundtrackId: track?.soundtrackId ?? "soft-landing", soundtrackName: track?.name ?? "Soft Landing" };
}

export function talkForPrefs(input: { mood?: string | null; urgent?: boolean }): Talk {
  if (input.urgent) return "silence";
  const mood = normalizeMood(input.mood);
  if (mood === "anxious" || mood === "sad" || mood === "tired" || mood === "quiet") return "silence";
  if (mood === "celebrating") return "chat";
  return "if_they_start";
}

export function personaLabel(persona: RiderPersona | null | undefined) {
  if (persona === "prospective_student") return "prospective student";
  if (persona === "current_student") return "current student";
  if (persona === "visitor") return "visitor";
  if (persona === "local") return "local";
  if (persona === "family") return "family";
  return null;
}

export function writePersonaBrief(input: {
  mood?: string | null;
  persona?: RiderPersona | null;
  major?: string | null;
  occasion?: string | null;
  routeName?: string | null;
  urgent?: boolean;
}) {
  if (input.urgent) {
    return "Does not feel safe. Direct route only. No soundtrack. No extra time. Don't make them talk.";
  }
  const bits: string[] = [];
  const mood = normalizeMood(input.mood);
  if (mood === "sad") bits.push("Feeling low.");
  else if (mood === "tired") bits.push("Tired.");
  else if (mood === "anxious") bits.push("Anxious. Keep it quiet.");
  else if (mood === "celebrating") bits.push("Celebrating.");
  else if (input.mood) bits.push(`${sentence(input.mood)}`);
  else bits.push("Easy ride.");

  const who = personaLabel(input.persona);
  if (who) bits.push(`${sentence(who)}`);
  if (input.major?.trim()) bits.push(`Major: ${input.major.trim()}.`);
  if (input.occasion?.trim()) bits.push(`Occasion: ${input.occasion.trim()}.`);
  if (input.routeName) bits.push(`${input.routeName}.`);
  return bits.join(" ");
}

function sentence(text: string) {
  const lead = text.trim();
  if (!lead) return "";
  const capped = lead.charAt(0).toUpperCase() + lead.slice(1);
  return /[.!?]$/.test(capped) ? capped : `${capped}.`;
}

/** What the rider will see. Does not start with the road name. */
export function riderScene(routeName: string | null | undefined) {
  const text = (routeName ?? "").toLowerCase();
  if (/straight|direct/.test(text)) return "The direct road gets you there without a detour.";
  if (/river/.test(text)) return "The water stays beside you, and the road stays quiet.";
  if (/arb/.test(text)) return "Trees close in, then the river opens up.";
  if (/main/.test(text)) return "The lights along the street do the talking.";
  if (/hill|burns|washtenaw/.test(text)) return "Porches and old houses slide past the window.";
  if (/dixboro|geddes/.test(text)) return "The blocks give way to open country.";
  return "The drive gives you a little room to look around.";
}

export function roadPhrase(name: string | null | undefined) {
  const text = (name ?? "").trim();
  if (/main street/i.test(text)) return "the Main Street lights";
  if (/river road/i.test(text)) return "the River Road";
  if (/arb/i.test(text)) return "Arb & River";
  if (/hill/i.test(text)) return "Hill Street Historic";
  if (/dixboro|geddes/i.test(text)) return "the Geddes & Dixboro loop";
  return text || "a scenic road";
}

export function feelingPhrase(mood?: string | null, said?: string | null) {
  const normalized = normalizeMood(mood) || normalizeMood(said);
  if (normalized === "celebrating") return "celebrating";
  if (normalized === "tired") return "tired";
  if (normalized === "anxious") return "overwhelmed";
  if (normalized === "sad") return "feeling low";
  const custom = said?.trim().replace(/\s+/g, " ") ?? "";
  if (custom) return custom.length > 72 ? `${custom.slice(0, 70)}...` : custom;
  return "ready for a ride";
}

/** One rider-facing reason. Mood and rider type are both in the sentence. */
export function quoteReason(input: {
  said?: string | null;
  mood?: string | null;
  persona?: RiderPersona | null;
  routeName?: string | null;
  idealName?: string | null;
  reaches?: boolean;
  destinationName?: string | null;
}) {
  const feeling = feelingPhrase(input.mood, input.said);
  const who = personaLabel(input.persona);
  const road = roadPhrase(input.routeName);
  const whoBit = who === "family" ? ", and family is riding" : who ? `, and a ${who} is riding` : "";
  const ideal = input.idealName ? roadPhrase(input.idealName) : "";
  const place = input.destinationName?.trim();
  const scene = riderScene(input.routeName);
  if (input.reaches === false) {
    const wanted = ideal || road;
    const stop = place || "that stop";
    if (ideal && ideal !== road) {
      return `I cannot take ${wanted} all the way to ${stop}. You said you are ${feeling}${whoBit}. ${scene}`;
    }
    return `I cannot keep you on ${road} all the way to ${stop}. You said you are ${feeling}${whoBit}. ${scene}`;
  }
  const named = /river/i.test(input.routeName ?? "")
    ? scene.replace("the road stays quiet", "the River Road stays quiet")
    : scene;
  return `You said you are ${feeling}${whoBit}. ${named}`;
}
