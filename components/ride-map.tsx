"use client";

import dynamic from "next/dynamic";
import { getRoute } from "@/lib/catalog";
import { lineForMap } from "@/lib/road-line";
import type { ScenicStop } from "@/lib/types";
import { cn } from "@/lib/utils";

const Inner = dynamic(() => import("@/components/ride-map-inner"), {
  ssr: false,
  loading: () => <div className="h-full w-full bg-[#0b0b0c]" />,
});

export function RideMap({
  routeId,
  polyline,
  stops = [],
  alts = [],
  className = "h-64",
  testId,
  fitPadBottom = 40,
  moving = true,
}: {
  routeId?: string | null;
  polyline?: [number, number][] | null;
  stops?: ScenicStop[];
  alts?: { id: string; line: [number, number][]; selected?: boolean }[];
  className?: string;
  testId?: string;
  fitPadBottom?: number;
  moving?: boolean;
}) {
  const route = routeId ? getRoute(routeId) : null;
  const line = lineForMap(route, polyline);
  const stopNames = stops.map((stop) => stop.name);
  const label = [route?.name, stopNames.join(", ")].filter(Boolean).join(". ") || "Map of Ann Arbor";

  return (
    <div
      role="img"
      aria-label={label}
      data-testid={testId}
      data-route-id={routeId || "live"}
      data-road-line={line ? "true" : "false"}
      className={cn("relative overflow-hidden bg-[#0b0b0c]", className)}
    >
      <Inner
        line={line}
        alts={alts}
        fitPadBottom={fitPadBottom}
        moving={moving}
        stops={stops.map((stop, index) => ({
          id: stop.id,
          name: stop.name,
          short: stop.short,
          lat: stop.lat,
          lng: stop.lng,
          blurb: stop.blurb,
          number: index + 1,
        }))}
      />
    </div>
  );
}
