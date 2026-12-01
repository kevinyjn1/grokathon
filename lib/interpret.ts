import { destinationLabel, knownDestination } from "@/lib/catalog";
import { HttpError } from "@/lib/errors";
import type { Filing, RideMessage, RideType, Talk } from "@/lib/types";

const DESTINATIONS: { name: string; test: RegExp }[] = [
  { name: "Bursley", test: /bursley|baits/i },
  { name: "Michigan Union", test: /michigan union|\bunion\b/i },
  { name: "Duderstadt", test: /north campus|duderstadt|\bdude\b|pierpont/i },
];

export function riderTranscript(messages: RideMessage[]) {
  return messages
    .filter((message) => message.from === "rider")
    .map((message) => message.text)
    .join("\n");
}

export function isUrgentText(text: string) {
  return /don'?t feel safe|do not feel safe|not safe|unsafe|scared|someone(?: is)? following|i(?:'m| am) (?:being )?followed/i.test(
    text,
  );
}

export function parseDestination(text: string) {
  let found: { name: string; index: number } | null = null;
  for (const destination of DESTINATIONS) {
    const match = destination.test.exec(text);
    if (!match || match.index == null) continue;
    if (!found || match.index >= found.index) found = { name: destination.name, index: match.index };
  }
  return found?.name ?? null;
}

export function parseExtra(text: string): 0 | 8 | 15 | null {
  if (/\b15\b|fifteen/i.test(text)) return 15;
  if (/\b8\b|eight/i.test(text)) return 8;
  if (/\b0\b|zero|no extra|direct|fastest|as fast|right away|\basap\b/i.test(text)) return 0;
  return null;
}

export function parseTalk(text: string): Talk | null {
  if (/if (?:i|they|you) start|only if/i.test(text)) return "if_they_start";
  if (/silence|quiet|don'?t talk|do not talk|no talk/i.test(text)) return "silence";
  if (/\bchat\b|\btalk\b|company|conversation/i.test(text)) return "chat";
  return null;
}

export function parseMood(text: string) {
  if (isUrgentText(text)) return "unsafe";
  if (/anxious|stressed|overwhelm|panic|on edge/i.test(text)) return "anxious";
  if (/tired|exhausted|drained|wiped/i.test(text)) return "tired";
  if (/sad|down|low|rough|blue|empty|cry|crying|exam|final|midterm/i.test(text)) return "post-exam low";
  if (/happy|excited|great|celebrat|pumped/i.test(text)) return "bright";
  return null;
}

export function parsePickup(text: string) {
  if (/from (?:the )?ross|at (?:the )?ross|i(?:'m| am) at (?:the )?ross/i.test(text)) return "Ross School of Business";
  if (/from (?:the )?diag|at (?:the )?diag|i(?:'m| am) at (?:the )?diag/i.test(text)) return "The Diag";
  if (/from (?:the )?(?:michigan )?union|at (?:the )?(?:michigan )?union/i.test(text)) return "Michigan Union";
  if (/from bursley|at bursley/i.test(text)) return "Bursley Hall";
  return null;
}

export function missingFields(text: string) {
  if (isUrgentText(text)) return [];
  const missing: string[] = [];
  if (!parseDestination(text)) missing.push("destination");
  if (parseExtra(text) == null) missing.push("extraMinutes");
  if (!parseTalk(text)) missing.push("talk");
  return missing;
}

export function nextQuestion(text: string) {
  if (isUrgentText(text)) return null;
  const destination = parseDestination(text);
  if (!destination) return "Where are you headed?";
  if (parseExtra(text) == null) {
    const place = destinationLabel(destination);
    const lead = place.charAt(0).toUpperCase() + place.slice(1);
    return `${lead}. How many extra minutes do you want — 0, 8, or 15?`;
  }
  if (!parseTalk(text)) return "On the way: silence, talk only if you start, or a chat?";
  return null;
}

export function chooseFare(extra: number, urgent: boolean) {
  if (urgent || extra === 0) return "$11";
  if (extra <= 10) return "$14";
  return "$18";
}

/** Base fare is $11. Scenic time is its own premium. The driver keeps 80%. */
export function fareParts(extra: number, urgent = false) {
  const total = Number(chooseFare(extra, urgent).slice(1));
  const base = 11;
  const premium = Math.max(0, total - base);
  const driver = Math.round(total * 0.8);
  return { base, premium, total, driver, label: `$${total}` };
}

function chooseRideType(urgent: boolean, extra: 0 | 8 | 15, mood: string | null): RideType {
  if (urgent || extra === 0) return "direct";
  if (mood === "post-exam low" || mood === "tired" || mood === "anxious") return "reset";
  return "scenic";
}

function clean(value: unknown, max: number) {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, max);
}

function readExtra(value: unknown, text: string, urgent: boolean): 0 | 8 | 15 {
  if (urgent) return 0;
  if (value === 0 || value === 8 || value === 15) return value;
  if (value === "0" || value === "8" || value === "15") return Number(value) as 0 | 8 | 15;
  const parsed = parseExtra(text);
  if (parsed == null) throw new HttpError(400, "extraMinutes must be 0, 8, or 15");
  return parsed;
}

function readTalk(value: unknown, text: string, urgent: boolean): Talk {
  if (value === "silence" || value === "if_they_start" || value === "chat") return value;
  const parsed = parseTalk(text);
  if (parsed) return parsed;
  if (urgent) return "silence";
  throw new HttpError(400, "talk must be silence, if_they_start, or chat");
}

export function filingFrom(messages: RideMessage[], input: Record<string, unknown>): Filing {
  const text = riderTranscript(messages);
  const urgent = typeof input.urgent === "boolean" ? input.urgent : isUrgentText(text);
  const namedDestination = clean(input.destination, 80);
  const destination = namedDestination || parseDestination(text) || (urgent ? "Michigan Union" : "");
  if (!destination || !knownDestination(destination)) throw new HttpError(400, "Unknown destination");

  let extraMinutes = readExtra(input.extraMinutes, text, urgent);
  const talk = readTalk(input.talk, text, urgent);
  const mood = clean(input.mood, 40) || parseMood(text) || (urgent ? "unsafe" : null);
  let pickup = clean(input.pickup, 80) || parsePickup(text) || (mood === "post-exam low" ? "Ross School of Business" : "Central Campus");
  if (pickup === destination) pickup = "Central Campus";

  let rideType = chooseRideType(urgent, extraMinutes, mood);
  if (input.rideType === "direct" || input.rideType === "scenic" || input.rideType === "reset") {
    rideType = input.rideType;
  }
  if (urgent || extraMinutes === 0) {
    extraMinutes = 0;
    rideType = "direct";
  }
  if (rideType === "reset" && extraMinutes === 0) rideType = "direct";

  const fare = chooseFare(extraMinutes, urgent);

  return { pickup, destination, mood: mood || null, talk, extraMinutes, rideType, urgent, fare };
}

export function confirmation(input: {
  urgent: boolean;
  driverName: string;
  routeName: string;
  soundtrackName: string | null;
  pickup: string;
  pickupTime: string;
  fare: string;
}) {
  if (input.urgent) {
    return `${input.driverName} is on the way, direct, no soundtrack. Pickup at ${input.pickup}, ${input.pickupTime}. ${input.fare}.`;
  }
  const sound = input.soundtrackName ? `${input.soundtrackName} is on.` : "No soundtrack.";
  const routeName = input.routeName.replace(/^the\s+/i, "");
  return `${input.driverName} has the ${routeName} route. ${sound} Pickup at ${input.pickup}, ${input.pickupTime}.`;
}
