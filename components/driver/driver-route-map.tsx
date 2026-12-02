"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { carMotionKey, carProgress } from "@/lib/car-motion";
import { clearLeafletId, isMapAlive, safeMapCall } from "@/lib/map-guard";
import { tiles } from "@/lib/palette";

const EDGE_PAD = 28;

function pointAlong(line: L.LatLng[], t: number) {
  let total = 0;
  const lengths: number[] = [];
  for (let index = 1; index < line.length; index += 1) {
    const length = line[index - 1].distanceTo(line[index]);
    lengths.push(length);
    total += length;
  }
  let remain = Math.min(1, Math.max(0, t)) * total;
  for (let index = 0; index < lengths.length; index += 1) {
    if (remain <= lengths[index]) {
      const span = lengths[index] || 1;
      return L.latLng(
        line[index].lat + (line[index + 1].lat - line[index].lat) * (remain / span),
        line[index].lng + (line[index + 1].lng - line[index].lng) * (remain / span),
      );
    }
    remain -= lengths[index];
  }
  return line[line.length - 1];
}

export function DriverRouteMap({
  line,
  focus = null,
  className = "h-full w-full",
  fitPadBottom = 120,
  moving = false,
}: {
  line: [number, number][] | null;
  /** Parked driver, shown when there is no route yet. */
  focus?: { lat: number; lng: number } | null;
  className?: string;
  fitPadBottom?: number;
  moving?: boolean;
}) {
  const node = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const mountedRef = useRef(true);
  const boundsRef = useRef<L.LatLng[] | null>(null);
  const carRef = useRef<L.CircleMarker | null>(null);
  const motionRef = useRef(0);
  const padBottomRef = useRef(fitPadBottom);
  const lineKey = line?.map((point) => point.join(",")).join(";") ?? "";
  const focusKey = focus ? `${focus.lat},${focus.lng}` : "";

  useEffect(() => {
    padBottomRef.current = fitPadBottom;
  }, [fitPadBottom]);

  function fitRoute(map: L.Map) {
    if (!isMapAlive(map, mountedRef.current)) return;
    const bounds = boundsRef.current;
    if (!bounds || bounds.length < 2) return;
    const size = map.getSize();
    const bottom = Math.min(Math.max(EDGE_PAD, padBottomRef.current), Math.max(EDGE_PAD, Math.round(size.y * 0.5)));
    map.fitBounds(L.latLngBounds(bounds), {
      paddingTopLeft: [EDGE_PAD, EDGE_PAD],
      paddingBottomRight: [EDGE_PAD, bottom],
      maxZoom: 15,
    });
  }

  useEffect(() => {
    const element = node.current;
    if (!element) return;
    mountedRef.current = true;
    clearLeafletId(element);
    const map = L.map(element, {
      zoomControl: false,
      attributionControl: false,
      scrollWheelZoom: false,
      dragging: true,
    });
    map.setView([42.2808, -83.743], 13);
    L.tileLayer(tiles.dark, {
      maxZoom: 16,
      className: "map-tiles-dark",
    }).addTo(map);
    mapRef.current = map;
    const syncSize = () => {
      safeMapCall(map, mountedRef.current, (alive) => {
        alive.invalidateSize?.({ animate: false });
        fitRoute(alive as L.Map);
      });
    };
    const frame = requestAnimationFrame(syncSize);
    const late = window.setTimeout(syncSize, 120);
    window.addEventListener("resize", syncSize);
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(syncSize) : null;
    observer?.observe(element);
    return () => {
      mountedRef.current = false;
      cancelAnimationFrame(frame);
      window.clearTimeout(late);
      window.removeEventListener("resize", syncSize);
      observer?.disconnect();
      mapRef.current = null;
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
    if (!isMapAlive(map, mountedRef.current)) return;
    const drawn: L.Layer[] = [];
    const latLngs = (line ?? []).map(([lat, lng]) => L.latLng(lat, lng));
    boundsRef.current = latLngs.length >= 2 ? latLngs : null;
    let frame = 0;
    if (latLngs.length >= 2) {
      drawn.push(
        L.polyline(latLngs, {
          color: "#F5B544",
          weight: 12,
          opacity: 0.22,
          lineCap: "round",
          lineJoin: "round",
        }).addTo(map),
      );
      const path = L.polyline(latLngs, {
        color: "#F5B544",
        weight: 4,
        opacity: 1,
        lineCap: "round",
        lineJoin: "round",
      }).addTo(map);
      drawn.push(path);
      const car = L.circleMarker(latLngs[0], {
        radius: 6,
        color: "#000000",
        weight: 2,
        fillColor: "#F5B544",
        fillOpacity: 1,
      }).addTo(map);
      carRef.current = car;
      drawn.push(car);
      safeMapCall(map, mountedRef.current, (alive) => fitRoute(alive as L.Map));
      frame = requestAnimationFrame(() => {
        safeMapCall(map, mountedRef.current, (alive) => {
          alive.invalidateSize?.();
          fitRoute(alive as L.Map);
        });
      });
    } else if (focus) {
      const here = L.latLng(focus.lat, focus.lng);
      boundsRef.current = [here];
      drawn.push(
        L.circleMarker(here, {
          radius: 8,
          color: "#000000",
          weight: 2,
          fillColor: "#F5B544",
          fillOpacity: 1,
        }).addTo(map),
      );
      safeMapCall(map, mountedRef.current, (alive) => {
        const live = alive as L.Map;
        live.setView(here, 14);
        live.panBy([0, Math.round(padBottomRef.current / 3)], { animate: false });
      });
    }
    return () => {
      if (frame) cancelAnimationFrame(frame);
      for (const layer of drawn) {
        try {
          layer.remove();
        } catch {
          // Map may already be gone.
        }
      }
    };
  }, [line, lineKey, focus, focusKey, fitPadBottom]);

  useEffect(() => {
    cancelAnimationFrame(motionRef.current);
    if (!moving || !line || line.length < 2) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const key = carMotionKey(line);
    const latLngs = line.map(([lat, lng]) => L.latLng(lat, lng));
    const tick = (now: number) => {
      const dot = carRef.current;
      if (!mountedRef.current || !dot) return;
      if (!(dot as L.CircleMarker & { _map?: L.Map | null })._map) return;
      const t = carProgress(key, now, reduce);
      try {
        dot.setLatLng(pointAlong(latLngs, t));
      } catch {
        return;
      }
      if (t < 1) motionRef.current = requestAnimationFrame(tick);
    };
    motionRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(motionRef.current);
  }, [moving, line, lineKey]);

  return (
    <div className={`map-frame relative overflow-hidden bg-[#161618] ${className}`} data-testid="driver-route-map">
      <div ref={node} className="absolute inset-0" />
      <span className="map-credit">© Esri</span>
    </div>
  );
}
