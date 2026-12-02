import { iterationKind } from "@/lib/concierge";
import { getRoute } from "@/lib/catalog";
import { isUrgentText, parseMood } from "@/lib/interpret";
import { songRequest, stopRequest } from "@/lib/song";
import type { RidePlan, RideStatus, ScenicPlan } from "@/lib/types";

export type CompanionMood = "nature" | "lights" | "quiet";

type CompanionRide = {
  status: RideStatus;
  pickup: string | null;
  destination: string | null;
  fare: string | null;
  plan: RidePlan | null;
  scenic: Pick<ScenicPlan, "title" | "routeId" | "destinationName" | "pickupName" | "deltaMinutes"> | null;
};

export type CompanionTurn = {
  reply: string | null;
  mood: CompanionMood | null;
  song: { query: string } | null;
};

function roadName(ride: CompanionRide) {
  return getRoute(ride.scenic?.routeId || ride.plan?.routeId)?.name ?? ride.scenic?.title ?? "the scenic road";
}

function placeName(value: string | null | undefined, fallback: string) {
  const cleaned = (value ?? "").replace(/\s*\(.*?\)\s*/g, "").trim();
  return cleaned || fallback;
}

function heard(text: string) {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= 72) return clean;
  return `${clean.slice(0, 69)}…`;
}

function isCrisis(text: string) {
  return /\b(suicid|kill myself|end my life|self[- ]harm|hurt myself|want to die)\b/i.test(text);
}

/** A short reply for a rider who already has a ride. Does not file a new one. */
export function companionTurn(ride: CompanionRide, raw: string): CompanionTurn {
  const text = raw.trim();
  const road = roadName(ride);
  const dest = placeName(ride.scenic?.destinationName ?? ride.destination, "campus");
  const driver = ride.plan?.driverName;
  const withDriver = driver ? ` ${driver} has the ride.` : " Still waiting for a free driver.";

  if (isCrisis(text)) {
    return {
      reply: "I'm glad you told me. If you're in crisis, call or text 988. I'll keep this ride direct.",
      mood: null,
      song: null,
    };
  }
  if (isUrgentText(text)) {
    return { reply: "I'll keep this one direct. No extra stops.", mood: null, song: null };
  }
  if (stopRequest(text)) {
    return { reply: "Music's off.", mood: null, song: null };
  }
  const song = songRequest(text);
  if (song) return { reply: null, mood: null, song };

  const kind = iterationKind(text);
  if (kind === "nature" || kind === "lights" || kind === "quiet") {
    return { reply: null, mood: kind, song: null };
  }
  if (kind === "direct" || kind === "short") {
    return {
      reply: "Straight there means no extra stops. I'll leave the scenic road until your driver shortens it.",
      mood: null,
      song: null,
    };
  }
  if (kind === "longer") {
    return { reply: `We can stay out a little longer on ${road}.`, mood: null, song: null };
  }
  if (kind === "skip") {
    return { reply: "Skipping downtown. The river road stays off the main lights.", mood: null, song: null };
  }

  const focused = text.length < 80 && !/\band\b|,/i.test(text);
  if (focused && /who(?:'s| is)? (?:my )?(?:driver|picking me up)|what car|which driver/i.test(text)) {
    return {
      reply: driver ? `${driver} is your driver, on ${road} toward ${dest}.` : "No driver is free yet. The next free one takes this ride.",
      mood: null,
      song: null,
    };
  }
  if (focused && /how much|fare|price|\bcost\b/i.test(text)) {
    return {
      reply: ride.fare ? `This ride is ${ride.fare}. Your driver keeps 80%.` : "The fare shows once the road is set.",
      mood: null,
      song: null,
    };
  }
  if (focused && /how long|eta|how soon|when (?:do|will) (?:we|i)|are we close/i.test(text)) {
    const extra = ride.scenic?.deltaMinutes;
    const scenic = extra != null && extra > 0 ? ` The scenic part adds about ${extra} min.` : "";
    return { reply: `You're headed to ${dest} on ${road}.${scenic}${withDriver}`.replace(/\s+/g, " ").trim(), mood: null, song: null };
  }
  if (focused && /what(?:'s| is) playing|soundtrack|\bmusic\b|\bsong\b/i.test(text)) {
    const track = ride.plan?.soundtrackName;
    return { reply: track ? `Now playing ${track}.` : "No soundtrack on this ride yet.", mood: null, song: null };
  }
  if (focused && /where are we|which road|what road|where (?:are|am) i going/i.test(text)) {
    return { reply: `${road}, toward ${dest}.${withDriver}`.replace(/\s+/g, " ").trim(), mood: null, song: null };
  }

  const mood = parseMood(text);
  if (mood === "anxious") {
    return { reply: `That sounds like a lot. Say "quiet ride" and I'll move you off the busier streets. We're on ${road}.`, mood: null, song: null };
  }
  if (mood === "tired" || mood === "post-exam low") {
    return { reply: `You sound worn out. The river road is the soft one — say "more nature" if you want it. We're on ${road} toward ${dest}.`, mood: null, song: null };
  }
  if (mood === "bright") {
    return { reply: `I like this energy. Say "more lights" for Main Street, or we stay on ${road} toward ${dest}.`, mood: null, song: null };
  }

  return {
    reply: `Heard you: “${heard(text)}.” We're on ${road} toward ${dest}.${withDriver}`.replace(/\s+/g, " ").trim(),
    mood: null,
    song: null,
  };
}
