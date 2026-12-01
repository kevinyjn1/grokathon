"use client";

import dynamic from "next/dynamic";
import { getRoute } from "@/lib/catalog";
import { cn } from "@/lib/utils";

const Inner = dynamic(() => import("@/components/ride-map-inner"), {
  ssr: false,
  loading: () => <div className="h-full w-full bg-raised" />,
});

export function RideMap({ routeId, className = "h-64" }: { routeId: string; className?: string }) {
  const route = getRoute(routeId);
  const label = route ? `${route.name}. ${route.legs.join(", ")}` : "Route unavailable";

  return (
    <div
      role="img"
      aria-label={label}
      data-route-id={routeId}
      className={cn("route-in relative overflow-hidden rounded-card bg-raised", className)}
    >
      {route ? <Inner routeId={routeId} /> : null}
    </div>
  );
}
