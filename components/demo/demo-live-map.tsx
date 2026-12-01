"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { tiles } from "@/lib/palette";

export function DemoLiveMap({
  polyline,
  moving,
}: {
  polyline: [number, number][];
  moving: boolean;
}) {
  const node = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layersRef = useRef<L.Layer[]>([]);
  const carRef = useRef<L.CircleMarker | null>(null);
  const rafRef = useRef<number | null>(null);
  const polyRef = useRef(polyline);
  polyRef.current = polyline;
  const key = polyline.map((point) => `${point[0].toFixed(5)},${point[1].toFixed(5)}`).join(";");

  useEffect(() => {
    const element = node.current;
    if (!element) return;
    const map = L.map(element, {
      zoomControl: false,
      attributionControl: false,
      scrollWheelZoom: false,
      dragging: false,
      doubleClickZoom: false,
      boxZoom: false,
      keyboard: false,
    });
    map.setView([42.29, -83.74], 12);
    L.tileLayer(tiles.dark, {
      maxZoom: 16,
      className: "map-tiles-dark",
    }).addTo(map);
    mapRef.current = map;
    const frame = requestAnimationFrame(() => {
      if (mapRef.current === map) map.invalidateSize();
    });
    return () => {
      cancelAnimationFrame(frame);
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
      layersRef.current = [];
      carRef.current = null;
      mapRef.current = null;
      try {
        map.remove();
      } catch {
        // Leaflet may already be torn down.
      }
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (rafRef.current != null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    for (const layer of layersRef.current) {
      try {
        map.removeLayer(layer);
      } catch {
        // ignore
      }
    }
    layersRef.current = [];
    carRef.current = null;

    const points = polyRef.current;
    const latLngs = points.map(([lat, lng]) => L.latLng(lat, lng));
    if (latLngs.length < 2) return;

    const glow = L.polyline(latLngs, {
      color: "#F5B544",
      weight: 10,
      opacity: 0.2,
      lineCap: "round",
      lineJoin: "round",
    }).addTo(map);
    const path = L.polyline(latLngs, {
      color: "#F5B544",
      weight: 3.5,
      opacity: 1,
      lineCap: "round",
      lineJoin: "round",
    }).addTo(map);
    const car = L.circleMarker(latLngs[0], {
      radius: 5,
      color: "#000000",
      weight: 2,
      fillColor: "#F5B544",
      fillOpacity: 1,
    }).addTo(map);
    layersRef.current = [glow, path, car];
    carRef.current = car;
    map.fitBounds(path.getBounds(), { padding: [18, 18], maxZoom: 13 });
    requestAnimationFrame(() => {
      if (mapRef.current === map) map.invalidateSize();
    });

    const reduce =
      typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!moving || reduce) return;

    const started = performance.now();
    const duration = 18000;
    const tick = (now: number) => {
      if (mapRef.current !== map || !carRef.current) return;
      const t = ((now - started) % duration) / duration;
      const index = Math.min(latLngs.length - 1, Math.floor(t * (latLngs.length - 1)));
      const next = Math.min(latLngs.length - 1, index + 1);
      const local = t * (latLngs.length - 1) - index;
      const a = latLngs[index];
      const b = latLngs[next];
      if (a && b) {
        try {
          carRef.current.setLatLng([a.lat + (b.lat - a.lat) * local, a.lng + (b.lng - a.lng) * local]);
        } catch {
          return;
        }
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);

    return () => {
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    };
  }, [key, moving]);

  return <div className="demo-live-map" ref={node} aria-hidden="true" />;
}
