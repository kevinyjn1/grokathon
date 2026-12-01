"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useResolvedTheme } from "@/components/theme";
import { palette, tiles } from "@/lib/palette";
import type { LatLng } from "@/lib/route-path";
import { cn } from "@/lib/utils";

export function LeafletStage({
  coordinates,
  focus,
  glideMs,
  follow,
  className,
}: {
  coordinates: [number, number][];
  focus: LatLng | null;
  glideMs: number;
  follow: boolean;
  className?: string;
}) {
  const node = useRef<HTMLDivElement>(null);
  const theme = useResolvedTheme();
  const ink = palette[theme];
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.CircleMarker | null>(null);
  const frame = useRef(0);
  const fromRef = useRef<LatLng | null>(null);

  useEffect(() => {
    const element = node.current;
    if (!element || coordinates.length < 2) return;
    const map = L.map(element, {
      zoomControl: false,
      attributionControl: true,
      scrollWheelZoom: false,
      dragging: !follow,
    });
    L.tileLayer(tiles[theme], { attribution: "&copy; Esri, HERE, Garmin, OSM", maxZoom: 16 }).addTo(map);
    const line = coordinates.map(([lat, lng]) => L.latLng(lat, lng));
    L.polyline(line, { color: ink.route, weight: follow ? 14 : 8, opacity: 0.28, lineCap: "round", lineJoin: "round" }).addTo(map);
    const path = L.polyline(line, { color: ink.route, weight: follow ? 5 : 3, opacity: 1, lineCap: "round", lineJoin: "round" }).addTo(map);
    map.fitBounds(path.getBounds(), { padding: follow ? [48, 48] : [12, 12], maxZoom: follow ? 14 : 15 });
    const marker = L.circleMarker(line[0], {
      radius: follow ? 8 : 6,
      color: ink.ink,
      weight: 2,
      fillColor: ink.route,
      fillOpacity: 1,
    }).addTo(map);
    mapRef.current = map;
    markerRef.current = marker;
    fromRef.current = null;
    const fit = () => map.invalidateSize();
    const raf = requestAnimationFrame(fit);
    const later = window.setTimeout(fit, 150);
    window.addEventListener("resize", fit);
    return () => {
      cancelAnimationFrame(raf);
      cancelAnimationFrame(frame.current);
      window.clearTimeout(later);
      window.removeEventListener("resize", fit);
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, [coordinates, follow, ink, theme]);

  useEffect(() => {
    const map = mapRef.current;
    const marker = markerRef.current;
    if (!map || !marker || !focus) return;
    const start = fromRef.current ?? focus;
    fromRef.current = focus;
    cancelAnimationFrame(frame.current);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!glideMs || reduce || (start.lat === focus.lat && start.lng === focus.lng)) {
      marker.setLatLng([focus.lat, focus.lng]);
      if (follow) map.panTo([focus.lat, focus.lng], { animate: false });
      return;
    }
    const began = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - began) / glideMs);
      const lat = start.lat + (focus.lat - start.lat) * t;
      const lng = start.lng + (focus.lng - start.lng) * t;
      marker.setLatLng([lat, lng]);
      if (follow) map.panTo([lat, lng], { animate: false });
      if (t < 1) frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
  }, [focus, follow, glideMs]);

  return <div ref={node} className={cn("h-full w-full", className)} />;
}
