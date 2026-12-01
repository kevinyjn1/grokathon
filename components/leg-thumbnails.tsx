"use client";

import { useState } from "react";
import { getRoute } from "@/lib/catalog";
import { googleMapsKey, streetViewThumb } from "@/lib/google-maps";
import { traceRoute } from "@/lib/route-path";

export function LegThumbnails({ routeId }: { routeId: string }) {
  const key = googleMapsKey();
  const route = getRoute(routeId);
  const [hidden, setHidden] = useState(false);
  if (!key || !route || hidden) return null;
  const stops = traceRoute(route.coordinates, route.legs).stops;

  return (
    <div className="mt-8">
      <h3 className="text-sm font-semibold text-muted">Along the way</h3>
      <ul className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-3">
        {stops.map((stop) => (
          <li key={`${stop.leg}-${stop.distance}`}>
            {/* The Street View Static API URL is already sized and keyed. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={streetViewThumb(stop, key)}
              alt={`${stop.leg} street view`}
              className="h-24 w-full rounded-card bg-raised object-cover"
              onError={() => setHidden(true)}
            />
            <p className="mt-2 text-sm text-muted">{stop.leg}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
