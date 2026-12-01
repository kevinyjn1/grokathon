"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "@/components/scenic-pin.css";
import { useResolvedTheme } from "@/components/theme";
import { palette, tiles } from "@/lib/palette";

type Pin = { id: string; name: string; short?: string; lat: number; lng: number; blurb?: string };

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char);
}

function pointAlong(line: L.LatLng[], t: number) {
  let total = 0;
  const lengths: number[] = [];
  for (let index = 1; index < line.length; index += 1) {
    const length = line[index - 1].distanceTo(line[index]);
    lengths.push(length);
    total += length;
  }
  let remain = Math.min(1, Math.max(0, t)) * total;
  for (let index = 1; index < line.length; index += 1) {
    const length = lengths[index - 1] ?? 0;
    if (remain <= length || index === line.length - 1) {
      const share = length === 0 ? 0 : remain / length;
      const start = line[index - 1];
      const end = line[index];
      return L.latLng(start.lat + (end.lat - start.lat) * share, start.lng + (end.lng - start.lng) * share);
    }
    remain -= length;
  }
  return line[line.length - 1];
}

function pinIcon(label: string, leaving = false) {
  return L.divIcon({
    className: "scenic-pin-wrap",
    html: `<div class="${leaving ? "scenic-pin-out" : "scenic-pin"}"></div><div class="scenic-label">${escapeHtml(label)}</div>`,
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  });
}

export default function RideMapInner({ line, stops }: { line: [number, number][] | null; stops: Pin[] }) {
  const node = useRef<HTMLDivElement>(null);
  const theme = useResolvedTheme();
  const mapTheme = "dark";
  const ink = palette[mapTheme];
  const mapRef = useRef<L.Map | null>(null);
  const tileRef = useRef<L.TileLayer | null>(null);
  const overlayRef = useRef<L.LayerGroup | null>(null);
  const motionRef = useRef(0);
  const lastLineKey = useRef("");
  const lineKey = line?.map((point) => point.join(",")).join(";") ?? "";
  const stopKey = stops.map((stop) => `${stop.id}:${stop.lat}:${stop.lng}`).join("|");

  useEffect(() => {
    const element = node.current;
    if (!element || mapRef.current) return;
    const map = L.map(element, {
      zoomControl: false,
      attributionControl: true,
      scrollWheelZoom: false,
      dragging: true,
    });
    map.setView([42.2808, -83.743], 13);
    const tile = L.tileLayer(tiles.dark, {
      attribution: "&copy; Esri, HERE, Garmin, OSM",
      maxZoom: 16,
      className: "map-tiles-dark",
    }).addTo(map);
    const overlay = L.layerGroup().addTo(map);
    mapRef.current = map;
    tileRef.current = tile;
    overlayRef.current = overlay;
    const frame = requestAnimationFrame(() => map.invalidateSize());
    const fit = () => map.invalidateSize();
    window.addEventListener("resize", fit);
    return () => {
      cancelAnimationFrame(frame);
      cancelAnimationFrame(motionRef.current);
      window.removeEventListener("resize", fit);
      map.remove();
      mapRef.current = null;
      tileRef.current = null;
      overlayRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const overlay = overlayRef.current;
    if (!map || !overlay) return;
    cancelAnimationFrame(motionRef.current);
    overlay.clearLayers();

    const latLngs = (line ?? []).map(([lat, lng]) => L.latLng(lat, lng));
    const lineChanged = lineKey !== lastLineKey.current;
    lastLineKey.current = lineKey;

    if (latLngs.length >= 2) {
      L.polyline(latLngs, {
        color: ink.route,
        weight: 14,
        opacity: 0.28,
        lineCap: "round",
        lineJoin: "round",
      }).addTo(overlay);
      const path = L.polyline(latLngs, {
        color: ink.route,
        weight: 4,
        opacity: 1,
        lineCap: "round",
        lineJoin: "round",
      }).addTo(overlay);
      const start = latLngs[0];
      const end = latLngs[latLngs.length - 1];
      if (start) {
        L.circleMarker(start, { radius: 6, color: ink.ink, weight: 2, fillColor: ink.route, fillOpacity: 1 }).addTo(overlay);
      }
      if (end && start && start.distanceTo(end) > 40) {
        L.circleMarker(end, { radius: 6, color: ink.route, weight: 2, fillColor: ink.canvas, fillOpacity: 1 }).addTo(overlay);
      }
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const dot = start
        ? L.circleMarker(start, { radius: 7, color: ink.canvas, weight: 2, fillColor: ink.route, fillOpacity: 1 }).addTo(overlay)
        : null;
      if (lineChanged) {
        requestAnimationFrame(() => {
          map.invalidateSize();
          const shape = path.getElement();
          if (!shape || !(shape instanceof SVGGeometryElement) || reduce) return;
          const length = shape.getTotalLength();
          if (!length) return;
          shape.style.strokeDasharray = `${length}`;
          shape.style.strokeDashoffset = `${length}`;
          shape.style.transition = "stroke-dashoffset 700ms cubic-bezier(0.22, 1, 0.36, 1)";
          requestAnimationFrame(() => {
            shape.style.strokeDashoffset = "0";
          });
        });
      } else {
        requestAnimationFrame(() => map.invalidateSize());
      }
      const started = performance.now();
      const tick = (now: number) => {
        if (!dot || mapRef.current !== map) return;
        dot.setLatLng(pointAlong(latLngs, ((now - started) % 16000) / 16000));
        motionRef.current = requestAnimationFrame(tick);
      };
      if (!reduce && dot) motionRef.current = requestAnimationFrame(tick);
      for (const stop of stops) {
        const marker = L.marker([stop.lat, stop.lng], { icon: pinIcon(stop.short || stop.name) }).addTo(overlay);
        marker.bindTooltip(stop.blurb ? `${stop.name}. ${stop.blurb}` : stop.name, { direction: "top", offset: [0, -8] });
      }
      if (lineChanged) map.fitBounds(path.getBounds(), { padding: [36, 36], maxZoom: 15 });
      return;
    }

    const group: L.LatLng[] = [...latLngs];
    for (const stop of stops) {
      const marker = L.marker([stop.lat, stop.lng], { icon: pinIcon(stop.short || stop.name) }).addTo(overlay);
      marker.bindTooltip(stop.blurb ? `${stop.name}. ${stop.blurb}` : stop.name, { direction: "top", offset: [0, -8] });
      group.push(marker.getLatLng());
    }
    if (latLngs.length < 2 && group.length === 1) map.setView(group[0], 14);
    else if (latLngs.length < 2 && group.length > 1) map.fitBounds(L.latLngBounds(group), { padding: [36, 36], maxZoom: 14 });
    else if (latLngs.length < 2) map.setView([42.2808, -83.743], 13);
  }, [ink, lineKey, stopKey, line, stops, theme]);

  return <div ref={node} className="absolute inset-0 bg-[#0E0F12]" />;
}
