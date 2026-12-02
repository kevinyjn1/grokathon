"use client";

import { useEffect, useState } from "react";

type Point = { lat: number; lng: number };

/** Use a stored road trace, or ask the server for the driving road between two places. */
export function useRoadLine(
  stored: [number, number][] | null,
  from: Point | null | undefined,
  to: Point | null | undefined,
) {
  const key = from && to ? `${from.lat.toFixed(5)},${from.lng.toFixed(5)},${to.lat.toFixed(5)},${to.lng.toFixed(5)}` : "";
  const [road, setRoad] = useState<{ key: string; line: [number, number][] } | null>(null);

  useEffect(() => {
    if (stored || !key) return;
    const [fromLat, fromLng, toLat, toLng] = key.split(",").map(Number);
    if (![fromLat, fromLng, toLat, toLng].every(Number.isFinite)) return;
    let stop = false;
    const params = new URLSearchParams({
      fromLat: String(fromLat),
      fromLng: String(fromLng),
      toLat: String(toLat),
      toLng: String(toLng),
    });
    void fetch(`/api/drive-line?${params}`, { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { polyline?: [number, number][] } | null) => {
        if (stop || !body?.polyline || body.polyline.length < 2) return;
        setRoad({ key, line: body.polyline });
      })
      .catch(() => {});
    return () => {
      stop = true;
    };
  }, [stored, key]);

  if (stored) return stored;
  return road?.key === key ? road.line : null;
}
