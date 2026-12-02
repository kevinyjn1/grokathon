"use client";

import dynamic from "next/dynamic";
import { useRoadLine } from "@/components/use-road-line";
import { getRoute } from "@/lib/catalog";
import { lineForMap } from "@/lib/road-line";
import type { ScenicStop } from "@/lib/types";
import { cn } from "@/lib/utils";

const Inner = dynamic(() => import("@/components/ride-map-inner"), {
  ssr: false,
  loading: () => <div className="skeleton absolute inset-0" />,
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
  ends,
  pinEnds = false,
}: {
  routeId?: string | null;
  polyline?: [number, number][] | null;
  stops?: ScenicStop[];
  alts?: { id: string; line: [number, number][]; selected?: boolean }[];
  className?: string;
  testId?: string;
  fitPadBottom?: number;
  moving?: boolean;
  /** Pickup and destination. Used when the stored line is not a real road. */
  ends?: { lat: number; lng: number }[] | null;
  /** Keep the pickup and destination pins on the places themselves. */
  pinEnds?: boolean;
}) {
  const route = routeId ? getRoute(routeId) : null;
  const stored = lineForMap(route, polyline);
  const from = ends?.[0] ?? null;
  const to = ends && ends.length > 1 ? ends[ends.length - 1] : null;
  const line = useRoadLine(stored, from, to);
  const stopNames = stops.map((stop) => stop.name);
  const label = [route?.name, stopNames.join(", ")].filter(Boolean).join(". ") || "Map of Ann Arbor";

  return (
    <div
      role="img"
      aria-label={label}
      data-testid={testId}
      data-route-id={routeId || "live"}
      data-road-line={line ? "true" : "false"}
      data-compare={alts.length}
      className={cn("map-frame relative overflow-hidden bg-[#161618]", className)}
      style={{ ["--map-credit-bottom" as string]: `${Math.max(8, fitPadBottom)}px` }}
    >
      <Inner
        line={line}
        alts={alts}
        fitPadBottom={fitPadBottom}
        moving={moving}
        pinEnds={pinEnds}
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
      <span className="map-credit">© Esri</span>
    </div>
  );
}
