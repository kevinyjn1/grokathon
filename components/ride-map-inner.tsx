"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "@/components/scenic-pin.css";
import { clearLeafletId, isMapAlive, safeMapCall } from "@/lib/map-guard";
import { palette, tiles } from "@/lib/palette";
import { CAR_TRIP_MS } from "@/lib/ride-eta";

type Pin = { id: string; name: string; short?: string; lat: number; lng: number; blurb?: string; number?: number };
type AltLine = { id: string; line: [number, number][]; selected?: boolean };

/** Fixed start times so polling / re-renders never reset the car. */
const motionStarts = new Map<string, number>();
const MOTION_MS = CAR_TRIP_MS;
const EDGE_PAD = 28;

function easeInOut(t: number) {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

function pinIcon(label: string) {
  return L.divIcon({
    className: "scenic-pin-wrap",
    html: `<div class="scenic-pin">${label}</div>`,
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

/** Cluster pins that would overlap in screen space, or spread them with pixel offsets. */
function placePins(map: L.Map, stops: Pin[]) {
  if (stops.length === 0) return [] as { stop: Pin; latlng: L.LatLng; label: string }[];
  const projected = stops.map((stop, index) => ({
    stop,
    number: stop.number ?? index + 1,
    point: map.latLngToLayerPoint(L.latLng(stop.lat, stop.lng)),
  }));

  const clusters: { members: typeof projected; point: L.Point }[] = [];
  const THRESHOLD = 28;
  for (const item of projected) {
    const hit = clusters.find((cluster) => cluster.point.distanceTo(item.point) < THRESHOLD);
    if (hit) {
      hit.members.push(item);
      const sum = hit.members.reduce(
        (acc, member) => ({ x: acc.x + member.point.x, y: acc.y + member.point.y }),
        { x: 0, y: 0 },
      );
      hit.point = L.point(sum.x / hit.members.length, sum.y / hit.members.length);
    } else {
      clusters.push({ members: [item], point: item.point });
    }
  }

  const placed: { stop: Pin; latlng: L.LatLng; label: string }[] = [];
  for (const cluster of clusters) {
    if (cluster.members.length === 1) {
      const only = cluster.members[0];
      placed.push({
        stop: only.stop,
        latlng: L.latLng(only.stop.lat, only.stop.lng),
        label: String(only.number),
      });
      continue;
    }
    // Always spread close pins — never blob into a "1–3" chip on the map.
    const radius = 20 + Math.max(0, cluster.members.length - 2) * 6;
    cluster.members.forEach((member, index) => {
      const angle = (Math.PI * 2 * index) / cluster.members.length - Math.PI / 2;
      const offset = L.point(
        cluster.point.x + Math.cos(angle) * radius,
        cluster.point.y + Math.sin(angle) * radius,
      );
      placed.push({
        stop: member.stop,
        latlng: map.layerPointToLatLng(offset),
        label: String(member.number),
      });
    });
  }
  return placed;
}

export default function RideMapInner({
  line,
  stops,
  alts = [],
  fitPadBottom = 40,
  moving = true,
}: {
  line: [number, number][] | null;
  stops: Pin[];
  alts?: AltLine[];
  /** Extra bottom padding so the route stays above a bottom sheet overlay. */
  fitPadBottom?: number;
  moving?: boolean;
}) {
  const node = useRef<HTMLDivElement>(null);
  const ink = palette.dark;
  const mapRef = useRef<L.Map | null>(null);
  const overlayRef = useRef<L.LayerGroup | null>(null);
  const carRef = useRef<L.CircleMarker | null>(null);
  const motionRef = useRef(0);
  const mountedRef = useRef(true);
  const latLngsRef = useRef<L.LatLng[]>([]);
  const boundsRef = useRef<L.LatLng[]>([]);
  const padBottomRef = useRef(fitPadBottom);
  const lastLineKey = useRef("");
  const lineKey = line?.map((point) => point.join(",")).join(";") ?? "";
  const altKey = alts.map((item) => `${item.id}:${item.selected ? 1 : 0}:${item.line.length}`).join("|");
  const stopKey = stops.map((stop) => `${stop.id}:${stop.lat}:${stop.lng}`).join("|");

  useEffect(() => {
    padBottomRef.current = fitPadBottom;
  }, [fitPadBottom]);

  function fitRoute(map: L.Map) {
    if (!isMapAlive(map, mountedRef.current)) return;
    const bounds = boundsRef.current;
    const bottom = Math.max(EDGE_PAD, padBottomRef.current);
    if (bounds.length > 1) {
      map.fitBounds(L.latLngBounds(bounds), {
        paddingTopLeft: [EDGE_PAD, EDGE_PAD],
        paddingBottomRight: [EDGE_PAD, bottom],
        maxZoom: 14,
      });
    } else if (bounds.length === 1) {
      map.setView(bounds[0], 14);
    }
  }

  useEffect(() => {
    const element = node.current;
    if (!element || mapRef.current) return;
    mountedRef.current = true;
    clearLeafletId(element);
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
      cancelAnimationFrame(motionRef.current);
      window.removeEventListener("resize", syncSize);
      observer?.disconnect();
      mapRef.current = null;
      overlayRef.current = null;
      carRef.current = null;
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
    const overlay = overlayRef.current;
    if (!isMapAlive(map, mountedRef.current) || !overlay) return;
    overlay.clearLayers();
    carRef.current = null;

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
    latLngsRef.current = latLngs;
    const lineChanged = lineKey !== lastLineKey.current;
    lastLineKey.current = lineKey;

    let path: L.Polyline | null = null;
    if (latLngs.length >= 2) {
      L.polyline(latLngs, {
        color: ink.route,
        weight: 14,
        opacity: 0.22,
        lineCap: "round",
        lineJoin: "round",
      }).addTo(overlay);
      path = L.polyline(latLngs, {
        color: ink.route,
        weight: 4,
        opacity: 1,
        lineCap: "round",
        lineJoin: "round",
      }).addTo(overlay);
      bounds.push(...latLngs);

      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      let startPoint = latLngs[0];
      if (moving) {
        if (!motionStarts.has(lineKey)) motionStarts.set(lineKey, performance.now());
        const started = motionStarts.get(lineKey)!;
        const elapsed = performance.now() - started;
        const progress = reduce ? 1 : easeInOut(Math.min(1, elapsed / MOTION_MS));
        startPoint = pointAlong(latLngs, progress);
      }
      const dot = L.circleMarker(startPoint, {
        radius: 6,
        color: "#000",
        weight: 2,
        fillColor: ink.route,
        fillOpacity: 1,
      }).addTo(overlay);
      carRef.current = dot;
    }

    for (const placed of placePins(map, stops)) {
      L.marker(placed.latlng, { icon: pinIcon(placed.label) }).addTo(overlay);
      bounds.push(placed.latlng);
    }

    boundsRef.current = bounds;

    const frames: number[] = [];
    const scheduleFit = (animateStroke: boolean) => {
      const frame = requestAnimationFrame(() => {
        safeMapCall(map, mountedRef.current, (alive) => {
          (alive as L.Map).invalidateSize();
          fitRoute(alive as L.Map);
          if (!animateStroke || !path) return;
          const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
          const shape = path.getElement();
          if (!shape || !(shape instanceof SVGGeometryElement) || reduce) return;
          const length = shape.getTotalLength();
          if (!length) return;
          shape.style.strokeDasharray = `${length}`;
          shape.style.strokeDashoffset = `${length}`;
          shape.style.transition = "stroke-dashoffset 600ms cubic-bezier(0.23, 1, 0.32, 1)";
          const draw = requestAnimationFrame(() => {
            if (!mountedRef.current) return;
            shape.style.strokeDashoffset = "0";
          });
          frames.push(draw);
        });
      });
      frames.push(frame);
    };

    if (latLngs.length >= 2) {
      scheduleFit(lineChanged);
    } else if (bounds.length === 1) {
      safeMapCall(map, mountedRef.current, (alive) => {
        (alive as L.Map).setView(bounds[0], 14);
      });
    } else if (bounds.length === 0) {
      safeMapCall(map, mountedRef.current, (alive) => {
        (alive as L.Map).setView([42.2808, -83.743], 13);
      });
    } else {
      scheduleFit(false);
    }

    return () => {
      for (const frame of frames) cancelAnimationFrame(frame);
    };
  }, [ink, lineKey, altKey, stopKey, line, stops, alts, fitPadBottom, moving]);

  // Car motion is independent of overlay redraws; progress comes from a fixed start time.
  useEffect(() => {
    cancelAnimationFrame(motionRef.current);
    if (!lineKey || !moving) {
      const latLngs = latLngsRef.current;
      try {
        if (
          mountedRef.current &&
          carRef.current &&
          latLngs[0] &&
          (carRef.current as L.CircleMarker & { _map?: L.Map | null })._map
        ) {
          carRef.current.setLatLng(latLngs[0]);
        }
      } catch {
        // Leaflet may be mid-teardown.
      }
      return;
    }
    const reduce = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) return;
    // Arm once when Riding begins so polls / re-renders never reset the trip.
    if (!motionStarts.has(lineKey)) motionStarts.set(lineKey, performance.now());
    const started = motionStarts.get(lineKey)!;

    const tick = (now: number) => {
      if (!mountedRef.current) return;
      const dot = carRef.current;
      const latLngs = latLngsRef.current;
      if (!dot || latLngs.length < 2) {
        motionRef.current = requestAnimationFrame(tick);
        return;
      }
      if (!(dot as L.CircleMarker & { _map?: L.Map | null })._map) return;
      const raw = Math.min(1, Math.max(0, (now - started) / MOTION_MS));
      const t = easeInOut(raw);
      try {
        dot.setLatLng(pointAlong(latLngs, t));
      } catch {
        return;
      }
      if (raw < 1) motionRef.current = requestAnimationFrame(tick);
    };
    motionRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(motionRef.current);
  }, [lineKey, moving]);

  return <div ref={node} className="absolute inset-0 bg-[#0b0b0c]" />;
}
