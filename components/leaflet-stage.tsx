"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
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
  const ink = palette.dark;
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.CircleMarker | null>(null);
  const overlayRef = useRef<L.LayerGroup | null>(null);
  const frame = useRef(0);
  const fromRef = useRef<LatLng | null>(null);
  const coordKey = coordinates.map((point) => point.join(",")).join(";");

  useEffect(() => {
    const element = node.current;
    if (!element || mapRef.current) return;
    const map = L.map(element, {
      zoomControl: false,
      attributionControl: true,
      scrollWheelZoom: false,
      dragging: true,
    });
    L.tileLayer(tiles.dark, { attribution: "&copy; Esri, HERE, Garmin, OSM", maxZoom: 16, className: "map-tiles-dark" }).addTo(map);
    const overlay = L.layerGroup().addTo(map);
    mapRef.current = map;
    overlayRef.current = overlay;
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
      overlayRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const overlay = overlayRef.current;
    if (!map || !overlay || coordinates.length < 2) return;
    cancelAnimationFrame(frame.current);
    overlay.clearLayers();
    const line = coordinates.map(([lat, lng]) => L.latLng(lat, lng));
    L.polyline(line, { color: ink.route, weight: follow ? 14 : 8, opacity: 0.28, lineCap: "round", lineJoin: "round" }).addTo(overlay);
    const path = L.polyline(line, { color: ink.route, weight: follow ? 5 : 3, opacity: 1, lineCap: "round", lineJoin: "round" }).addTo(overlay);
    map.fitBounds(path.getBounds(), { padding: follow ? [48, 48] : [12, 12], maxZoom: follow ? 14 : 15 });
    const marker = L.circleMarker(line[0], {
      radius: follow ? 8 : 6,
      color: ink.ink,
      weight: 2,
      fillColor: ink.route,
      fillOpacity: 1,
    }).addTo(overlay);
    markerRef.current = marker;
    fromRef.current = null;
    map.dragging[follow ? "disable" : "enable"]();
  }, [coordKey, coordinates, follow, ink]);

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

  return <div ref={node} className={cn("h-full w-full bg-[#0E0F12]", className)} />;
}
