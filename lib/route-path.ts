export type LatLng = { lat: number; lng: number };

export type PathSample = LatLng & {
  distance: number;
  leg: string;
  heading: number;
};

const EARTH_METERS = 6371000;

export function distanceMeters(a: LatLng, b: LatLng) {
  const p1 = (a.lat * Math.PI) / 180;
  const p2 = (b.lat * Math.PI) / 180;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_METERS * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function headingDegrees(a: LatLng, b: LatLng) {
  const p1 = (a.lat * Math.PI) / 180;
  const p2 = (b.lat * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const y = Math.sin(dLng) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dLng);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

function interpolate(a: LatLng, b: LatLng, t: number): LatLng {
  return { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t };
}

function measures(points: LatLng[]) {
  const segmentLengths: number[] = [];
  let total = 0;
  for (let index = 0; index < points.length - 1; index += 1) {
    const length = distanceMeters(points[index], points[index + 1]);
    segmentLengths.push(length);
    total += length;
  }
  return { segmentLengths, total };
}

function pointAt(points: LatLng[], segmentLengths: number[], distance: number): LatLng {
  let walked = 0;
  for (let index = 0; index < segmentLengths.length; index += 1) {
    const length = segmentLengths[index];
    if (walked + length >= distance || index === segmentLengths.length - 1) {
      const t = length === 0 ? 0 : Math.min(1, Math.max(0, (distance - walked) / length));
      return interpolate(points[index], points[index + 1], t);
    }
    walked += length;
  }
  return points[points.length - 1];
}

function legAt(anchors: { name: string; distance: number }[], distance: number) {
  let name = anchors[0]?.name ?? "Route";
  for (const anchor of anchors) {
    if (anchor.distance <= distance + 1) name = anchor.name;
  }
  return name;
}

export function traceRoute(coordinates: [number, number][], legs: string[], spacing = 80) {
  const points = coordinates.map(([lat, lng]) => ({ lat, lng }));
  const names = legs.length > 0 ? legs : ["Route"];
  if (points.length === 0) return { total: 0, samples: [] as PathSample[], stops: [] as PathSample[], vertices: [] as PathSample[] };
  if (points.length === 1) {
    const only: PathSample = { ...points[0], distance: 0, leg: names[0], heading: 0 };
    return { total: 0, samples: [only], stops: names.map((name) => ({ ...only, leg: name })), vertices: [only] };
  }

  const { segmentLengths, total } = measures(points);
  const anchors = names.map((name, index) => ({
    name,
    distance: names.length === 1 ? 0 : (index / (names.length - 1)) * total,
  }));

  const step = Math.min(100, Math.max(60, spacing));
  const distances = [0];
  if (total > step) {
    for (let distance = step; distance < total - step * 0.4; distance += step) distances.push(distance);
  }
  if (total > 0 && total - distances[distances.length - 1] > 8) distances.push(total);

  const sampleAt = (distance: number, nextDistance: number): PathSample => {
    const here = pointAt(points, segmentLengths, distance);
    const ahead = pointAt(points, segmentLengths, Math.min(total, Math.max(nextDistance, distance + 1)));
    const same = distanceMeters(here, ahead) < 1;
    const heading = same ? 0 : headingDegrees(here, ahead);
    return { ...here, distance, leg: legAt(anchors, distance), heading };
  };

  const samples = distances.map((distance, index) => sampleAt(distance, distances[index + 1] ?? total));
  if (samples.length > 1 && samples[samples.length - 1].heading === 0) {
    samples[samples.length - 1].heading = samples[samples.length - 2].heading;
  }

  const stops = anchors.map((anchor, index) => {
    const next = anchors[index + 1]?.distance ?? total;
    return sampleAt(anchor.distance, next);
  });

  let walked = 0;
  const vertices = points.map((point, index) => {
    const distance = walked;
    if (index < segmentLengths.length) walked += segmentLengths[index];
    const next = points[Math.min(points.length - 1, index + 1)];
    const heading = distanceMeters(point, next) < 1 ? (samples[samples.length - 1]?.heading ?? 0) : headingDegrees(point, next);
    return { ...point, distance, leg: legAt(anchors, distance), heading };
  });

  return { total, samples, stops, vertices };
}

export const GLIDE_MIN_MS = 25_000;
export const GLIDE_MAX_MS = 40_000;
/** Master plan T1: range 300–500 m, tilt 60–67°. */
export const GLIDE_RANGE_MIN = 300;
export const GLIDE_RANGE_MAX = 500;
export const GLIDE_TILT_MIN = 60;
export const GLIDE_TILT_MAX = 67;
export const SIGHT_HOLD_MS = 3200;

const GLIDE_SPACING_M = 36;
const GLIDE_SAMPLE_M = 12;
const GLIDE_CORRIDOR_M = 20;

export type GlideMoment = {
  index: number;
  total: number;
  name: string;
  caption: string;
  lookLat: number;
  lookLng: number;
  elapsedMs: number;
  holdMs: number;
};

export type GlideMomentMark = {
  index: number;
  total: number;
  name: string;
  caption: string;
  lookLat: number;
  lookLng: number;
  progress: number;
};

export type GlidePose = LatLng & {
  distance: number;
  leg: string;
  heading: number;
  range: number;
  tilt: number;
  view: "fly" | "street";
  etaMinutes: number | null;
  moment: GlideMoment | null;
};

export type GlidePath = {
  total: number;
  durationMs: number;
  moments: GlideMomentMark[];
  sample: (progress: number) => GlidePose;
  atDistance: (distance: number) => GlidePose;
};

export function smootherstep(progress: number) {
  const t = clamp01(progress);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

export function lerpAngle(from: number, to: number, t: number) {
  const delta = ((((to - from) % 360) + 540) % 360) - 180;
  return (from + delta * t + 360) % 360;
}

export function glideRange(progress: number) {
  const cruise = Math.sin(Math.PI * clamp01(progress));
  return GLIDE_RANGE_MAX - cruise * (GLIDE_RANGE_MAX - GLIDE_RANGE_MIN);
}

export function glideTilt(progress: number) {
  const cruise = Math.sin(Math.PI * clamp01(progress));
  return GLIDE_TILT_MIN + cruise * (GLIDE_TILT_MAX - GLIDE_TILT_MIN);
}

export function frameIndexForDistance(distances: number[], distance: number) {
  let index = 0;
  for (let cursor = 0; cursor < distances.length; cursor += 1) {
    if (distances[cursor] <= distance + 1) index = cursor;
    else break;
  }
  return index;
}

function clamp01(value: number) {
  if (value < 0) return 0;
  if (value > 1) return 1;
  return value;
}

function glideDuration(total: number) {
  if (total <= 1) return GLIDE_MIN_MS;
  const paced = (total / 110) * 1000;
  return Math.min(GLIDE_MAX_MS, Math.max(GLIDE_MIN_MS, Math.round(paced)));
}

function densify(points: LatLng[], spacing: number) {
  const dense: LatLng[] = [points[0]];
  for (let index = 0; index < points.length - 1; index += 1) {
    const start = points[index];
    const end = points[index + 1];
    const length = distanceMeters(start, end);
    const pieces = Math.max(1, Math.round(length / spacing));
    for (let step = 1; step <= pieces; step += 1) dense.push(interpolate(start, end, step / pieces));
  }
  return dense;
}

function knot(a: LatLng, b: LatLng) {
  return Math.sqrt(Math.max(distanceMeters(a, b), 0.01));
}

function mix(a: LatLng, b: LatLng, ta: number, tb: number, tu: number): LatLng {
  const span = tb - ta;
  if (Math.abs(span) < 1e-6) return { lat: b.lat, lng: b.lng };
  const fraction = (tu - ta) / span;
  return { lat: a.lat + (b.lat - a.lat) * fraction, lng: a.lng + (b.lng - a.lng) * fraction };
}

// Centripetal Catmull-Rom (alpha 0.5). Control points are pre-spaced along the
// road, so the curve only rounds corners instead of cutting across blocks.
function centripetal(p0: LatLng, p1: LatLng, p2: LatLng, p3: LatLng, t: number): LatLng {
  const t0 = 0;
  const t1 = t0 + knot(p0, p1);
  const t2 = t1 + knot(p1, p2);
  const t3 = t2 + knot(p2, p3);
  const tu = t1 + (t2 - t1) * clamp01(t);
  const a1 = mix(p0, p1, t0, t1, tu);
  const a2 = mix(p1, p2, t1, t2, tu);
  const a3 = mix(p2, p3, t2, t3, tu);
  const b1 = mix(a1, a2, t0, t2, tu);
  const b2 = mix(a2, a3, t1, t3, tu);
  return mix(b1, b2, t1, t2, tu);
}

function nearestOnSegment(point: LatLng, a: LatLng, b: LatLng): LatLng {
  const cos = Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180);
  const ax = a.lng * cos;
  const ay = a.lat;
  const bx = b.lng * cos;
  const by = b.lat;
  const px = point.lng * cos;
  const py = point.lat;
  const dx = bx - ax;
  const dy = by - ay;
  const length2 = dx * dx + dy * dy;
  const fraction = length2 === 0 ? 0 : Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / length2));
  return interpolate(a, b, fraction);
}

function keepOnRoad(point: LatLng, road: LatLng[], limit: number) {
  let nearest = road[0];
  let best = Number.POSITIVE_INFINITY;
  for (let index = 0; index < road.length - 1; index += 1) {
    const candidate = nearestOnSegment(point, road[index], road[index + 1]);
    const distance = distanceMeters(point, candidate);
    if (distance < best) {
      best = distance;
      nearest = candidate;
    }
  }
  if (!Number.isFinite(point.lat) || !Number.isFinite(point.lng) || best > limit * 4) return nearest;
  if (best <= limit) return point;
  const scale = limit / best;
  return {
    lat: nearest.lat + (point.lat - nearest.lat) * scale,
    lng: nearest.lng + (point.lng - nearest.lng) * scale,
  };
}

function lastLongHeading(points: LatLng[]) {
  for (let index = points.length - 2; index >= 0; index -= 1) {
    if (distanceMeters(points[index], points[index + 1]) >= 30) return headingDegrees(points[index], points[index + 1]);
  }
  return headingDegrees(points[0], points[points.length - 1]);
}

function smoothHeadings(headings: number[], radius = 2) {
  return headings.map((heading, index) => {
    let x = 0;
    let y = 0;
    for (let offset = -radius; offset <= radius; offset += 1) {
      const sample = headings[index + offset];
      if (sample === undefined) continue;
      const radians = (sample * Math.PI) / 180;
      x += Math.cos(radians);
      y += Math.sin(radians);
    }
    if (x === 0 && y === 0) return heading;
    return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  });
}

type Station = LatLng & { distance: number; heading: number };

function stillPath(point: LatLng, leg: string): GlidePath {
  const pose = (progress: number): GlidePose => ({
    ...point,
    distance: 0,
    leg,
    heading: 0,
    range: glideRange(progress),
    tilt: glideTilt(progress),
    view: "fly",
    etaMinutes: null,
    moment: null,
  });
  return { total: 0, durationMs: GLIDE_MIN_MS, moments: [], sample: pose, atDistance: () => pose(0) };
}

export function buildGlide(
  coordinates: [number, number][],
  legs: string[],
  options?: {
    sights?: Array<{
      name: string;
      distance: number;
      caption?: string;
      lookLat?: number;
      lookLng?: number;
    }>;
    durationMinutes?: number | null;
  },
): GlidePath {
  const names = legs.length > 0 ? legs : ["Route"];
  const points = coordinates.map(([lat, lng]) => ({ lat, lng }));
  if (points.length === 0) return stillPath({ lat: 0, lng: 0 }, names[0]);
  if (points.length === 1 || distanceMeters(points[0], points[points.length - 1]) < 1) return stillPath(points[0], names[0]);

  const road = densify(points, GLIDE_SPACING_M);
  const curved: LatLng[] = [];
  for (let index = 0; index < road.length - 1; index += 1) {
    const p0 = road[Math.max(0, index - 1)];
    const p1 = road[index];
    const p2 = road[index + 1];
    const p3 = road[Math.min(road.length - 1, index + 2)];
    const steps = 8;
    for (let step = 0; step < steps; step += 1) {
      const raw = centripetal(p0, p1, p2, p3, step / steps);
      curved.push(keepOnRoad(raw, points, GLIDE_CORRIDOR_M));
    }
  }
  curved.push(points[points.length - 1]);

  const traced: { point: LatLng; distance: number }[] = [{ point: curved[0], distance: 0 }];
  let walked = 0;
  for (let index = 1; index < curved.length; index += 1) {
    const step = distanceMeters(curved[index - 1], curved[index]);
    if (step < 0.25 && index !== curved.length - 1) continue;
    walked += step;
    traced.push({ point: curved[index], distance: walked });
  }
  const total = traced[traced.length - 1]?.distance ?? 0;
  if (total < 1) return stillPath(points[0], names[0]);

  const sightStops = (options?.sights ?? [])
    .filter((sight) => sight.distance > 40 && sight.distance < total - 40)
    .sort((a, b) => a.distance - b.distance);
  const anchors =
    sightStops.length > 0
      ? sightStops.map((sight) => ({ name: sight.name, distance: sight.distance }))
      : names.map((name, index) => ({
          name,
          distance: names.length === 1 ? 0 : (index / (names.length - 1)) * total,
        }));
  const distances = [0];
  for (let distance = GLIDE_SAMPLE_M; distance < total; distance += GLIDE_SAMPLE_M) distances.push(distance);
  if (total - distances[distances.length - 1] > 1) distances.push(total);

  const atTable = (distance: number) => {
    const target = Math.min(total, Math.max(0, distance));
    let index = 0;
    while (index < traced.length - 2 && traced[index + 1].distance < target) index += 1;
    const start = traced[index];
    const end = traced[Math.min(traced.length - 1, index + 1)];
    const span = end.distance - start.distance;
    const fraction = span < 0.001 ? 0 : (target - start.distance) / span;
    return { ...interpolate(start.point, end.point, fraction), distance: target };
  };

  const lookAhead = 70;
  const approach = headingDegrees(atTable(Math.max(0, total - lookAhead)), atTable(Math.max(0, total - 20)));
  const stations: Station[] = distances.map((distance) => {
    const here = atTable(distance);
    const aheadDistance = distance + lookAhead;
    const heading =
      aheadDistance > total - 20 || distanceMeters(here, atTable(Math.min(total, aheadDistance))) < 8
        ? approach
        : headingDegrees(here, atTable(aheadDistance));
    return { ...here, heading: Number.isFinite(heading) ? heading : approach };
  });
  const smoothed = smoothHeadings(stations.map((station) => station.heading), 3);
  const stableEnd = lastLongHeading(points);
  stations.forEach((station, index) => {
    const heading = smoothed[index] ?? station.heading;
    const remaining = total - station.distance;
    station.heading = remaining >= 120 ? heading : lerpAngle(heading, stableEnd, 1 - remaining / 120);
  });

  const rideMinutes = options?.durationMinutes ?? null;
  const moveMs = glideDuration(total);
  type Beat = {
    kind: "move" | "pause";
    startMs: number;
    endMs: number;
    fromDist: number;
    toDist: number;
    leg: string;
    moment?: Omit<GlideMoment, "elapsedMs" | "total">;
  };
  const beats: Beat[] = [];
  let cursorMs = 0;
  let cursorDist = 0;
  let momentCount = 0;
  for (const sight of sightStops) {
    const span = Math.max(0, sight.distance - cursorDist);
    const moveForSight = total > 0 ? (span / total) * moveMs : 0;
    if (moveForSight > 1) {
      beats.push({
        kind: "move",
        startMs: cursorMs,
        endMs: cursorMs + moveForSight,
        fromDist: cursorDist,
        toDist: sight.distance,
        leg: legAt(anchors, sight.distance),
      });
      cursorMs += moveForSight;
    }
    const caption = sight.caption?.trim() ?? "";
    const marked =
      caption.length > 0 && Number.isFinite(sight.lookLat) && Number.isFinite(sight.lookLng) ? ++momentCount : 0;
    beats.push({
      kind: "pause",
      startMs: cursorMs,
      endMs: cursorMs + SIGHT_HOLD_MS,
      fromDist: sight.distance,
      toDist: sight.distance,
      leg: sight.name,
      moment:
        marked > 0
          ? {
              index: marked,
              name: sight.name,
              caption,
              lookLat: sight.lookLat as number,
              lookLng: sight.lookLng as number,
              holdMs: SIGHT_HOLD_MS,
            }
          : undefined,
    });
    cursorMs += SIGHT_HOLD_MS;
    cursorDist = sight.distance;
  }
  if (cursorDist < total - 1) {
    const span = total - cursorDist;
    const moveTail = total > 0 ? (span / total) * moveMs : moveMs;
    beats.push({
      kind: "move",
      startMs: cursorMs,
      endMs: cursorMs + moveTail,
      fromDist: cursorDist,
      toDist: total,
      leg: legAt(anchors, total),
    });
    cursorMs += moveTail;
  }
  if (beats.length === 0) {
    beats.push({ kind: "move", startMs: 0, endMs: moveMs, fromDist: 0, toDist: total, leg: names[0] });
    cursorMs = moveMs;
  }
  const durationMs = Math.max(GLIDE_MIN_MS, Math.round(cursorMs));

  const poseAtDistance = (distance: number, progressAlong: number, view: "fly" | "street", leg: string): GlidePose => {
    const target = Math.min(total, Math.max(0, distance));
    let index = 0;
    while (index < stations.length - 2 && stations[index + 1].distance < target) index += 1;
    const start = stations[index];
    const end = stations[Math.min(stations.length - 1, index + 1)];
    const span = end.distance - start.distance;
    const fraction = span < 0.001 ? 0 : (target - start.distance) / span;
    const remaining = total <= 0 ? 0 : Math.max(0, 1 - target / total);
    return {
      ...interpolate(start, end, fraction),
      distance: target,
      heading: lerpAngle(start.heading, end.heading, fraction),
      leg,
      range: glideRange(progressAlong),
      tilt: glideTilt(progressAlong),
      view,
      etaMinutes: rideMinutes == null ? null : Math.max(0, Math.round(rideMinutes * remaining)),
      moment: null,
    };
  };

  const moments: GlideMomentMark[] = beats.flatMap((beat) =>
    beat.moment
      ? [
          {
            index: beat.moment.index,
            total: momentCount,
            name: beat.moment.name,
            caption: beat.moment.caption,
            lookLat: beat.moment.lookLat,
            lookLng: beat.moment.lookLng,
            progress: durationMs > 0 ? beat.startMs / durationMs : 0,
          },
        ]
      : [],
  );

  const atDistance = (distance: number): GlidePose => {
    const sight = sightStops.find((stop) => Math.abs(stop.distance - distance) < 8);
    return poseAtDistance(distance, total === 0 ? 0 : distance / total, sight ? "street" : "fly", sight?.name ?? legAt(anchors, distance));
  };

  const sample = (progress: number): GlidePose => {
    const t = clamp01(progress);
    const elapsed = t * durationMs;
    const beat = beats.find((item) => elapsed <= item.endMs + 0.001) ?? beats[beats.length - 1];
    if (!beat) return poseAtDistance(0, 0, "fly", names[0]);
    if (beat.kind === "pause") {
      const pose = poseAtDistance(beat.fromDist, total === 0 ? 0 : beat.fromDist / total, "street", beat.leg);
      if (!beat.moment) return pose;
      return {
        ...pose,
        moment: {
          ...beat.moment,
          total: momentCount,
          elapsedMs: Math.max(0, elapsed - beat.startMs),
        },
      };
    }
    const local = beat.endMs === beat.startMs ? 1 : (elapsed - beat.startMs) / (beat.endMs - beat.startMs);
    const eased = smootherstep(clamp01(local));
    const distance = beat.fromDist + (beat.toDist - beat.fromDist) * eased;
    return poseAtDistance(distance, t, "fly", legAt(anchors, distance));
  };

  return { total, durationMs, moments, sample, atDistance };
}
