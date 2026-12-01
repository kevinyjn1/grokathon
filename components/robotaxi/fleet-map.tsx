"use client";

import { useEffect, useMemo, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { getFleetRoute, type FleetCar } from "@/lib/fleet-sim";
import { tiles } from "@/lib/palette";

function carIcon(label: string, selected: boolean) {
  const fill = selected ? "#C9A24A" : "#F3F0E8";
  const ink = selected ? "#171A20" : "#0E0F12";
  return L.divIcon({
    className: "",
    html: `<div style="display:flex;flex-direction:column;align-items:center;gap:4px">
      <div style="min-width:44px;height:28px;padding:0 8px;border-radius:8px;background:${fill};color:${ink};font:500 12px/28px ui-sans-serif,system-ui,sans-serif;text-align:center">${label}</div>
      <div style="width:10px;height:10px;border-radius:999px;background:${fill};border:2px solid #0E0F12"></div>
    </div>`,
    iconSize: [56, 44],
    iconAnchor: [28, 40],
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
  const markersRef = useRef<Map<string, L.Marker>>(new Map());
  const linesRef = useRef<L.Polyline[]>([]);
  const routeKey = useMemo(() => cars.map((car) => `${car.id}:${car.routeId}`).join("|"), [cars]);

  useEffect(() => {
    const element = node.current;
    if (!element) return;
    const map = L.map(element, {
      zoomControl: false,
      attributionControl: true,
      scrollWheelZoom: false,
      dragging: true,
    });
    map.setView([42.285, -83.74], 13);
    L.tileLayer(tiles.dark, {
      attribution: "&copy; Esri, HERE, Garmin, OSM",
      maxZoom: 16,
    }).addTo(map);
    mapRef.current = map;
    const frame = requestAnimationFrame(() => map.invalidateSize());
    return () => {
      cancelAnimationFrame(frame);
      markersRef.current.clear();
      linesRef.current = [];
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    for (const line of linesRef.current) line.remove();
    linesRef.current = [];
    const bounds: L.LatLngExpression[] = [];
    for (const car of cars) {
      const route = getFleetRoute(car.routeId);
      if (!route) continue;
      const poly = L.polyline(route.polyline, {
        color: car.id === selectedId ? "#C9A24A" : "#D4B45A",
        weight: car.id === selectedId ? 5 : 3,
        opacity: car.id === selectedId ? 1 : 0.7,
        lineCap: "round",
        lineJoin: "round",
      }).addTo(map);
      linesRef.current.push(poly);
      for (const point of route.polyline) bounds.push(point);
    }
    if (bounds.length > 1) {
      map.fitBounds(L.latLngBounds(bounds), { padding: [28, 28], maxZoom: 14 });
    }
  }, [cars, routeKey, selectedId]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const seen = new Set<string>();
    for (const car of cars) {
      seen.add(car.id);
      const existing = markersRef.current.get(car.id);
      const icon = carIcon(car.label, car.id === selectedId);
      if (existing) {
        existing.setLatLng(car.position);
        existing.setIcon(icon);
      } else {
        const marker = L.marker(car.position, { icon, riseOnHover: true }).addTo(map);
        marker.on("click", () => onSelect(car.id));
        markersRef.current.set(car.id, marker);
      }
    }
    for (const [id, marker] of markersRef.current) {
      if (seen.has(id)) continue;
      marker.remove();
      markersRef.current.delete(id);
    }
  }, [cars, onSelect, selectedId]);

  return (
    <div className={`relative ${className}`} data-testid="fleet-map">
      <div ref={node} className="absolute inset-0" />
    </div>
  );
}
