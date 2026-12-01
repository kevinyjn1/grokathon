"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { getRoute } from "@/lib/catalog";

export default function RideMapInner({ routeId }: { routeId: string }) {
  const node = useRef<HTMLDivElement>(null);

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
    L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}",
      {
        attribution: "&copy; Esri, HERE, Garmin, OSM",
        maxZoom: 16,
      },
    ).addTo(map);

    const line = route.coordinates.map(([lat, lng]) => L.latLng(lat, lng));
    const path = L.polyline(line, {
      color: "#FFCB05",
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
        color: "#1A1406",
        weight: 2,
        fillColor: "#FFCB05",
        fillOpacity: 1,
      }).addTo(map);
    }
    if (end && start && start.distanceTo(end) > 40) {
      L.circleMarker(end, {
        radius: 6,
        color: "#FFCB05",
        weight: 2,
        fillColor: "#101114",
        fillOpacity: 1,
      }).addTo(map);
    }

    map.fitBounds(path.getBounds(), { padding: [36, 36], maxZoom: 15 });
    const fit = () => map.invalidateSize();
    const frame = requestAnimationFrame(fit);
    window.addEventListener("resize", fit);

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", fit);
      map.remove();
    };
  }, [routeId]);

  return <div ref={node} className="absolute inset-0" />;
}
