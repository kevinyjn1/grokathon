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

export function pickRouteIdForPrefs(input: {
  mood?: string | null;
  persona?: RiderPersona | null;
  urgent?: boolean;
  direct?: boolean;
}) {
  if (input.urgent || input.direct) return "fuller-direct";
  const mood = normalizeMood(input.mood);
  if (input.persona === "prospective_student" || input.persona === "family") {
    return getRoute("campus-tour")?.routeId ?? CAMPUS_STAND_IN;
  }
  if (mood === "celebrating") return "main-street-lights";
  if (mood === "anxious" || mood === "quiet") return "arb-and-river";
  if (mood === "sad" || mood === "tired") return "huron-river-drive";
  return "arb-and-river";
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
  else if (mood === "anxious") bits.push("Anxious — keep it quiet.");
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

export function quoteReason(input: {
  said?: string | null;
  mood?: string | null;
  persona?: RiderPersona | null;
  routeName?: string | null;
}) {
  const said = input.said?.trim();
  if (said) {
    const clipped = said.length > 72 ? `${said.slice(0, 70)}…` : said;
    return `Grok: You said “${clipped}” — ${input.routeName ?? "this road"} fits.`;
  }
  const mood = normalizeMood(input.mood);
  const who = personaLabel(input.persona);
  if (mood === "celebrating") return `Grok: Celebrating — ${input.routeName ?? "Main Street lights"}.`;
  if (mood === "sad" || mood === "tired") return `Grok: You wanted something greener — ${input.routeName ?? "the river"}.`;
  if (mood === "anxious") return `Grok: Keeping it quiet — ${input.routeName ?? "Arb & River"}.`;
  if (who === "prospective student" || who === "family") {
    return `Grok: Campus tour energy — ${input.routeName ?? "the campus loop"}.`;
  }
  return `Grok: ${input.routeName ?? "Scenic road"} for how you're feeling.`;
}
