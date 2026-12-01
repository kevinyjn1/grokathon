"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { tiles } from "@/lib/palette";

const EDGE_PAD = 28;

export function DriverRouteMap({
  line,
  className = "h-full w-full",
  fitPadBottom = 120,
}: {
  line: [number, number][] | null;
  className?: string;
  fitPadBottom?: number;
}) {
  const node = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const boundsRef = useRef<L.LatLng[] | null>(null);
  const padBottomRef = useRef(fitPadBottom);
  const lineKey = line?.map((point) => point.join(",")).join(";") ?? "";

  useEffect(() => {
    padBottomRef.current = fitPadBottom;
  }, [fitPadBottom]);

  function fitRoute(map: L.Map) {
    try {
      if (!(map.getContainer() as HTMLElement | null)?.isConnected) return;
      const bounds = boundsRef.current;
      if (!bounds || bounds.length < 2) return;
      map.fitBounds(L.latLngBounds(bounds), {
        paddingTopLeft: [EDGE_PAD, EDGE_PAD],
        paddingBottomRight: [EDGE_PAD, Math.max(EDGE_PAD, padBottomRef.current)],
        maxZoom: 15,
      });
    } catch {
      // Leaflet may be mid-teardown in demo iframes.
    }
  }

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
    L.tileLayer(tiles.dark, {
      attribution: "&copy; Esri, HERE, Garmin, OSM",
      maxZoom: 16,
      className: "map-tiles-dark",
    }).addTo(map);
    mapRef.current = map;
    const syncSize = () => {
      if (mapRef.current !== map) return;
      map.invalidateSize({ animate: false });
      fitRoute(map);
    };
    const frame = requestAnimationFrame(syncSize);
    const late = window.setTimeout(syncSize, 120);
    window.addEventListener("resize", syncSize);
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(syncSize) : null;
    observer?.observe(element);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(late);
      window.removeEventListener("resize", syncSize);
      observer?.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const drawn: L.Layer[] = [];
    const latLngs = (line ?? []).map(([lat, lng]) => L.latLng(lat, lng));
    boundsRef.current = latLngs.length >= 2 ? latLngs : null;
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
      drawn.push(
        L.circleMarker(latLngs[0], {
          radius: 6,
          color: "#000000",
          weight: 2,
          fillColor: "#F5B544",
          fillOpacity: 1,
        }).addTo(map),
      );
      fitRoute(map);
      const frame = requestAnimationFrame(() => {
        if (mapRef.current !== map) return;
        map.invalidateSize();
        fitRoute(map);
      });
      return () => {
        cancelAnimationFrame(frame);
        for (const layer of drawn) layer.remove();
      };
    }
    return () => {
      for (const layer of drawn) layer.remove();
    };
  }, [line, lineKey, fitPadBottom]);

  return (
    <div className={`relative overflow-hidden bg-[#0b0b0c] ${className}`} data-testid="driver-route-map">
      <div ref={node} className="absolute inset-0" />
    </div>
  );
}
