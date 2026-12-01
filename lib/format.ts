import type { RideStatus } from "@/lib/types";

const ZONE = "America/Detroit";

export function pickupLabel(date: Date) {
  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: ZONE,
  }).format(date);
}

export function formatClock(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return pickupLabel(date);
}

export function formatLatency(ms: number) {
  if (!Number.isFinite(ms) || ms < 1000) return `${Math.max(0, Math.round(ms))} ms`;
  return `${(ms / 1000).toFixed(1)} s`;
}

export function statusLabel(status: RideStatus) {
  if (status === "talking") return "Talking";
  if (status === "filed") return "Filed";
  if (status === "assigned") return "Assigned";
  if (status === "en_route") return "On the way";
  return "Done";
}
