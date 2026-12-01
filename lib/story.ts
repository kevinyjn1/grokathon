import type { RidePlan, ScenicPlan } from "@/lib/types";

export function postcardLine(input: {
  urgent: boolean;
  destination: string | null;
  scenic: ScenicPlan | null;
  plan: RidePlan | null;
}) {
  const dest = input.destination === "Duderstadt" ? "North Campus" : input.destination === "Michigan Union" ? "the Union" : input.destination || "campus";
  if (input.urgent) return `A direct ride to ${dest}. No extra stops.`;
  const stops = input.scenic?.stops.slice(0, 3).map((stop) => stop.name) ?? [];
  const via = stops.length > 0 ? ` past ${stops.join(" and ")}` : "";
  const sound = input.plan?.soundtrackName ? ` ${input.plan.soundtrackName} was on.` : "";
  const title = input.scenic?.title;
  if (title) return `${title} to ${dest}${via}.${sound}`.replace(/\s+/g, " ").trim();
  return `The long way to ${dest}${via}.${sound}`.replace(/\s+/g, " ").trim();
}
