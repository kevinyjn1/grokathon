import { distanceMeters } from "@/lib/route-path";

/** A drawable drive is a dense trace along streets, not a shortcut between places. */
const MIN_POINTS = 6;
const MAX_SEGMENT_METERS = 800;

export function decodePolyline(encoded: string): [number, number][] {
  const points: [number, number][] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;
  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let byte = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lat += result & 1 ? ~(result >> 1) : result >> 1;
    shift = 0;
    result = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lng += result & 1 ? ~(result >> 1) : result >> 1;
    points.push([lat / 1e5, lng / 1e5]);
  }
  return points;
}

type MeterPoint = { x: number; y: number };

function toMeters(points: [number, number][]): MeterPoint[] {
  const lat0 = (points[0]?.[0] ?? 0) * (Math.PI / 180);
  const cos = Math.cos(lat0);
  return points.map(([lat, lng]) => ({ x: lng * cos * 111320, y: lat * 110540 }));
}

function cross(a: MeterPoint, b: MeterPoint, c: MeterPoint) {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

/** True when the open segments cross, not when they merely touch. */
function segmentsCross(a: MeterPoint, b: MeterPoint, c: MeterPoint, d: MeterPoint) {
  const d1 = cross(a, b, c);
  const d2 = cross(a, b, d);
  const d3 = cross(c, d, a);
  const d4 = cross(c, d, b);
  if (Math.abs(d1) < 1 || Math.abs(d2) < 1 || Math.abs(d3) < 1 || Math.abs(d4) < 1) return false;
  return d1 > 0 !== d2 > 0 && d3 > 0 !== d4 > 0;
}

/**
 * Drop a loop created by a simplified trace that jumps off the road and crosses itself.
 * A real road that only touches itself (a turn, a shared endpoint) is left alone.
 */
export function withoutSelfCrossings(points: [number, number][]): [number, number][] {
  let line = points;
  for (let guard = 0; guard < 24; guard += 1) {
    const meters = toMeters(line);
    let cut: [number, number] | null = null;
    for (let i = 0; i < meters.length - 1 && !cut; i += 1) {
      for (let j = i + 2; j < meters.length - 1; j += 1) {
        if (segmentsCross(meters[i], meters[i + 1], meters[j], meters[j + 1])) {
          cut = [i, j];
          break;
        }
      }
    }
    if (!cut) return line;
    const [i, j] = cut;
    const next = line.slice(0, i + 1).concat(line.slice(j + 1));
    if (next.length < 2 || next.length >= line.length) return line;
    line = next;
  }
  return line;
}

/** Insert points along long approved segments so the map can draw the road. */
export function densifyRoadLine(points: [number, number][], maxGapMeters = MAX_SEGMENT_METERS): [number, number][] {
  if (points.length < 2) return points;
  const out: [number, number][] = [points[0]];
  for (let index = 1; index < points.length; index += 1) {
    const prev = out[out.length - 1];
    const next = points[index];
    const gap = distanceMeters({ lat: prev[0], lng: prev[1] }, { lat: next[0], lng: next[1] });
    if (gap > maxGapMeters) {
      const steps = Math.ceil(gap / maxGapMeters);
      for (let step = 1; step < steps; step += 1) {
        const t = step / steps;
        out.push([prev[0] + (next[0] - prev[0]) * t, prev[1] + (next[1] - prev[1]) * t]);
      }
    }
    out.push(next);
  }
  return out;
}

/** A long line that never leaves the straight cut between its ends is not a road. */
export function isStraightChord(points: [number, number][]) {
  if (points.length < 2) return true;
  const start = points[0];
  const end = points[points.length - 1];
  const span = distanceMeters({ lat: start[0], lng: start[1] }, { lat: end[0], lng: end[1] });
  if (span < 450) return false;
  const lat0 = ((start[0] + end[0]) / 2) * (Math.PI / 180);
  const x = (lng: number) => ((lng - start[1]) * Math.PI / 180) * Math.cos(lat0) * 6371000;
  const y = (lat: number) => ((lat - start[0]) * Math.PI / 180) * 6371000;
  const x2 = x(end[1]);
  const y2 = y(end[0]);
  const length = Math.hypot(x2, y2) || 1;
  let maxOff = 0;
  for (const point of points) {
    const off = Math.abs(x(point[1]) * y2 - y(point[0]) * x2) / length;
    if (off > maxOff) maxOff = off;
  }
  return maxOff < 45;
}

/**
 * Returns the polyline only when it is dense enough to be a road trace.
 * Never invents a new path between places; it may densify an approved road trace.
 * A straight cut between two places is rejected even when it has many points.
 */
export function drawableRoadLine(points: [number, number][] | null | undefined): [number, number][] | null {
  if (!points || points.length < MIN_POINTS) return null;
  for (const point of points) {
    const [lat, lng] = point;
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  }
  const open = withoutSelfCrossings(points);
  if (open.length < MIN_POINTS) return null;
  if (isStraightChord(open)) return null;
  const dense = densifyRoadLine(open);
  for (let index = 1; index < dense.length; index += 1) {
    const [lat, lng] = dense[index];
    const [prevLat, prevLng] = dense[index - 1];
    const gap = distanceMeters({ lat: prevLat, lng: prevLng }, { lat, lng });
    if (gap > MAX_SEGMENT_METERS) return null;
  }
  return dense;
}

export const ROAD_LINE_RULES = { minPoints: MIN_POINTS, maxSegmentMeters: MAX_SEGMENT_METERS };

/** The line the ride map may paint. Sketches and sparse jumps return null. */
export function lineForMap(
  route: { road?: boolean; coordinates: [number, number][] } | null,
  explicit?: [number, number][] | null,
) {
  const given = drawableRoadLine(explicit ?? null);
  if (given) return given;
  if (route?.road) return drawableRoadLine(route.coordinates);
  return null;
}
