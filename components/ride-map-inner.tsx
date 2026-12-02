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

const PIN_GAP = 26;

/** Nearest point on the drawn route, measured in screen pixels so it sits on the yellow line. */
function closestOnLine(map: L.Map, line: L.LatLng[], target: L.LatLng) {
  const points = line.map((latlng) => map.latLngToLayerPoint(latlng));
  const here = map.latLngToLayerPoint(target);
  let bestDist = Infinity;
  let bestAlong = 0;
  let walked = 0;
  for (let index = 1; index < points.length; index += 1) {
    const start = points[index - 1];
    const end = points[index];
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const lengthSq = dx * dx + dy * dy;
    const length = Math.sqrt(lengthSq);
    const t = lengthSq === 0 ? 0 : Math.max(0, Math.min(1, ((here.x - start.x) * dx + (here.y - start.y) * dy) / lengthSq));
    const x = start.x + dx * t;
    const y = start.y + dy * t;
    const dist = (here.x - x) ** 2 + (here.y - y) ** 2;
    if (dist < bestDist) {
      bestDist = dist;
      bestAlong = walked + length * t;
    }
    walked += length;
  }
  return { along: bestAlong, total: walked };
}

function pointAt(map: L.Map, line: L.LatLng[], distance: number) {
  const points = line.map((latlng) => map.latLngToLayerPoint(latlng));
  let walked = 0;
  for (let index = 1; index < points.length; index += 1) {
    const start = points[index - 1];
    const end = points[index];
    const length = start.distanceTo(end);
    if (walked + length >= distance || index === points.length - 1) {
      const share = length === 0 ? 0 : Math.max(0, Math.min(1, (distance - walked) / length));
      return map.layerPointToLatLng(L.point(start.x + (end.x - start.x) * share, start.y + (end.y - start.y) * share));
    }
    walked += length;
  }
  return line[line.length - 1];
}

/** Put each number on the yellow line. If two stops would overlap, separate them along the road. */
function placePins(map: L.Map, stops: Pin[], line: L.LatLng[], pinEnds: boolean) {
  if (stops.length === 0) return [] as { latlng: L.LatLng; label: string }[];
  if (line.length < 2 || pinEnds) {
    return stops.map((stop, index) => ({
      latlng: L.latLng(stop.lat, stop.lng),
      label: String(stop.number ?? index + 1),
    }));
  }
  const snapped = stops.map((stop, index) => {
    const hit = closestOnLine(map, line, L.latLng(stop.lat, stop.lng));
    return { along: hit.along, total: hit.total, label: String(stop.number ?? index + 1) };
  });
  snapped.sort((a, b) => a.along - b.along);
  for (let index = 1; index < snapped.length; index += 1) {
    const min = snapped[index - 1].along + PIN_GAP;
    if (snapped[index].along < min) snapped[index].along = min;
  }
  const total = snapped[0]?.total ?? 0;
  const overflow = (snapped[snapped.length - 1]?.along ?? 0) - total;
  if (overflow > 0) {
    for (const pin of snapped) pin.along = Math.max(0, pin.along - overflow);
  }
  return snapped.map((pin) => ({ latlng: pointAt(map, line, pin.along), label: pin.label }));
}

export default function RideMapInner({
  line,
  stops,
  alts = [],
  fitPadBottom = 40,
  moving = true,
  pinEnds = false,
}: {
  line: [number, number][] | null;
  stops: Pin[];
  alts?: AltLine[];
  /** Extra bottom padding so the route stays above a bottom sheet overlay. */
  fitPadBottom?: number;
  moving?: boolean;
  /** Keep the pickup and destination on their real coordinates. */
  pinEnds?: boolean;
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
  const drawPinsRef = useRef<() => void>(() => {});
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
        paddingTopLeft: [EDGE_PAD, 72],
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
      attributionControl: false,
      scrollWheelZoom: false,
      dragging: true,
    });
    map.setView([42.2808, -83.743], 13);
    L.tileLayer(tiles.dark, {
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
        drawPinsRef.current();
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
        color: "#d2d2d7",
        weight: 3,
        opacity: 0.95,
        dashArray: "7 9",
        lineCap: "butt",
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
    }
    for (const stop of stops) bounds.push(L.latLng(stop.lat, stop.lng));

    if (latLngs.length >= 2) {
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

    boundsRef.current = bounds;

    const drawPins = () => {
      if (!isMapAlive(map, mountedRef.current)) return;
      overlay.eachLayer((layer) => {
        if (layer instanceof L.Marker) layer.remove();
      });
      for (const placed of placePins(map, stops, latLngs, pinEnds)) {
        L.marker(placed.latlng, { icon: pinIcon(placed.label) }).addTo(overlay);
      }
    };
    drawPinsRef.current = drawPins;

    const frames: number[] = [];
    const scheduleFit = (animateStroke: boolean) => {
      const frame = requestAnimationFrame(() => {
        safeMapCall(map, mountedRef.current, (alive) => {
          (alive as L.Map).invalidateSize();
          fitRoute(alive as L.Map);
          drawPins();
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
        drawPins();
      });
    } else if (bounds.length === 0) {
      safeMapCall(map, mountedRef.current, (alive) => {
        (alive as L.Map).setView([42.2808, -83.743], 13);
        drawPins();
      });
    } else {
      scheduleFit(false);
    }

    return () => {
      for (const frame of frames) cancelAnimationFrame(frame);
    };
  }, [ink, lineKey, altKey, stopKey, line, stops, alts, fitPadBottom, moving, pinEnds]);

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
