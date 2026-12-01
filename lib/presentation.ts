import type { RideStatus } from "@/lib/types";

export const STATUS_LABEL: Record<RideStatus, string> = {
  requested: "Requested",
  confirmed: "Confirmed",
  en_route: "En route",
  completed: "Completed",
  cancelled: "Cancelled",
  needs_reassignment: "New driver",
};

export function statusClass(status: RideStatus) {
  switch (status) {
    case "requested":
      return "bg-[#f0a202]/15 text-[#ffd78a]";
    case "confirmed":
      return "bg-[#8eae86]/18 text-[#d5e6cf]";
    case "en_route":
      return "bg-[#e36a4c]/18 text-[#ffc7b8]";
    case "needs_reassignment":
      return "bg-[#e36a4c]/25 text-[#ffc7b8]";
    case "completed":
      return "bg-white/10 text-[#cbbba6]";
    case "cancelled":
      return "bg-white/5 text-[#a89880]";
  }
}

export const CAR_SWATCH: Record<string, string> = {
  "Forest green": "#3f6b4a",
  "Warm gray": "#a3988c",
  "Midnight blue": "#27456e",
};
