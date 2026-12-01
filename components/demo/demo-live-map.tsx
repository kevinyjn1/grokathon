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
  const key = polyline.map((point) => `${point[0].toFixed(5)},${point[1].toFixed(5)}`).join(";");

  useEffect(() => {
    polyRef.current = polyline;
  }, [polyline]);

  useEffect(() => {
    const element = node.current;
    if (!element) return;

    // Strict Mode remounts quickly; clear any leftover Leaflet id first.
    const existingId = (element as HTMLDivElement & { _leaflet_id?: number })._leaflet_id;
    if (existingId != null) {
      const prior = mapRef.current;
      mapRef.current = null;
      try {
        prior?.remove();
      } catch {
        // ignore
      }
      delete (element as HTMLDivElement & { _leaflet_id?: number })._leaflet_id;
      element.innerHTML = "";
    }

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
      carRef.current = null;
      layersRef.current = [];
      if (mapRef.current === map) mapRef.current = null;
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

    let glow: L.Polyline;
    let path: L.Polyline;
    let car: L.CircleMarker;
    try {
      glow = L.polyline(latLngs, {
        color: "#F5B544",
        weight: 10,
        opacity: 0.2,
        lineCap: "round",
        lineJoin: "round",
      }).addTo(map);
      path = L.polyline(latLngs, {
        color: "#F5B544",
        weight: 3.5,
        opacity: 1,
        lineCap: "round",
        lineJoin: "round",
      }).addTo(map);
      car = L.circleMarker(latLngs[0], {
        radius: 5,
        color: "#000000",
        weight: 2,
        fillColor: "#F5B544",
        fillOpacity: 1,
      }).addTo(map);
    } catch {
      return;
    }
    layersRef.current = [glow, path, car];
    carRef.current = car;
    try {
      map.fitBounds(path.getBounds(), { padding: [28, 28], maxZoom: 13 });
    } catch {
      // ignore
    }
    requestAnimationFrame(() => {
      if (mapRef.current === map) {
        try {
          map.invalidateSize();
        } catch {
          // ignore
        }
      }
    });

    const reduce =
      typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!moving || reduce) return;

    const started = performance.now();
    const duration = 35000;
    const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
    const tick = (now: number) => {
      if (mapRef.current !== map || !carRef.current) return;
      const raw = Math.min(1, Math.max(0, (now - started) / duration));
      const t = easeInOut(raw);
      const index = Math.min(latLngs.length - 1, Math.floor(t * (latLngs.length - 1)));
      const next = Math.min(latLngs.length - 1, index + 1);
      const local = t * (latLngs.length - 1) - index;
      const a = latLngs[index];
      const b = latLngs[next];
      if (a && b) {
        try {
          if (!(carRef.current as L.CircleMarker & { _map?: L.Map | null })._map) return;
          carRef.current.setLatLng([a.lat + (b.lat - a.lat) * local, a.lng + (b.lng - a.lng) * local]);
        } catch {
          return;
        }
      }
      if (raw < 1) rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);

    return () => {
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    };
  }, [key, moving]);

  return <div className="demo-live-map" ref={node} aria-hidden="true" />;
}
