import type { Talk } from "@/lib/types";

export type PastRide = {
  rideId: string;
  destination: string;
  mood: string | null;
  stops: string[];
  tags: string[];
  talk: Talk | null;
  at: string;
};

export type RiderProfile = {
  id: string;
  name: string | null;
  rides: PastRide[];
};

export function emptyProfile(id: string, name: string | null = null): RiderProfile {
  return { id, name, rides: [] };
}

function placePhrase(name: string) {
  if (/arboretum|\barb\b/i.test(name)) return "the Arb";
  if (/gallup/i.test(name)) return "Gallup";
  if (/ross/i.test(name)) return "Ross";
  if (/duderstadt|north campus/i.test(name)) return "North Campus";
  if (/kerrytown/i.test(name)) return "Kerrytown";
  if (/south main/i.test(name)) return "South Main";
  return name;
}

export function greetingFor(profile: RiderProfile | null) {
  const last = profile?.rides[0];
  if (!last) return null;
  const place = placePhrase(last.stops[0] || last.destination);
  if (!place) return null;
  const quiet = last.tags.includes("quiet") || last.talk === "silence";
  if (/arb/i.test(place)) return "Welcome back. Back to the Arb, or somewhere new?";
  if (quiet) return `Welcome back. Last time you took ${place} and wanted quiet. Same again, or somewhere new?`;
  return `Welcome back. Last time you took ${place}. Same again, or somewhere new?`;
}

export function cleanRiderId(value: string | null | undefined) {
  if (!value) return null;
  const id = value.trim();
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(id)) return null;
  return id;
}
