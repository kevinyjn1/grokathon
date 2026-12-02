import { getRoute } from "@/lib/catalog";
import { agreedMinutes } from "@/lib/trip-minutes";
import { playableRouteId } from "@/lib/drive-preview";
import { getGlideRoute } from "@/lib/polyline";
import type { Ride } from "@/lib/types";

function shortPlace(name: string | null | undefined) {
  if (!name) return "Campus";
  if (/central campus/i.test(name)) return "Michigan Union";
  if (/union/i.test(name)) return "Michigan Union";
  if (/duderstadt|pierpont|north campus/i.test(name)) return "North Campus";
  if (/ross/i.test(name)) return "Ross";
  if (/bursley/i.test(name)) return "Bursley";
  if (/kerrytown/i.test(name)) return "Kerrytown";
  if (/main/i.test(name)) return "Main Street";
  if (/stadium|big house/i.test(name)) return "Stadium";
  if (/gallup/i.test(name)) return "Gallup Park";
  if (/barton/i.test(name)) return "Barton Pond";
  if (/arboretum|\barb\b/i.test(name)) return "Nichols Arboretum";
  if (/amtrak/i.test(name)) return "Amtrak station";
  if (/blake/i.test(name)) return "Blake Transit Center";
  const clean = name.replace(/\s*\(.*?\)\s*/g, "").trim();
  return clean.length > 22 ? `${clean.slice(0, 20)}…` : clean;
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
  const direct = ride.scenic?.directMinutes;
  const extra = direct != null ? agreedMinutes(direct, delta).extra : delta;
  return `Scenic +${extra} min`;
}

export function routeDisplayName(ride: Pick<Ride, "scenic" | "plan">) {
  const filmed = getGlideRoute(ride.scenic?.routeId) ?? getGlideRoute(ride.plan?.routeId);
  if (filmed) return filmed.name;
  const title = ride.scenic?.title?.trim();
  if (title && !/^(fastest|scenic|fuller direct)$/i.test(title)) return title;
  const standIn = getGlideRoute(playableRouteId(ride.scenic?.routeId || ride.plan?.routeId || title || ""));
  return standIn?.name || "Scenic road";
}
