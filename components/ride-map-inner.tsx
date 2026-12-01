"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useResolvedTheme } from "@/components/theme";
import { getRoute } from "@/lib/catalog";
import { palette, tiles } from "@/lib/palette";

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

export default function RideMapInner({ routeId }: { routeId: string }) {
  const node = useRef<HTMLDivElement>(null);
  const theme = useResolvedTheme();
  const ink = palette[theme];

  useEffect(() => {
    const element = node.current;
    const route = getRoute(routeId);
    if (!element || !route || route.coordinates.length < 2) return;

    const map = L.map(element, {
      zoomControl: false,
      attributionControl: true,
      scrollWheelZoom: false,
      dragging: true,
    });
    L.tileLayer(tiles[theme], {
      attribution: "&copy; Esri, HERE, Garmin, OSM",
      maxZoom: 16,
    }).addTo(map);

    const line = route.coordinates.map(([lat, lng]) => L.latLng(lat, lng));
    L.polyline(line, {
      color: ink.route,
      weight: 14,
      opacity: 0.28,
      lineCap: "round",
      lineJoin: "round",
    }).addTo(map);
    const path = L.polyline(line, {
      color: ink.route,
      weight: 4,
      opacity: 1,
      lineCap: "round",
      lineJoin: "round",
    }).addTo(map);

    const start = line[0];
    const end = line[line.length - 1];
    if (start) {
      L.circleMarker(start, {
        radius: 6,
        color: ink.ink,
        weight: 2,
        fillColor: ink.route,
        fillOpacity: 1,
      }).addTo(map);
    }
    if (end && start && start.distanceTo(end) > 40) {
      L.circleMarker(end, {
        radius: 6,
        color: ink.route,
        weight: 2,
        fillColor: ink.canvas,
        fillOpacity: 1,
      }).addTo(map);
    }
    const dot = start
      ? L.circleMarker(start, {
          radius: 7,
          color: ink.canvas,
          weight: 2,
          fillColor: ink.route,
          fillOpacity: 1,
        }).addTo(map)
      : null;

    map.fitBounds(path.getBounds(), { padding: [36, 36], maxZoom: 15 });
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const fit = () => map.invalidateSize();
    const frame = requestAnimationFrame(() => {
      fit();
      const shape = path.getElement();
      if (!shape || !(shape instanceof SVGGeometryElement) || reduce) return;
      const length = shape.getTotalLength();
      if (!length) return;
      shape.style.strokeDasharray = `${length}`;
      shape.style.strokeDashoffset = `${length}`;
      shape.style.transition = "stroke-dashoffset 1.4s ease";
      requestAnimationFrame(() => {
        shape.style.strokeDashoffset = "0";
      });
    });
    let motion = 0;
    const started = performance.now();
    const tick = (now: number) => {
      if (!dot) return;
      const progress = ((now - started) % 16000) / 16000;
      dot.setLatLng(pointAlong(line, progress));
      motion = requestAnimationFrame(tick);
    };
    if (!reduce) motion = requestAnimationFrame(tick);
    window.addEventListener("resize", fit);

    return () => {
      cancelAnimationFrame(frame);
      cancelAnimationFrame(motion);
      window.removeEventListener("resize", fit);
      map.remove();
    };
  }, [ink, routeId, theme]);

  return <div ref={node} className="absolute inset-0" />;
}
