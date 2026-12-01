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
  const ink = palette[theme];
  const mapRef = useRef<L.Map | null>(null);
  const lineKey = line?.map((point) => point.join(",")).join(";") ?? "";
  const stopKey = stops.map((stop) => `${stop.id}:${stop.lat}:${stop.lng}`).join("|");

  useEffect(() => {
    const element = node.current;
    if (!element) return;
    const map = L.map(element, {
      zoomControl: false,
      attributionControl: true,
      scrollWheelZoom: false,
      dragging: true,
    });
    map.setView([42.2808, -83.743], 13);
    mapRef.current = map;
    const frame = requestAnimationFrame(() => map.invalidateSize());
    const fit = () => map.invalidateSize();
    window.addEventListener("resize", fit);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", fit);
      map.remove();
      mapRef.current = null;
    };
  }, [theme]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const alive = () => mapRef.current === map;
    const tile = L.tileLayer(tiles[theme], {
      attribution: "&copy; Esri, HERE, Garmin, OSM",
      maxZoom: 16,
    }).addTo(map);
    const drawn: L.Layer[] = [];
    const latLngs = (line ?? []).map(([lat, lng]) => L.latLng(lat, lng));
    let motion = 0;
    if (latLngs.length >= 2) {
      drawn.push(
        L.polyline(latLngs, {
          color: ink.route,
          weight: 14,
          opacity: 0.28,
          lineCap: "round",
          lineJoin: "round",
        }).addTo(map),
      );
      const path = L.polyline(latLngs, {
        color: ink.route,
        weight: 4,
        opacity: 1,
        lineCap: "round",
        lineJoin: "round",
      }).addTo(map);
      drawn.push(path);
      const start = latLngs[0];
      const end = latLngs[latLngs.length - 1];
      if (start) {
        drawn.push(
          L.circleMarker(start, { radius: 6, color: ink.ink, weight: 2, fillColor: ink.route, fillOpacity: 1 }).addTo(map),
        );
      }
      if (end && start && start.distanceTo(end) > 40) {
        drawn.push(
          L.circleMarker(end, { radius: 6, color: ink.route, weight: 2, fillColor: ink.canvas, fillOpacity: 1 }).addTo(map),
        );
      }
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const dot = start
        ? L.circleMarker(start, { radius: 7, color: ink.canvas, weight: 2, fillColor: ink.route, fillOpacity: 1 }).addTo(map)
        : null;
      if (dot) drawn.push(dot);
      const frame = requestAnimationFrame(() => {
        if (!alive()) return;
        map.invalidateSize();
        const shape = path.getElement();
        if (!shape || !(shape instanceof SVGGeometryElement) || reduce) return;
        const length = shape.getTotalLength();
        if (!length) return;
        shape.style.strokeDasharray = `${length}`;
        shape.style.strokeDashoffset = `${length}`;
        shape.style.transition = "stroke-dashoffset 1.2s ease";
        requestAnimationFrame(() => {
          shape.style.strokeDashoffset = "0";
        });
      });
      const started = performance.now();
      const tick = (now: number) => {
        if (!dot || !alive()) return;
        dot.setLatLng(pointAlong(latLngs, ((now - started) % 16000) / 16000));
        motion = requestAnimationFrame(tick);
      };
      if (!reduce && dot) motion = requestAnimationFrame(tick);
      for (const stop of stops) {
        const marker = L.marker([stop.lat, stop.lng], { icon: pinIcon(stop.short || stop.name) }).addTo(map);
        marker.bindTooltip(stop.blurb ? `${stop.name}. ${stop.blurb}` : stop.name, { direction: "top", offset: [0, -8] });
        drawn.push(marker);
      }
      map.fitBounds(path.getBounds(), { padding: [36, 36], maxZoom: 15 });
      return () => {
        cancelAnimationFrame(frame);
        cancelAnimationFrame(motion);
        tile.remove();
        for (const layer of drawn) layer.remove();
      };
    }

    const group: L.LatLng[] = [...latLngs];
    for (const stop of stops) {
      const marker = L.marker([stop.lat, stop.lng], { icon: pinIcon(stop.short || stop.name) }).addTo(map);
      marker.bindTooltip(stop.blurb ? `${stop.name}. ${stop.blurb}` : stop.name, { direction: "top", offset: [0, -8] });
      drawn.push(marker);
      group.push(marker.getLatLng());
    }
    if (latLngs.length < 2 && group.length === 1) map.setView(group[0], 14);
    else if (latLngs.length < 2 && group.length > 1) map.fitBounds(L.latLngBounds(group), { padding: [36, 36], maxZoom: 14 });
    else if (latLngs.length < 2) map.setView([42.2808, -83.743], 13);

    return () => {
      tile.remove();
      for (const layer of drawn) layer.remove();
    };
  }, [ink, lineKey, stopKey, theme, line, stops]);

  return <div ref={node} className="absolute inset-0" />;
}
