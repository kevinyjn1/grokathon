import { getRoute } from "@/lib/catalog";
import type { Ride } from "@/lib/types";

function shortPlace(name: string | null | undefined) {
  if (!name) return "Campus";
  if (/union/i.test(name)) return "Union";
  if (/duderstadt|pierpont|north campus/i.test(name)) return "North Campus";
  if (/ross/i.test(name)) return "Ross";
  if (/bursley/i.test(name)) return "Bursley";
  if (/kerrytown/i.test(name)) return "Kerrytown";
  if (/main/i.test(name)) return "Main St";
  if (/diag/i.test(name)) return "Diag";
  if (/stadium|big house/i.test(name)) return "Stadium";
  const clean = name.replace(/\s*\(.*?\)\s*/g, "").trim();
  return clean.length > 18 ? `${clean.slice(0, 16)}…` : clean;
}

/** Human ride title for driver/ops. Never a raw id. */
export function friendlyRideLabel(ride: Pick<Ride, "pickup" | "destination" | "scenic">) {
  const from = shortPlace(ride.scenic?.pickupName ?? ride.pickup ?? "Michigan Union");
  const to = shortPlace(ride.scenic?.destinationName ?? ride.destination);
  return `${from} → ${to}`;
}

/** One short driver brief. Max ~8 words. */
export function shortDriverBrief(brief: string | null | undefined) {
  if (!brief) return "Quiet ride.";
  const first = brief.split(/(?<=[.!?])\s+/)[0]?.trim() || brief.trim();
  const words = first.replace(/\s+/g, " ").split(" ");
  if (words.length <= 8) return /[.!?]$/.test(first) ? first : `${first}.`;
  return `${words.slice(0, 8).join(" ")}.`;
}

export function scenicDeltaLabel(ride: Pick<Ride, "scenic" | "plan" | "extraMinutes">) {
  const delta = ride.scenic?.deltaMinutes ?? ride.extraMinutes ?? getRoute(ride.plan?.routeId)?.extraMinutes;
  if (delta == null || delta <= 0) return "Direct";
  return `Scenic +${delta} min`;
}

export function routeDisplayName(ride: Pick<Ride, "scenic" | "plan">) {
  return getRoute(ride.scenic?.routeId || ride.plan?.routeId)?.name || ride.scenic?.title || "Scenic road";
}
