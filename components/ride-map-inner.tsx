"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "@/components/scenic-pin.css";
import { palette, tiles } from "@/lib/palette";

type Pin = { id: string; name: string; short?: string; lat: number; lng: number; blurb?: string; number?: number };
type AltLine = { id: string; line: [number, number][]; selected?: boolean };

function pinIcon(number: number) {
  return L.divIcon({
    className: "scenic-pin-wrap",
    html: `<div class="scenic-pin">${number}</div>`,
    iconSize: [22, 22],
    iconAnchor: [11, 11],
  });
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

export default function RideMapInner({
  line,
  stops,
  alts = [],
}: {
  line: [number, number][] | null;
  stops: Pin[];
  alts?: AltLine[];
}) {
  const node = useRef<HTMLDivElement>(null);
  const ink = palette.dark;
  const mapRef = useRef<L.Map | null>(null);
  const overlayRef = useRef<L.LayerGroup | null>(null);
  const motionRef = useRef(0);
  const lastLineKey = useRef("");
  const lineKey = line?.map((point) => point.join(",")).join(";") ?? "";
  const altKey = alts.map((item) => `${item.id}:${item.selected ? 1 : 0}:${item.line.length}`).join("|");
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
    L.tileLayer(tiles.dark, {
      attribution: "&copy; Esri, HERE, Garmin, OSM",
      maxZoom: 16,
      className: "map-tiles-dark",
    }).addTo(map);
    const overlay = L.layerGroup().addTo(map);
    mapRef.current = map;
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
      overlayRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const overlay = overlayRef.current;
    if (!map || !overlay) return;
    cancelAnimationFrame(motionRef.current);
    overlay.clearLayers();

    const bounds: L.LatLng[] = [];
    for (const alt of alts) {
      if (alt.selected) continue;
      const latLngs = alt.line.map(([lat, lng]) => L.latLng(lat, lng));
      if (latLngs.length < 2) continue;
      L.polyline(latLngs, {
        color: ink.mute,
        weight: 4,
        opacity: 0.85,
        lineCap: "round",
        lineJoin: "round",
      }).addTo(overlay);
      bounds.push(...latLngs);
    }

    const latLngs = (line ?? []).map(([lat, lng]) => L.latLng(lat, lng));
    const lineChanged = lineKey !== lastLineKey.current;
    lastLineKey.current = lineKey;

    if (latLngs.length >= 2) {
      L.polyline(latLngs, {
        color: ink.route,
        weight: 14,
        opacity: 0.22,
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
      bounds.push(...latLngs);
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const start = latLngs[0];
      const dot = start
        ? L.circleMarker(start, { radius: 6, color: "#000", weight: 2, fillColor: ink.route, fillOpacity: 1 }).addTo(overlay)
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
          shape.style.transition = "stroke-dashoffset 600ms cubic-bezier(0.23, 1, 0.32, 1)";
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
    }

    stops.forEach((stop, index) => {
      const number = stop.number ?? index + 1;
      L.marker([stop.lat, stop.lng], { icon: pinIcon(number) }).addTo(overlay);
      bounds.push(L.latLng(stop.lat, stop.lng));
    });

    if (bounds.length > 1) {
      map.fitBounds(L.latLngBounds(bounds), { padding: [40, 40], maxZoom: 14 });
    } else if (bounds.length === 1) {
      map.setView(bounds[0], 14);
    } else {
      map.setView([42.2808, -83.743], 13);
    }
  }, [ink, lineKey, altKey, stopKey, line, stops, alts]);

  return <div ref={node} className="absolute inset-0 bg-[#0b0b0c]" />;
}
