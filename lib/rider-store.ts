import { getDb } from "@/lib/db";
import { emptyProfile, type PastRide, type RiderProfile } from "@/lib/riders";
import type { Talk } from "@/lib/types";

function parseProfile(id: string, raw: unknown, name: string | null): RiderProfile {
  if (!raw || typeof raw !== "object") return emptyProfile(id, name);
  const profile = raw as Partial<RiderProfile>;
  const rides = Array.isArray(profile.rides) ? profile.rides.filter((ride) => ride && typeof ride.destination === "string") : [];
  return {
    id,
    name: name ?? (typeof profile.name === "string" ? profile.name : null),
    rides: rides as PastRide[],
  };
}

export function getRider(id: string): RiderProfile | null {
  const row = getDb().prepare("SELECT name, profile FROM riders WHERE id = ?").get(id) as
    | { name?: string | null; profile?: string }
    | undefined;
  if (!row) return null;
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(row.profile ?? "{}");
  } catch {
    parsed = null;
  }
  return parseProfile(id, parsed, row.name ?? null);
}

export function saveRider(profile: RiderProfile) {
  const now = new Date().toISOString();
  const body = JSON.stringify({ name: profile.name, rides: profile.rides });
  getDb()
    .prepare(
      `INSERT INTO riders (id, name, profile, created_at, updated_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET name = excluded.name, profile = excluded.profile, updated_at = excluded.updated_at`,
    )
    .run(profile.id, profile.name, body, now, now);
}

export function rememberRide(
  riderId: string,
  note: { rideId: string; destination: string; mood: string | null; stops: string[]; tags: string[]; talk: Talk | null },
  name?: string | null,
) {
  const current = getRider(riderId) ?? emptyProfile(riderId, name ?? null);
  const ride: PastRide = { ...note, at: new Date().toISOString() };
  const rides = [ride, ...current.rides.filter((item) => item.rideId !== note.rideId)].slice(0, 12);
  saveRider({ ...current, name: name ?? current.name, rides });
}
