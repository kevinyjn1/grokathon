export type RouteOption = {
  id: string;
  kind: "fastest" | "scenic";
  title: string;
  subtitle: string;
  durationMinutes: number;
  distanceMeters: number | null;
  extraMinutes: number;
  polyline: [number, number][];
  routeId: string | null;
  reason: string;
  photoLat: number;
  photoLng: number;
  photoHeading: number;
  tags: string[];
};

export function pickByMood(options: RouteOption[], mood: "nature" | "lights" | "quiet") {
  const score = (option: RouteOption) => {
    const tags = option.tags.map((tag) => tag.toLowerCase()).join(" ");
    if (mood === "nature") {
      // More nature always takes the long river road when present.
      if (option.routeId === "huron-river-drive") return 5;
      if (option.routeId === "arb-and-river") return 2;
      return /(nature|river|trees|arb|quiet|fall)/.test(tags) ? 3 : option.kind === "scenic" ? 1 : 0;
    }
    if (mood === "lights") {
      return /(light|downtown|night|main)/.test(tags) || option.routeId === "main-street-lights"
        ? 3
        : option.kind === "scenic"
          ? 1
          : 0;
    }
    return /(quiet|nature|river)/.test(tags) || option.routeId === "huron-river-drive"
      ? 3
      : option.kind === "scenic"
        ? 1
        : 0;
  };
  return [...options].sort((a, b) => score(b) - score(a))[0] ?? options[0] ?? null;
}
