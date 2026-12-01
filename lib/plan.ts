import { landmarkById, landmarks, type Landmark } from "@/lib/landmarks";
import { getRoute } from "@/lib/routes";

export const MOODS = [
  { id: "sad", label: "A little sad" },
  { id: "anxious", label: "Anxious" },
  { id: "celebrating", label: "Celebrating" },
  { id: "date_night", label: "Date night" },
  { id: "curious", label: "Curious" },
] as const;

export const PERSONAS = [
  { id: "prospective", label: "Prospective UMich student" },
  { id: "current", label: "Current student" },
  { id: "local", label: "I live here" },
  { id: "tourist", label: "Visiting" },
] as const;

export type Mood = (typeof MOODS)[number]["id"];
export type Persona = (typeof PERSONAS)[number]["id"];

export type Track = { title: string; artist: string; href: string };
export type Playlist = { name: string; note: string; tracks: Track[] };
export type NarrationLine = {
  waypointId: string;
  title: string;
  lat: number;
  lng: number;
  text: string;
  tip: string;
};
export type RiderBrief = {
  mood: string;
  persona: string;
  headline: string;
  interests: string[];
  talkingPoints: string[];
};
export type TourPlan = {
  routeId: string;
  mood: Mood;
  persona: Persona;
  playlist: Playlist;
  narration: NarrationLine[];
  riderBrief: RiderBrief;
  followUps: string[];
};

const PLAYLISTS: Record<string, Playlist> = {
  lowWater: list("Low Water", "Slow, for a river that doesn't need a chorus.", [
    ["Holocene", "Bon Iver"],
    ["Re: Stacks", "Bon Iver"],
    ["To Build a Home", "The Cinematic Orchestra"],
    ["Skinny Love", "Bon Iver"],
  ]),
  quietMiles: list("Quiet Miles", "Piano and a little air. Nothing with a drop.", [
    ["Nuvole Bianche", "Ludovico Einaudi"],
    ["On the Nature of Daylight", "Max Richter"],
    ["Saturn", "Sleeping at Last"],
    ["Experience", "Ludovico Einaudi"],
  ]),
  mainGlow: list("Main Street Glow", "Warm, a little golden, windows cracked.", [
    ["Mystery of Love", "Sufjan Stevens"],
    ["Ophelia", "The Lumineers"],
    ["River", "Leon Bridges"],
    ["Holocene", "Bon Iver"],
  ]),
  afterMarquee: list("After the Marquee", "Date-night volume. Talk over it or don't.", [
    ["Mystery of Love", "Sufjan Stevens"],
    ["First Day of My Life", "Bright Eyes"],
    ["Cherry Wine", "Hozier"],
    ["Pink + White", "Frank Ocean"],
  ]),
  campusWalk: list("Campus Walk", "The walk from State Street to a bad decision.", [
    ["The Adults Are Talking", "The Strokes"],
    ["Float On", "Modest Mouse"],
    ["Sweet Disposition", "The Temper Trap"],
    ["Kids", "MGMT"],
  ]),
};

function list(name: string, note: string, tracks: [string, string][]): Playlist {
  return {
    name,
    note,
    tracks: tracks.map(([title, artist]) => ({
      title,
      artist,
      href: `https://open.spotify.com/search/${encodeURIComponent(`${title} ${artist}`)}`,
    })),
  };
}

export function routeForMood(mood: Mood, persona: Persona): string {
  if (mood === "sad") return "huron-river";
  if (mood === "anxious") return "geddes-countryside";
  if (mood === "celebrating" || mood === "date_night") return "south-main-lights";
  if (persona === "local") return "gallup-argo";
  return "campus-tour";
}

export function moodFromVibe(vibe: string | null | undefined): Mood {
  if (vibe === "First date") return "date_night";
  if (vibe === "Quiet") return "anxious";
  if (vibe === "Celebration" || vibe === "Holiday lights") return "celebrating";
  return "curious";
}

export function buildPlan(input: {
  customerName?: string;
  mood?: string | null;
  persona?: string | null;
  personaDetail?: string | null;
  interests?: string | null;
  routeId?: string | null;
  lockRoute?: boolean;
}): TourPlan {
  const mood = (MOODS.some((item) => item.id === input.mood) ? input.mood : moodFromVibe(null)) as Mood;
  const persona = (PERSONAS.some((item) => item.id === input.persona) ? input.persona : "tourist") as Persona;
  const detail = (input.personaDetail ?? "").trim();
  const interests = (input.interests ?? "").trim();
  const routeId = input.lockRoute && input.routeId && getRoute(input.routeId)
    ? input.routeId
    : input.routeId && input.lockRoute
      ? input.routeId
      : routeForMood(mood, persona);
  const safeRoute = getRoute(routeId) ? routeId : "south-main-lights";
  const playlist = playlistFor(mood, safeRoute);
  const narration = narrationFor(safeRoute, persona, detail, mood);
  return {
    routeId: safeRoute,
    mood,
    persona,
    playlist,
    narration,
    riderBrief: brief({ name: input.customerName, mood, persona, detail, interests, routeId: safeRoute }),
    followUps: followUps(safeRoute, persona, detail),
  };
}

function playlistFor(mood: Mood, routeId: string): Playlist {
  if (mood === "sad") return PLAYLISTS.lowWater;
  if (mood === "anxious") return PLAYLISTS.quietMiles;
  if (mood === "date_night") return PLAYLISTS.afterMarquee;
  if (mood === "celebrating") return PLAYLISTS.mainGlow;
  if (routeId === "campus-tour") return PLAYLISTS.campusWalk;
  return PLAYLISTS.quietMiles;
}

function narrationFor(routeId: string, persona: Persona, detail: string, mood: Mood): NarrationLine[] {
  const ids =
    routeId === "campus-tour"
      ? ["zingermans", "kerrytown", "main-street", "michigan-theater", "nickels", "burton", "diag", "hatcher", "shapiro", "union", "law-quad", "ross", "stadium", "duderstadt"]
      : routeId === "south-main-lights"
        ? ["main-street", "michigan-theater", "nickels", "burton", "union"]
        : routeId === "huron-river"
          ? ["argo", "huron"]
          : routeId === "gallup-argo"
            ? ["argo", "kerrytown"]
            : ["diag", "argo"];
  const lines = ids
    .map((id) => landmarkById(id))
    .filter((item): item is Landmark => Boolean(item))
    .map((landmark, index) => ({
      waypointId: landmark.id,
      title: landmark.name,
      lat: landmark.lat,
      lng: landmark.lng,
      text: compose(landmark, persona, detail, mood, index === 0),
      tip: landmark.tip,
    }));
  if (routeId === "huron-river") {
    lines.push({
      waypointId: "delhi",
      title: "Delhi woods",
      lat: 42.3315,
      lng: -83.8078,
      text: "The woods at Delhi. Same river, darker trees. If the car goes quiet here, let it.",
      tip: "There is a metropark pull-off if they want two minutes out of the car. Don't offer it unless they look like they need it.",
    });
    lines.push({
      waypointId: "dexter",
      title: "Dexter turnaround",
      lat: 42.3388,
      lng: -83.89,
      text: "Dexter is the turnaround. We come home on this same road. The freeway is a different trip.",
      tip: "The mill pond is the photo if the light is still up.",
    });
  }
  if (routeId === "geddes-countryside") {
    lines.unshift({
      waypointId: "geddes",
      title: "Geddes Road",
      lat: 42.2758,
      lng: -83.7268,
      text: mood === "anxious"
        ? "This is the quiet road. No one is going to ask you for a decision out here."
        : "Geddes, heading east. The canopy goes, then the fields. We take it slowly on purpose.",
      tip: "Once you pass Huron Parkway the traffic falls off. That's the cue to lower your voice.",
    });
  }
  if (routeId === "gallup-argo") {
    lines.push({
      waypointId: "gallup",
      title: "Gallup Park",
      lat: 42.2764,
      lng: -83.6975,
      text: "Gallup Park on your right, the livery and the boardwalk. The river is the whole show.",
      tip: "Go slow past the livery. People step into the road without looking.",
    });
  }
  return lines;
}

function compose(landmark: Landmark, persona: Persona, detail: string, mood: Mood, first: boolean) {
  const spice = extra(landmark.id, persona, detail, mood);
  const coda = first ? opener(mood) : "";
  return `${landmark.line}${spice}${coda}`;
}

function opener(mood: Mood) {
  if (mood === "sad") return " You don't have to perform interest.";
  if (mood === "anxious") return " No quiz on any of this.";
  if (mood === "date_night") return " If this is a date, it's a look, not a lecture.";
  if (mood === "celebrating") return " Windows cracked, if they want.";
  return "";
}

function extra(id: string, persona: Persona, detail: string, mood: Mood) {
  const text = detail.toLowerCase();
  const business = /business|ross|econ|finance|market/.test(text);
  const engineering = /engineer|computer|cs\b|design|north campus/.test(text);
  if (id === "ross" && persona === "prospective" && business) {
    return " Since you're aiming at Ross: walk the winter garden when you visit, and know that Kresge Library is inside this building.";
  }
  if (id === "ross" && persona === "prospective" && engineering) {
    return " Engineers joke they only come to Ross for the coffee. The winter garden is still worth the detour.";
  }
  if (id === "ross" && persona === "current" && business) {
    return ` If ${detail || "your business class"} meets here, you already know which door is actually unlocked.`;
  }
  if (id === "duderstadt" && persona === "prospective" && engineering) {
    return " This is your building. The Dude has the labs and the library, and the bus ride over is the unofficial welcome.";
  }
  if (id === "duderstadt" && persona === "prospective" && business) {
    return " North Campus is where the engineers live. You'll come once, get lost, and respect the bus forever.";
  }
  if (id === "duderstadt" && persona === "current" && engineering) {
    return ` If ${detail || "your engineering courses"} dump you here, the late labs are on the upper floors and the coffee is a negotiation.`;
  }
  if (id === "union" && persona === "prospective") {
    return " Admissions will walk you past the front steps. The students are in the basement.";
  }
  if (id === "diag" && persona === "current") {
    return " You already have a path across it. I won't pretend it's new.";
  }
  if (id === "law-quad" && persona === "tourist") {
    return " It photographs like Oxford because it was told to.";
  }
  if (id === "stadium" && persona === "prospective") {
    return " Game day is a different campus. Today you just get the scale.";
  }
  if (id === "michigan-theater" && mood === "date_night") {
    return " Don't explain the marquee. Let them look up.";
  }
  if (id === "zingermans" && persona === "local") {
    return " You have an order. I won't argue with it.";
  }
  if (persona === "local" && (id === "diag" || id === "main-street")) {
    return " You know it. I'll keep this to the part out-of-town friends miss.";
  }
  return "";
}

function brief(input: {
  name?: string;
  mood: Mood;
  persona: Persona;
  detail: string;
  interests: string;
  routeId: string;
}): RiderBrief {
  const moodLabel = MOODS.find((item) => item.id === input.mood)?.label ?? input.mood;
  const personaLabel = PERSONAS.find((item) => item.id === input.persona)?.label ?? input.persona;
  const route = getRoute(input.routeId);
  const who = input.name?.split(" ")[0] || "The rider";
  const interests = [
    input.detail,
    input.interests,
    moodLabel,
  ].map((item) => item.trim()).filter(Boolean);
  const talking = talkingPoints(input.mood, input.persona, input.detail, input.routeId);
  const headline =
    input.persona === "prospective"
      ? `${who} is visiting with ${input.detail || "Michigan"} in mind. Mood: ${moodLabel.toLowerCase()}. ${route?.name ?? "The tour"} is the ride.`
      : input.persona === "current"
        ? `${who} goes here${input.detail ? ` (${input.detail})` : ""}. Mood: ${moodLabel.toLowerCase()}. Don't lecture.`
        : `${who} is ${input.persona === "local" ? "a local" : "visiting"}. Mood: ${moodLabel.toLowerCase()}. ${route?.name ?? "Scenic ride"}.`;
  return { mood: moodLabel, persona: personaLabel, headline, interests, talkingPoints: talking };
}

function talkingPoints(mood: Mood, persona: Persona, detail: string, routeId: string) {
  const points: string[] = [];
  if (mood === "sad") points.push("Leave room for quiet. The river script can carry a few minutes with no one talking.");
  if (mood === "anxious") points.push("Keep the voice low. No sudden stops, no 'so what are you going to do with your life.'");
  if (mood === "date_night") points.push("Don't narrate over the lights. Point once, then let them look.");
  if (mood === "celebrating") points.push("They want the glow. Windows down a crack if they say yes.");
  if (persona === "prospective" && /business|ross/i.test(detail)) {
    points.push("Ross is the stop. Winter garden, then Kresge is inside the building. Don't rush Tappan.");
  } else if (persona === "prospective" && /engineer|computer/i.test(detail)) {
    points.push("North Campus and the Dude matter more than the Diag photo. Save time for Bonisteel.");
  } else if (persona === "prospective") {
    points.push("They're picturing a life here. Union basement, the Diag, one true hangout — not a list of buildings.");
  }
  if (persona === "current") points.push(detail ? `They take ${detail}. Ask what the room is actually like, then stop.` : "They already go here. Ask one real question, then follow the script lightly.");
  if (persona === "local") points.push("Skip the postcard lines. Use the insider tip, not the Wikipedia one.");
  if (persona === "tourist") points.push("Name the place, then the thing a student would actually do there.");
  if (routeId === "campus-tour") points.push("Admissions energy, without the clipboard. Grok has the landmarks; you have the asides.");
  if (points.length === 0) points.push("Follow their pace. The script is a guide, not a speech.");
  return points.slice(0, 4);
}

function followUps(routeId: string, persona: Persona, detail: string) {
  if (routeId === "campus-tour" && /business|ross/i.test(detail)) {
    return [
      "Sit in the Ross winter garden for ten minutes without a tour guide.",
      "Walk Nickels Arcade the next time it rains.",
      "Zingerman's, after you've decided. The line is shorter late afternoon.",
    ];
  }
  if (routeId === "campus-tour" && /engineer|computer/i.test(detail)) {
    return [
      "Go back to the Dude when it isn't a drive-by — the upper floors are the point.",
      "Ride the bus from North Campus once, so the complaint makes sense.",
      "The Diag at night is a different campus than the one you just saw.",
    ];
  }
  if (routeId === "campus-tour") {
    return [
      "Michigan Theater, if anything is on the marquee tonight.",
      "Kerrytown on a Saturday, if you're still in town.",
      "A lap of the Diag without the car, just to feel the scale.",
    ];
  }
  if (routeId === "south-main-lights") {
    return [
      "The Michigan Theater, if the marquee is lit when you get out.",
      "Zingerman's tomorrow — tonight the lights were the meal.",
      "Argo in daylight, if you want the river without the freeway.",
    ];
  }
  if (routeId === "huron-river") {
    return [
      "Delhi Metropark on foot, if the car wasn't enough.",
      "Argo Cascades when you want the river closer.",
      "Main Street after dark, if you still have an evening left.",
    ];
  }
  return [
    "Zingerman's, if you didn't already stop.",
    "The Diag, if campus is still a rumor.",
    "One more slow mile on the way home. You already know it works.",
  ];
}

export { landmarks };
