"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { clearLeafletId, isMapAlive, safeMapCall } from "@/lib/map-guard";
import { palette, tiles } from "@/lib/palette";
import type { LatLng } from "@/lib/route-path";
import { cn } from "@/lib/utils";

export function LeafletStage({
  coordinates,
  focus,
  glideMs,
  follow,
  mark = null,
  className,
}: {
  coordinates: [number, number][];
  focus: LatLng | null;
  glideMs: number;
  follow: boolean;
  mark?: { lat: number; lng: number; caption: string } | null;
  className?: string;
}) {
  const node = useRef<HTMLDivElement>(null);
  const ink = palette.dark;
  const mapRef = useRef<L.Map | null>(null);
  const mountedRef = useRef(true);
  const markerRef = useRef<L.CircleMarker | null>(null);
  const overlayRef = useRef<L.LayerGroup | null>(null);
  const markLayer = useRef<L.LayerGroup | null>(null);
  const frame = useRef(0);
  const fromRef = useRef<LatLng | null>(null);
  const coordKey = coordinates.map((point) => point.join(",")).join(";");

  useEffect(() => {
    const element = node.current;
    if (!element || mapRef.current) return;
    mountedRef.current = true;
    clearLeafletId(element);
    const map = L.map(element, {
      zoomControl: false,
      attributionControl: false,
      scrollWheelZoom: false,
      dragging: true,
    });
    map.setView([42.2808, -83.743], 13);
    L.tileLayer(tiles.dark, { maxZoom: 16, className: "map-tiles-dark" }).addTo(map);
    const overlay = L.layerGroup().addTo(map);
    const marks = L.layerGroup().addTo(map);
    mapRef.current = map;
    overlayRef.current = overlay;
    markLayer.current = marks;
    const fit = () => {
      safeMapCall(map, mountedRef.current, (alive) => alive.invalidateSize?.());
    };
    const raf = requestAnimationFrame(fit);
    const later = window.setTimeout(fit, 150);
    window.addEventListener("resize", fit);
    return () => {
      mountedRef.current = false;
      cancelAnimationFrame(raf);
      cancelAnimationFrame(frame.current);
      window.clearTimeout(later);
      window.removeEventListener("resize", fit);
      mapRef.current = null;
      markerRef.current = null;
      overlayRef.current = null;
      markLayer.current = null;
      try {
        map.remove();
      } catch {
        // Already torn down.
      }
      clearLeafletId(element);
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const overlay = overlayRef.current;
    if (!isMapAlive(map, mountedRef.current) || !overlay || coordinates.length < 2) return;
    cancelAnimationFrame(frame.current);
    overlay.clearLayers();
    const line = coordinates.map(([lat, lng]) => L.latLng(lat, lng));
    L.polyline(line, { color: ink.route, weight: follow ? 14 : 8, opacity: 0.28, lineCap: "round", lineJoin: "round" }).addTo(overlay);
    const path = L.polyline(line, { color: ink.route, weight: follow ? 5 : 3, opacity: 1, lineCap: "round", lineJoin: "round" }).addTo(overlay);
    safeMapCall(map, mountedRef.current, (alive) => {
      (alive as L.Map).fitBounds(path.getBounds(), { padding: follow ? [48, 48] : [12, 12], maxZoom: follow ? 14 : 15 });
    });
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
    const layer = markLayer.current;
    if (!layer) return;
    layer.clearLayers();
    if (!mark) return;
    const caption = mark.caption
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
    const icon = L.divIcon({
      className: "moment-pin-icon",
      iconSize: [22, 22],
      iconAnchor: [11, 11],
      html: `<div class="moment-pin" data-testid="moment-ring"><span class="moment-pin-pulse"></span><span class="moment-pin-dot"></span><span class="moment-pin-caption" data-testid="moment-caption">${caption}</span></div>`,
    });
    L.marker([mark.lat, mark.lng], { icon, interactive: false, keyboard: false }).addTo(layer);
  }, [mark]);

  useEffect(() => {
    const map = mapRef.current;
    const marker = markerRef.current;
    if (!isMapAlive(map, mountedRef.current) || !marker || !focus) return;
    const start = fromRef.current ?? focus;
    fromRef.current = focus;
    cancelAnimationFrame(frame.current);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!glideMs || reduce || (start.lat === focus.lat && start.lng === focus.lng)) {
      try {
        marker.setLatLng([focus.lat, focus.lng]);
        if (follow) {
          safeMapCall(map, mountedRef.current, (alive) => {
            (alive as L.Map).panTo([focus.lat, focus.lng], { animate: false });
          });
        }
      } catch {
        return;
      }
      return;
    }
    const began = performance.now();
    const tick = (now: number) => {
      if (!mountedRef.current || !isMapAlive(map, true)) return;
      const t = Math.min(1, (now - began) / glideMs);
      const lat = start.lat + (focus.lat - start.lat) * t;
      const lng = start.lng + (focus.lng - start.lng) * t;
      try {
        marker.setLatLng([lat, lng]);
        if (follow) map.panTo([lat, lng], { animate: false });
      } catch {
        return;
      }
      if (t < 1) frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
  }, [focus, follow, glideMs]);

  return (
    <div
      className={cn("map-frame relative h-full w-full", className)}
      style={{ ["--map-credit-bottom" as string]: "88px" }}
    >
      <div ref={node} className="absolute inset-0 bg-[#161618]" />
      <span className="map-credit">© Esri</span>
    </div>
  );
}
