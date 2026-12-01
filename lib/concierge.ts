import { chooseCurated, loadCuratedRoutes, type CuratedRoute } from "@/lib/curated-routes";
import { chooseFare, isUrgentText, parseDestination, parseExtra, parseMood, parsePickup, parseTalk } from "@/lib/interpret";
import { CENTRAL_CAMPUS, resolveAlias, type PlaceHit } from "@/lib/places";
import { drawableRoadLine } from "@/lib/road-line";
import { SCENIC_PLACES, type ScenicPlace, type ScenicTag } from "@/lib/scenic-places";
import type { Tonight } from "@/lib/tonight";
import type { RideMessage, RidePlan, RideStatus, ScenicPlan, ScenicStop, Talk } from "@/lib/types";
import type { RiderProfile } from "@/lib/riders";
import { pickupLabel } from "@/lib/format";

export type ToolNote = { name: string; detail: string };

export type ProfileNote = {
  destination: string;
  mood: string | null;
  stops: string[];
  tags: string[];
  talk: Talk | null;
};

export type CustomFile = {
  pickup: string;
  destination: string;
  mood: string | null;
  talk: Talk;
  extraMinutes: 0 | 8 | 15;
  rideType: "direct" | "scenic" | "reset";
  urgent: boolean;
  fare: string;
  plan: RidePlan;
};

export type Decision = {
  reply: string | null;
  scenic: ScenicPlan | null;
  file: "classic" | "custom" | null;
  filingInput: Record<string, unknown>;
  custom: CustomFile | null;
  suggestionText: string | null;
  profileNote: ProfileNote | null;
  riderName: string | null;
  tools: ToolNote[];
};

type DriveResult = { polyline: [number, number][]; minutes: number };

type Prefs = {
  tags: ScenicTag[];
  avoid: string[];
  quiet: boolean;
  direct: boolean;
  target: number | null;
  longer: boolean;
  change: string | null;
};

const PROMPTS = [
  { label: "More nature", text: "more nature" },
  { label: "More lights", text: "more lights" },
  { label: "Quieter", text: "somewhere quiet" },
  { label: "Straight there", text: "straight there" },
];

const MID_RIDE_PROMPTS = [
  { label: "More nature", text: "more nature" },
  { label: "More lights", text: "more lights" },
  { label: "Quieter", text: "somewhere quiet" },
  { label: "Straight there", text: "straight there" },
];

const ASK_PROMPTS = [
  { label: "By the river", text: "somewhere quiet" },
  { label: "Ross", text: "Ross School of Business" },
  { label: "North Campus", text: "North Campus" },
  { label: "Holiday lights", text: "more lights" },
];

function riderLines(messages: RideMessage[]) {
  return messages.filter((message) => message.from === "rider").map((message) => message.text);
}

function lastRider(messages: RideMessage[]) {
  return [...messages].reverse().find((message) => message.from === "rider")?.text ?? "";
}

function lastGrok(messages: RideMessage[]) {
  return [...messages].reverse().find((message) => message.from === "grok")?.text ?? "";
}

export function iterationKind(text: string) {
  const line = text.trim();
  if (/^(silence|0|8|15|only if i start|a chat|if i start)$/i.test(line)) return null;
  if (/\bmore nature\b|\bmore trees\b|\bsomewhere green\b/i.test(line)) return "nature" as const;
  if (/\bmore lights\b|\bholiday lights\b/i.test(line)) return "lights" as const;
  if (/\bskip downtown\b|\bnot downtown\b|\bavoid downtown\b/i.test(line)) return "skip" as const;
  if (/\bmake it 5\b|\b5 min\b|\bfive min/i.test(line)) return "short" as const;
  if (/\blonger\b|\bmore time\b/i.test(line)) return "longer" as const;
  if (/\bstraight there\b|\bno stops\b|\bdirect\b|\bfastest\b/i.test(line)) return "direct" as const;
  if (/\bsomewhere quiet\b|\bkeep it quiet\b/i.test(line)) return "quiet" as const;
  return null;
}

function acknowledge(mood: string | null) {
  if (mood === "post-exam low") return "I'm sorry today was heavy.";
  if (mood === "anxious") return "That sounds like a lot to carry.";
  if (mood === "tired") return "You sound worn out.";
  if (mood === "bright") return "I like this energy.";
  return "";
}

function basePrefs(mood: string | null, scenic: ScenicPlan | null): Prefs {
  if (scenic && (scenic.tags.length > 0 || scenic.avoid.length > 0 || scenic.quiet)) {
    return {
      tags: scenic.tags.filter((tag): tag is ScenicTag => tag.length > 0),
      avoid: scenic.avoid,
      quiet: scenic.quiet,
      direct: false,
      target: scenic.targetMinutes,
      longer: false,
      change: null,
    };
  }
  if (mood === "anxious") return { tags: ["quiet", "nature"], avoid: [], quiet: true, direct: false, target: null, longer: false, change: null };
  if (mood === "tired") return { tags: ["quiet", "river"], avoid: [], quiet: true, direct: false, target: null, longer: false, change: null };
  if (mood === "bright") return { tags: ["lights", "city"], avoid: [], quiet: false, direct: false, target: null, longer: false, change: null };
  if (mood === "post-exam low") return { tags: ["quiet", "nature", "river"], avoid: [], quiet: true, direct: false, target: null, longer: false, change: null };
  return { tags: ["nature", "quiet"], avoid: [], quiet: false, direct: false, target: null, longer: false, change: null };
}

function applyIteration(prefs: Prefs, kind: ReturnType<typeof iterationKind>): Prefs {
  if (kind === "nature") {
    return {
      ...prefs,
      tags: ["nature", "quiet", "river"],
      longer: true,
      direct: false,
      target: null,
      change: "Huron River Drive. River on your left, bluffs on your right.",
    };
  }
  if (kind === "lights") {
    return { ...prefs, tags: ["lights", "city"], avoid: prefs.avoid.filter((tag) => tag !== "lights" && tag !== "city"), quiet: false, direct: false, change: "More lights." };
  }
  if (kind === "skip") {
    const tags = prefs.tags.filter((tag) => tag !== "city" && tag !== "lights");
    return { ...prefs, tags: tags.length > 0 ? tags : ["nature", "quiet"], avoid: ["city", "lights"], direct: false, change: "Skipping downtown." };
  }
  if (kind === "short") return { ...prefs, target: 5, longer: false, direct: false, change: "Keeping it to one stop." };
  if (kind === "longer") return { ...prefs, longer: true, target: null, direct: false, change: "A little longer." };
  if (kind === "quiet") {
    return { ...prefs, quiet: true, tags: Array.from(new Set([...prefs.tags, "quiet", "nature"])), direct: false, change: "I'll keep it quiet." };
  }
  if (kind === "direct") return { ...prefs, direct: true, change: "Straight there. No extra stops." };
  return prefs;
}

function stopCount(prefs: Prefs) {
  if (prefs.direct) return 0;
  if (prefs.target === 5) return 1;
  if (prefs.longer) return 3;
  return 2;
}

function pickStops(prefs: Prefs, blocked: string[]) {
  const count = stopCount(prefs);
  if (count === 0) return [];
  const ranked = SCENIC_PLACES.filter((place) => place.drivable && !blocked.includes(place.id))
    .map((place) => {
      const banned = place.tags.some((tag) => prefs.avoid.includes(tag));
      let score = banned ? -10 : 0;
      for (const tag of prefs.tags) if (place.tags.includes(tag)) score += 3;
      if (prefs.quiet && place.tags.includes("city")) score -= 2;
      if (place.id === "arb" && prefs.tags.includes("nature")) score += 2;
      if (place.id === "south-main" && prefs.tags.includes("lights")) score += 2;
      return { place, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.place.name.localeCompare(b.place.name));
  return ranked.slice(0, count).map((item) => item.place);
}

function nearLine(place: ScenicPlace, line: [number, number][]) {
  return line.some(([lat, lng]) => {
    const dLat = (place.lat - lat) * 111_000;
    const dLng = (place.lng - lng) * 85_000;
    return Math.hypot(dLat, dLng) < 450;
  });
}

function stopsFromRoute(route: CuratedRoute, prefs: Prefs) {
  const wanted = route.waypoints.filter((waypoint) => {
    const tags = waypoint.tags ?? route.tags;
    if (tags.some((tag) => prefs.avoid.includes(tag))) return false;
    if (prefs.direct) return false;
    return tags.some((tag) => (prefs.tags as string[]).includes(tag)) || tags.length === 0;
  });
  const count = stopCount(prefs);
  return wanted.slice(0, count).map((waypoint) => {
    const known = SCENIC_PLACES.find((place) => place.name === waypoint.name);
    return (
      known ?? {
        id: waypoint.name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
        name: waypoint.name,
        short: waypoint.name,
        lat: waypoint.lat,
        lng: waypoint.lng,
        tags: (waypoint.tags ?? route.tags) as ScenicTag[],
        drivable: true,
        blurb: waypoint.blurb || route.pitch || waypoint.name,
        from: "#243044",
        to: "#E6D3A3",
      }
    );
  });
}

function toStop(place: ScenicPlace, tonight: Tonight): ScenicStop {
  let blurb = place.blurb;
  if (place.tags.includes("lights") && tonight.seasonal) blurb = `${place.blurb} Holiday lights are up.`;
  return {
    id: place.id,
    name: place.name,
    short: place.short,
    lat: place.lat,
    lng: place.lng,
    tags: place.tags,
    blurb,
    photo: { kind: "gradient", from: place.from, to: place.to },
  };
}

function blankScenic(partial: Partial<ScenicPlan>): ScenicPlan {
  return {
    title: "",
    destinationName: null,
    pickupName: null,
    stops: [],
    routeId: null,
    polyline: null,
    geometry: null,
    directMinutes: null,
    scenicMinutes: null,
    deltaMinutes: null,
    changeLine: null,
    prompts: ASK_PROMPTS,
    tags: [],
    avoid: [],
    targetMinutes: null,
    quiet: false,
    ...partial,
  };
}

function remember(prefs: Prefs, prompts = ASK_PROMPTS): ScenicPlan {
  return blankScenic({
    tags: prefs.tags,
    avoid: prefs.avoid,
    quiet: prefs.quiet,
    targetMinutes: prefs.target,
    prompts: prefs.quiet ? prompts.filter((prompt) => prompt.text !== "somewhere quiet") : prompts,
  });
}

function talkFor(prefs: Prefs, mood: string | null): Talk {
  if (prefs.quiet || mood === "post-exam low" || mood === "anxious" || mood === "tired") return "silence";
  if (mood === "bright") return "chat";
  return "if_they_start";
}

function extraFor(prefs: Prefs): 0 | 8 | 15 {
  if (prefs.direct || prefs.target === 0) return 0;
  if (prefs.longer) return 15;
  return 8;
}

function soundtrackFor(prefs: Prefs, mood: string | null, direct: boolean) {
  if (direct) return { soundtrackId: null, soundtrackName: null };
  if (mood === "anxious" || prefs.quiet) return { soundtrackId: "still-water", soundtrackName: "Still Water" };
  if (mood === "bright" || prefs.tags.includes("lights")) return { soundtrackId: "window-down", soundtrackName: "Window Down" };
  return { soundtrackId: "soft-landing", soundtrackName: "Soft Landing" };
}

function briefFor(mood: string | null, talk: Talk, stops: ScenicPlace[]) {
  const feeling =
    mood === "post-exam low"
      ? "They're a little low."
      : mood === "anxious"
        ? "They're anxious."
        : mood === "tired"
          ? "They're tired."
          : mood === "bright"
            ? "They're in a good mood."
            : "Easy ride.";
  const voice = talk === "silence" ? "Don't fill the silence." : talk === "chat" ? "They're up for a chat." : "Talk only if they start.";
  const places = stops.length > 0 ? `Places: ${stops.map((stop) => stop.name).join(", ")}.` : "No extra stops.";
  return `${feeling} ${voice} ${places}`;
}

function different(previous: string, next: string, alternate: string) {
  if (!previous) return next;
  if (previous.trim() === next.trim()) return alternate;
  return next;
}

function classicReply(messages: RideMessage[]) {
  const transcript = riderLines(messages).join("\n");
  const destination = parseDestination(transcript);
  if (!destination) return null;
  if (isUrgentText(transcript)) return { reply: null as string | null, file: true };
  if (parseExtra(transcript) == null) {
    const place = destination === "Duderstadt" ? "North Campus" : destination === "Michigan Union" ? "the Union" : destination;
    const asked = messages.some((message) => message.from === "grok" && /extra minutes/i.test(message.text));
    const ack = acknowledge(parseMood(transcript));
    const first = `${ack ? `${ack} ` : ""}${place.charAt(0).toUpperCase()}${place.slice(1)}. How many extra minutes do you want — 0, 8, or 15?`.replace(/\s+/g, " ").trim();
    const again = `${place.charAt(0).toUpperCase()}${place.slice(1)} is set. I still need the extra minutes — 0, 8, or 15.`;
    return { reply: asked ? different(lastGrok(messages), again, "0, 8, or 15 extra minutes — your pick.") : first, file: false };
  }
  if (!parseTalk(transcript)) {
    const asked = messages.some((message) => message.from === "grok" && /silence/i.test(message.text));
    const first = "On the way: silence, talk only if you start, or a chat?";
    const again = "Still your call in the car: silence, talk only if you start, or a chat?";
    return { reply: asked ? different(lastGrok(messages), again, first) : first, file: false };
  }
  return { reply: null, file: true };
}

function riderName(text: string) {
  const match = /\bmy name is ([A-Za-z][A-Za-z' -]{1,24})/i.exec(text);
  if (!match) return null;
  return match[1].trim().replace(/\s+/g, " ");
}

function emptyDecision(partial: Partial<Decision>): Decision {
  return {
    reply: null,
    scenic: null,
    file: null,
    filingInput: {},
    custom: null,
    suggestionText: null,
    profileNote: null,
    riderName: null,
    tools: [],
    ...partial,
  };
}

export async function decideTurn(input: {
  messages: RideMessage[];
  status: RideStatus;
  accepted: boolean;
  scenic: ScenicPlan | null;
  profile: RiderProfile | null;
  tonight: Tonight;
  routes?: CuratedRoute[];
  lookup?: (text: string) => Promise<PlaceHit | null>;
  drive?: (input: { origin: PlaceHit; destination: PlaceHit; via: PlaceHit[] }) => Promise<DriveResult | null>;
}): Promise<Decision> {
  const transcript = riderLines(input.messages).join("\n");
  const last = lastRider(input.messages);
  const mood = parseMood(transcript);
  const name = riderName(last);
  const tools: ToolNote[] = [];
  if (isUrgentText(transcript)) {
    tools.push({ name: "safety", detail: "Direct route, no stops" });
    if (input.status !== "talking") {
      return emptyDecision({
        reply: "You're already on the direct road. I won't add stops.",
        tools,
        riderName: name,
      });
    }
    return emptyDecision({ file: "classic", tools, riderName: name });
  }

  const prefs = applyIteration(basePrefs(mood, input.scenic), iterationKind(last));
  const lookup = input.lookup ?? (async (text: string) => resolveAlias(text));
  const lastPlace = (await lookup(last)) ?? resolveAlias(last);
  const transcriptPlace = resolveAlias(transcript);
  const catalogName = parseDestination(last) ?? parseDestination(transcript);
  const focus = lastPlace && !lastPlace.catalog ? lastPlace : transcriptPlace && !transcriptPlace.catalog && !catalogName ? transcriptPlace : null;
  const catalogPlace = catalogName ? resolveAlias(catalogName) ?? resolveAlias(transcript) : null;
  const destination = focus ?? (catalogPlace?.catalog ? catalogPlace : null) ?? (input.scenic?.destinationName ? resolveAlias(input.scenic.destinationName) : null);

  if (/^same again[.!]?$/i.test(last.trim()) && input.profile?.rides[0]) {
    const past = input.profile.rides[0];
    const again = resolveAlias(past.destination) ?? {
      id: "past",
      name: past.destination,
      lat: CENTRAL_CAMPUS.lat,
      lng: CENTRAL_CAMPUS.lng,
      catalog: null,
      drivable: true,
    };
    return planDecision({
      destination: again,
      prefs: { ...prefs, tags: (past.tags as ScenicTag[]).length > 0 ? (past.tags as ScenicTag[]) : prefs.tags, quiet: past.talk === "silence" || prefs.quiet },
      mood: past.mood ?? mood,
      messages: input.messages,
      tonight: input.tonight,
      routes: input.routes ?? loadCuratedRoutes(),
      drive: input.drive,
      previousStops: [],
      first: true,
      accepted: input.accepted,
      status: input.status,
      tools,
      riderName: name,
    });
  }

  const iterating = iterationKind(last) != null;
  const classic = input.status === "talking" && catalogName && !focus && !iterating ? classicReply(input.messages) : null;
  if (classic && !classic.file) {
    return emptyDecision({ reply: classic.reply, riderName: name, tools });
  }
  if (classic?.file) {
    const built = catalogPlace
      ? await buildScenic({
          destination: catalogPlace,
          prefs,
          tonight: input.tonight,
          routes: input.routes ?? loadCuratedRoutes(),
          drive: input.drive,
          tools,
        })
      : null;
    return emptyDecision({
      file: "classic",
      scenic: built ? { ...built.scenic, prompts: PROMPTS } : null,
      profileNote: catalogPlace ? note(catalogPlace.name, mood, built?.places ?? [], prefs) : null,
      tools,
      riderName: name,
    });
  }

  if (!destination) return askWhere(input.messages, last, mood, prefs, name);

  return planDecision({
    destination,
    prefs,
    mood,
    messages: input.messages,
    tonight: input.tonight,
    routes: input.routes ?? loadCuratedRoutes(),
    drive: input.drive,
    previousStops: input.scenic?.stops.map((stop) => stop.id) ?? [],
    first: !input.scenic?.stops.length || Boolean(focus && focus.name !== input.scenic?.destinationName && !iterating),
    accepted: input.accepted,
    status: input.status,
    tools,
    riderName: name,
  });
}

function askWhere(messages: RideMessage[], last: string, mood: string | null, prefs: Prefs, name: string | null): Decision {
  const ack = acknowledge(mood);
  const askedQuiet = messages.some((message) => message.from === "grok" && /somewhere quiet/i.test(message.text));
  const askedDrop = messages.some((message) => message.from === "grok" && /where should i drop you|big house/i.test(message.text));
  const justQuiet = iterationKind(last) === "quiet";
  let reply: string;
  if (justQuiet || (askedQuiet && !askedDrop)) {
    reply = "Quiet it is. Where should I drop you?";
  } else if (!askedQuiet && (mood || prefs.quiet)) {
    reply = `${ack ? `${ack} ` : ""}Want me to take you somewhere quiet on the way?`.trim();
  } else if (!askedDrop) {
    reply = "Where should I drop you?";
  } else {
    reply = "Ross, Kerrytown, North Campus, or the Big House?";
  }
  reply = different(lastGrok(messages), reply, "Tell me the drop-off — Ross, Kerrytown, North Campus, or the Big House.");
  return emptyDecision({
    reply,
    scenic: remember(prefs),
    riderName: name,
    tools: [{ name: "listen", detail: mood ?? "ride" }],
  });
}

function note(destination: string, mood: string | null, stops: ScenicPlace[], prefs: Prefs): ProfileNote {
  return {
    destination,
    mood,
    stops: stops.map((stop) => stop.name),
    tags: prefs.quiet ? Array.from(new Set([...prefs.tags, "quiet"])) : prefs.tags,
    talk: talkFor(prefs, mood),
  };
}

async function buildScenic(input: {
  destination: PlaceHit;
  prefs: Prefs;
  tonight: Tonight;
  routes: CuratedRoute[];
  drive?: (input: { origin: PlaceHit; destination: PlaceHit; via: PlaceHit[] }) => Promise<DriveResult | null>;
  tools: ToolNote[];
}) {
  const wantsLights = input.prefs.tags.includes("lights") || input.prefs.tags.includes("city");
  const preferRouteId =
    input.prefs.change?.includes("Huron River Drive")
      ? "huron-river-drive"
      : input.tonight.midnightMadness && wantsLights
        ? "huron-river-drive"
        : null;
  const tags = (
    input.tonight.midnightMadness && wantsLights
      ? Array.from(new Set([...input.prefs.tags.filter((tag) => tag !== "lights" && tag !== "city"), "nature", "river", "quiet"]))
      : input.prefs.tags
  ) as ScenicTag[];
  const avoid =
    input.tonight.midnightMadness && wantsLights
      ? Array.from(new Set([...input.prefs.avoid, "lights", "city"]))
      : input.prefs.avoid;
  const curated = chooseCurated(input.routes, {
    destination: input.destination.catalog ?? input.destination.name,
    tags,
    avoid,
    direct: input.prefs.direct,
    targetExtra: input.prefs.target === 5 ? 5 : input.prefs.longer ? 15 : 8,
    preferRouteId,
  });
  let places = curated ? stopsFromRoute(curated, { ...input.prefs, tags, avoid }) : pickStops({ ...input.prefs, tags, avoid }, [input.destination.id]);
  if (curated?.polyline) {
    const along = places.filter((place) => nearLine(place, curated.polyline));
    if (along.length > 0) places = along;
  }
  input.tools.push({ name: "resolve_place", detail: input.destination.name });
  input.tools.push({ name: "choose_route", detail: curated ? curated.name : "No curated road yet" });
  if (input.tonight.midnightMadness && curated?.routeId === "huron-river-drive") {
    input.tools.push({ name: "tonight", detail: "Midnight Madness — Main St closed" });
  }

  let polyline = curated ? drawableRoadLine(curated.polyline) : null;
  let geometry: ScenicPlan["geometry"] = polyline ? "curated" : null;
  const scenicMinutes = curated?.durationMinutes ?? null;
  let directMinutes: number | null = null;
  if (input.prefs.direct && input.drive) {
    const driven = await input.drive({ origin: CENTRAL_CAMPUS, destination: input.destination, via: [] });
    if (driven) {
      polyline = driven.polyline;
      geometry = "routes-api";
      directMinutes = driven.minutes;
      input.tools.push({ name: "road_geometry", detail: "Routes API" });
    }
  }
  const directRoute = input.routes.find((route) => route.direct && route.destination === (curated?.destination || input.destination.catalog || ""));
  if (scenicMinutes != null && directRoute?.durationMinutes != null) directMinutes = directRoute.durationMinutes;
  if (scenicMinutes != null && directMinutes == null) directMinutes = Math.max(0, scenicMinutes - (curated?.extraMinutes ?? 0));
  const delta = scenicMinutes != null && directMinutes != null ? Math.max(0, scenicMinutes - directMinutes) : curated?.extraMinutes ?? null;
  const title = input.prefs.direct ? "Direct" : curated?.name || (input.prefs.quiet ? "The quiet way" : "The long way");
  const prompts = input.prefs.direct ? [{ label: "More nature", text: "more nature" }] : MID_RIDE_PROMPTS;
  const scenic = blankScenic({
    title,
    destinationName: input.destination.name,
    pickupName: CENTRAL_CAMPUS.name,
    stops: places.map((place) => toStop(place, input.tonight)),
    routeId: curated?.routeId ?? null,
    polyline,
    geometry,
    directMinutes,
    scenicMinutes,
    deltaMinutes: delta,
    prompts,
    tags,
    avoid,
    targetMinutes: input.prefs.target,
    quiet: input.prefs.quiet,
  });
  return { scenic, places, curated };
}

async function planDecision(input: {
  destination: PlaceHit;
  prefs: Prefs;
  mood: string | null;
  messages: RideMessage[];
  tonight: Tonight;
  routes: CuratedRoute[];
  drive?: (input: { origin: PlaceHit; destination: PlaceHit; via: PlaceHit[] }) => Promise<DriveResult | null>;
  previousStops: string[];
  first: boolean;
  accepted: boolean;
  status: RideStatus;
  tools: ToolNote[];
  riderName: string | null;
}): Promise<Decision> {
  const built = await buildScenic(input);
  const previousPlaces = SCENIC_PLACES.filter((place) => input.previousStops.includes(place.id));
  let line = changeLine(input.prefs, built.places, previousPlaces, built.scenic.title);
  if (input.tonight.closureNote && built.curated?.routeId === "huron-river-drive" && /lights|main/i.test(input.prefs.change ?? "")) {
    line = input.tonight.closureNote;
  }
  built.scenic.changeLine = input.first ? null : line;
  const reply = planReply({
    mood: input.mood,
    destination: input.destination.name,
    places: built.places,
    quiet: input.prefs.quiet,
    titled: built.scenic.title,
    geometry: built.scenic.geometry,
    delta: built.scenic.deltaMinutes,
    change: line,
    first: input.first,
    seasonal: input.tonight.seasonal,
    weather: input.tonight.weather,
    closureNote: input.tonight.closureNote,
  });
  const talk = talkFor(input.prefs, input.mood);
  const extra = extraFor(input.prefs);
  const direct = input.prefs.direct || extra === 0;
  const sound = soundtrackFor(input.prefs, input.mood, direct);
  const rideType = direct ? "direct" : input.prefs.quiet || input.mood === "post-exam low" || input.mood === "tired" || input.mood === "anxious" ? "reset" : "scenic";
  const pickup = parsePickup(riderLines(input.messages).join("\n")) || (input.mood === "post-exam low" ? "Ross School of Business" : "Central Campus");
  const custom: CustomFile = {
    pickup: pickup === input.destination.name ? "Central Campus" : pickup,
    destination: input.destination.catalog ?? input.destination.name,
    mood: input.mood,
    talk,
    extraMinutes: extra,
    rideType,
    urgent: false,
    fare: chooseFare(extra, false),
    plan: {
      routeId: built.curated?.routeId || (input.destination.catalog ? "" : "awaiting-roads"),
      ...sound,
      driverName: rideType === "reset" ? "Maya" : "Alex",
      brief: briefFor(input.mood, talk, built.places),
      pickupTime: pickupLabel(new Date(Date.now() + 4 * 60 * 1000)),
    },
  };
  if (input.destination.catalog && !built.curated) {
    return emptyDecision({
      file: "classic",
      filingInput: { extraMinutes: extra, talk, rideType, destination: input.destination.catalog, mood: input.mood ?? undefined },
      scenic: built.scenic,
      suggestionText: !input.first && input.accepted ? line : null,
      profileNote: note(input.destination.catalog, input.mood, built.places, input.prefs),
      reply: input.status === "talking" && input.first ? null : reply,
      tools: input.tools,
      riderName: input.riderName,
    });
  }
  const suggest = !input.first && input.accepted && input.status !== "talking";
  return emptyDecision({
    file: input.status === "talking" || !input.accepted ? "custom" : null,
    custom: input.status === "talking" || !input.accepted ? custom : null,
    scenic: built.scenic,
    reply,
    suggestionText: suggest ? line : null,
    profileNote: note(custom.destination, input.mood, built.places, input.prefs),
    tools: input.tools,
    riderName: input.riderName,
  });
}

function planReply(input: {
  mood: string | null;
  destination: string;
  places: ScenicPlace[];
  quiet: boolean;
  titled: string;
  geometry: ScenicPlan["geometry"];
  delta: number | null;
  change: string | null;
  first: boolean;
  seasonal: string | null;
  weather: string | null;
  closureNote: string | null;
}) {
  if (!input.first && input.change) {
    if (input.change.includes("Huron River Drive")) return input.change;
    const weather = input.weather ? ` ${input.weather}.` : "";
    return `${input.change}${weather}`.trim();
  }
  const ack = acknowledge(input.mood);
  const names = input.places.map((place) => place.short);
  const via = names.length === 0 ? "Go direct" : names.length === 1 ? `Past ${names[0]}` : `Past ${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  const quiet = input.quiet ? " Quiet in the car unless you start." : "";
  const time = input.delta != null ? ` ${input.delta} min more than direct.` : "";
  const road =
    input.geometry === "curated"
      ? ` ${input.titled}.${time}`
      : input.geometry === "routes-api"
        ? " On the driving road."
        : input.places.length === 0
          ? " No road trace yet."
          : " Pins are up. Waiting on a real road.";
  const season = input.closureNote ? ` ${input.closureNote}` : input.seasonal && input.places.some((place) => place.tags.includes("lights")) ? ` ${input.seasonal}` : "";
  const weather = input.weather ? ` ${input.weather}.` : "";
  return `${ack ? `${ack} ` : ""}${input.destination}. ${via}.${quiet}${road}${season}${weather}`.replace(/\s+/g, " ").trim();
}

function changeLine(prefs: Prefs, stops: ScenicPlace[], previous: ScenicPlace[], titled: string) {
  if (prefs.direct) return "Straight there. No extra stops.";
  if (!prefs.change) return null;
  if (prefs.change.includes("Huron River Drive")) return prefs.change;
  if (titled === "Main Street Lights" && prefs.change.startsWith("More lights")) {
    return `${prefs.change} Holiday lights on Main.`;
  }
  const added = stops.filter((stop) => !previous.some((item) => item.id === stop.id)).map((stop) => stop.short);
  const bits = [prefs.change];
  if (added.length > 0) bits.push(`${added.join(" and ")} ${added.length > 1 ? "are" : "is"} on the way.`);
  return bits.join(" ");
}
