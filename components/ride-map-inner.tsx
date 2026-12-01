"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { MapProps } from "@/lib/types";

export default function RideMapInner({
  scenic,
  fast,
  waypoints,
  landmarks,
  activeId,
  focus,
  showWaypoints,
  interactive = true,
  className,
}: MapProps) {
  const node = useRef<HTMLDivElement>(null);
  const signature = JSON.stringify({ scenic, fast, waypoints, landmarks, activeId, focus, showWaypoints, interactive });

  useEffect(() => {
    const element = node.current;
    if (!element) return;
    const scenicLine = scenic.map(([lat, lng]) => L.latLng(lat, lng));
    const fastLine = fast.map(([lat, lng]) => L.latLng(lat, lng));
    const map = L.map(element, {
      zoomControl: interactive,
      scrollWheelZoom: false,
      dragging: interactive,
      attributionControl: true,
    });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(map);

    if (fastLine.length > 1) {
      L.polyline(fastLine, {
        color: "#8d7b6b",
        weight: 3,
        opacity: 0.9,
        dashArray: "1 10",
        lineCap: "round",
      }).addTo(map);
    }
    if (scenicLine.length > 1) {
      L.polyline(scenicLine, { color: "#f0a202", weight: 12, opacity: 0.22 }).addTo(map);
      L.polyline(scenicLine, { color: "#ffd78a", weight: 4.5, opacity: 0.95 }).addTo(map);
    }
    if (scenicLine[0]) {
      L.circleMarker(scenicLine[0], {
        radius: 6,
        color: "#1a120c",
        weight: 2,
        fillColor: "#f0a202",
        fillOpacity: 1,
      }).addTo(map);
    }
    const end = scenicLine[scenicLine.length - 1];
    if (end && scenicLine[0] && scenicLine[0].distanceTo(end) > 80) {
      L.circleMarker(end, {
        radius: 5,
        color: "#ffd78a",
        weight: 2,
        fillColor: "#1a120c",
        fillOpacity: 1,
      }).addTo(map);
    }
    if (showWaypoints && waypoints) {
      waypoints.forEach((waypoint, index) => {
        const icon = L.divIcon({
          className: "lumen-wp",
          html: `<span>${index + 1}</span>`,
          iconSize: [22, 22],
          iconAnchor: [11, 11],
        });
        L.marker([waypoint.lat, waypoint.lng], { icon, keyboard: false })
          .bindTooltip(waypoint.instruction, { direction: "top", opacity: 1 })
          .addTo(map);
      });
    }
    landmarks?.forEach((landmark) => {
      const active = landmark.id === activeId;
      const icon = L.divIcon({
        className: "lumen-pin",
        html: `<span class="${active ? "is-active" : ""}"></span>`,
        iconSize: [16, 16],
        iconAnchor: [8, 8],
      });
      const marker = L.marker([landmark.lat, landmark.lng], { icon, keyboard: true, zIndexOffset: active ? 800 : 0 });
      marker.bindPopup(
        `<strong>${landmark.name}</strong>${landmark.tip ? `<p>${landmark.tip}</p>` : ""}`,
      );
      marker.addTo(map);
      if (active) marker.openPopup();
    });

    if (focus) {
      map.setView([focus.lat, focus.lng], 15);
    } else {
      const bounds = L.latLngBounds([...scenicLine, ...fastLine]);
      if (bounds.isValid()) map.fitBounds(bounds, { padding: [28, 28] });
    }
    const refresh = () => map.invalidateSize();
    const timer = window.setTimeout(refresh, 80);
    window.addEventListener("resize", refresh);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("resize", refresh);
      map.remove();
    };
  }, [signature, scenic, fast, waypoints, landmarks, activeId, focus, showWaypoints, interactive]);

  return <div ref={node} className={`lumen-map ${className ?? "h-full w-full"}`} />;
}
