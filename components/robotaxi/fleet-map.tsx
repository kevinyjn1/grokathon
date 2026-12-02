"use client";

import { useEffect, useMemo, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { getFleetRoute, type FleetCar } from "@/lib/fleet-sim";
import { clearLeafletId, isMapAlive, safeMapCall } from "@/lib/map-guard";
import { tiles } from "@/lib/palette";

function carIcon(number: number, selected: boolean) {
  const fill = selected ? "#F5B544" : "#ffffff";
  const ink = "#000000";
  return L.divIcon({
    className: "",
    html: `<div style="width:22px;height:22px;border-radius:999px;background:${fill};color:${ink};font:600 11px/22px ui-sans-serif,system-ui,sans-serif;text-align:center;border:2px solid #000">${number}</div>`,
    iconSize: [22, 22],
    iconAnchor: [11, 11],
  });
}

export function FleetMap({
  cars,
  selectedId,
  onSelect,
  className = "h-full w-full",
}: {
  cars: FleetCar[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  className?: string;
}) {
  const node = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const mountedRef = useRef(true);
  const markersRef = useRef<Map<string, L.Marker>>(new Map());
  const linesRef = useRef<L.Polyline[]>([]);
  const routeKey = useMemo(() => cars.map((car) => `${car.id}:${car.routeId}`).join("|"), [cars]);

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
    map.setView([42.285, -83.74], 13);
    L.tileLayer(tiles.dark, {
      maxZoom: 16,
      className: "map-tiles-dark",
    }).addTo(map);
    mapRef.current = map;
    const frame = requestAnimationFrame(() => {
      safeMapCall(map, mountedRef.current, (alive) => alive.invalidateSize?.());
    });
    return () => {
      mountedRef.current = false;
      cancelAnimationFrame(frame);
      markersRef.current.clear();
      linesRef.current = [];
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
    for (const line of linesRef.current) {
      try {
        line.remove();
      } catch {
        // ignore
      }
    }
    linesRef.current = [];
    const bounds: L.LatLngExpression[] = [];
    for (const car of cars) {
      const route = getFleetRoute(car.routeId);
      if (!route) continue;
      const poly = L.polyline(route.polyline, {
        color: car.id === selectedId ? "#F5B544" : "#6e6e73",
        weight: car.id === selectedId ? 5 : 3,
        opacity: car.id === selectedId ? 1 : 0.75,
        lineCap: "round",
        lineJoin: "round",
      }).addTo(map);
      linesRef.current.push(poly);
      for (const point of route.polyline) bounds.push(point);
    }
    if (bounds.length > 1) {
      safeMapCall(map, mountedRef.current, (alive) => {
        (alive as L.Map).fitBounds(L.latLngBounds(bounds), { padding: [28, 28], maxZoom: 14 });
      });
    }
  }, [cars, routeKey, selectedId]);

  useEffect(() => {
    const map = mapRef.current;
    if (!isMapAlive(map, mountedRef.current)) return;
    const seen = new Set<string>();
    cars.forEach((car, index) => {
      seen.add(car.id);
      const existing = markersRef.current.get(car.id);
      const icon = carIcon(index + 1, car.id === selectedId);
      if (existing) {
        existing.setLatLng(car.position);
        existing.setIcon(icon);
      } else {
        const marker = L.marker(car.position, { icon, riseOnHover: true }).addTo(map);
        marker.on("click", () => onSelect(car.id));
        markersRef.current.set(car.id, marker);
      }
    });
    for (const [id, marker] of markersRef.current) {
      if (seen.has(id)) continue;
      marker.remove();
      markersRef.current.delete(id);
    }
  }, [cars, onSelect, selectedId]);

  return (
    <div className={`map-frame relative bg-[#161618] ${className}`} data-testid="fleet-map">
      <div ref={node} className="absolute inset-0" />
      <span className="map-credit">© Esri</span>
    </div>
  );
}
