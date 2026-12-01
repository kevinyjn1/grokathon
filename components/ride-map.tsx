"use client";

import dynamic from "next/dynamic";
import { getRoute } from "@/lib/catalog";
import { lineForMap } from "@/lib/road-line";
import type { ScenicStop } from "@/lib/types";
import { cn } from "@/lib/utils";

const Inner = dynamic(() => import("@/components/ride-map-inner"), {
  ssr: false,
  loading: () => <div className="h-full w-full bg-raised" />,
});

export function RideMap({
  routeId,
  polyline,
  stops = [],
  className = "h-64",
}: {
  routeId?: string | null;
  polyline?: [number, number][] | null;
  stops?: ScenicStop[];
  className?: string;
}) {
  const route = routeId ? getRoute(routeId) : null;
  const line = lineForMap(route, polyline);
  const stopNames = stops.map((stop) => stop.name);
  const label = [route?.name, stopNames.join(", ")].filter(Boolean).join(". ") || "Map of Ann Arbor";

  return (
    <div
      role="img"
      aria-label={label}
      data-route-id={routeId || "live"}
      data-road-line={line ? "true" : "false"}
      className={cn("route-in relative overflow-hidden rounded-card bg-raised", className)}
    >
      <Inner
        line={line}
        stops={stops.map((stop) => ({ id: stop.id, name: stop.name, short: stop.short, lat: stop.lat, lng: stop.lng, blurb: stop.blurb }))}
      />
      {!line && stops.length === 0 ? (
        <p className="pointer-events-none absolute inset-x-4 bottom-8 z-10 text-sm text-muted">Direct. No extra stops, and no sketched line.</p>
      ) : null}
    </div>
  );
}
