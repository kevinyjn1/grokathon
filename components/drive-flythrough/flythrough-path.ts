/** Pure flythrough path math — no React. */

import elevationsFile from "@/data/route-elevations.json";

export type LatLng = { lat: number; lng: number };

export type Sample = LatLng & { distance: number };

type ElevationSample = { d: number; e: number };

const EARTH_M = 6371000;
const SPACING_M = 4;
const RAMP = 0.07;
const HEADING_TAU_S = 1.3;
const CENTER_TAU_S = 0.35;
const SEEK_DT = 1 / 60;

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n));
}

/** Camera range from flown length: clamp(160 + (L_km − 1.5) × 30, 160, 210) m. */
export function cameraRangeForLengthM(lengthM: number) {
  const L_km = lengthM / 1000;
  return clamp(160 + (L_km - 1.5) * 30, 160, 210);
}

/** Heading lookahead from camera range: clamp(range × 1.6, 180, 320) m. */
export function headingLookaheadForRangeM(rangeM: number) {
  return clamp(rangeM * 1.6, 180, 320);
}

const SIGHT_SNAP_M = 150;
const WINDOW_PAD_M = 400;
const WINDOW_TARGET_M = 1800;
const WINDOW_MAX_M = 2000;
const WINDOW_MIN_M = 1400;

function medianOf(sorted: number[]): number {
  if (sorted.length === 0) return 0;
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

function clampWindowToPath(startM: number, lengthM: number, totalLengthM: number): { startM: number; endM: number } {
  const L = Math.min(lengthM, Math.max(0, totalLengthM));
  let start = startM;
  let end = startM + L;
  if (start < 0) {
    end = Math.min(totalLengthM, end - start);
    start = 0;
  }
  if (end > totalLengthM) {
    start = Math.max(0, start - (end - totalLengthM));
    end = totalLengthM;
  }
  return { startM: start, endM: end };
}

/**
 * Pick a scenic flight window along the path so cruise stays ~42 m/s on long routes.
 * Pads the sight cluster, then shrinks/expands toward a believable 1.4–1.8 km flown length.
 */
export function buildFlightWindow(
  totalLengthM: number,
  sightDistancesM: number[],
): { startM: number; endM: number } {
  const total = Math.max(0, totalLengthM);
  if (total <= 0) return { startM: 0, endM: 0 };

  if (sightDistancesM.length === 0) {
    if (total <= WINDOW_MAX_M) return { startM: 0, endM: total };
    const half = WINDOW_TARGET_M / 2;
    return clampWindowToPath(total / 2 - half, WINDOW_TARGET_M, total);
  }

  const sights = [...sightDistancesM].sort((a, b) => a - b);
  let lo = Math.min(...sights) - WINDOW_PAD_M;
  let hi = Math.max(...sights) + WINDOW_PAD_M;
  lo = clamp(lo, 0, total);
  hi = clamp(hi, 0, total);
  if (hi < lo) return { startM: 0, endM: total };

  if (hi - lo > WINDOW_MAX_M) {
    // Shrink to an 1800 m window covering the most sights; on ties keep the first
    // (leftmost) max-cover set, then center on its median (Huron 8.4–11.2 km style).
    let bestCount = 0;
    let bestI = 0;
    let bestJ = 0;
    let right = 0;
    for (let left = 0; left < sights.length; left += 1) {
      while (right + 1 < sights.length && sights[right + 1] - sights[left] <= WINDOW_TARGET_M) {
        right += 1;
      }
      while (right < left) right += 1;
      if (sights[right] - sights[left] > WINDOW_TARGET_M) continue;
      const count = right - left + 1;
      if (count > bestCount) {
        bestCount = count;
        bestI = left;
        bestJ = right;
      }
    }
    const covered = sights.slice(bestI, bestJ + 1);
    const median = medianOf(covered);
    const coverLo = covered[0];
    const coverHi = covered[covered.length - 1];
    // Window must cover [coverLo, coverHi] and prefer median centering.
    const minStart = coverHi - WINDOW_TARGET_M;
    const maxStart = coverLo;
    let start = median - WINDOW_TARGET_M / 2;
    if (minStart <= maxStart) {
      start = clamp(start, minStart, maxStart);
    } else {
      // Cover span == WINDOW_TARGET_M (within float): pin to coverLo.
      start = coverLo;
    }
    return clampWindowToPath(start, WINDOW_TARGET_M, total);
  }

  if (hi - lo < WINDOW_MIN_M) {
    const deficit = WINDOW_MIN_M - (hi - lo);
    let expandLeft = deficit / 2;
    let expandRight = deficit / 2;
    const leftRoom = lo;
    const rightRoom = total - hi;
    if (expandLeft > leftRoom) {
      expandRight += expandLeft - leftRoom;
      expandLeft = leftRoom;
    }
    if (expandRight > rightRoom) {
      expandLeft += expandRight - rightRoom;
      expandRight = rightRoom;
    }
    expandLeft = Math.min(expandLeft, leftRoom);
    expandRight = Math.min(expandRight, rightRoom);
    lo -= expandLeft;
    hi += expandRight;
  }

  return { startM: lo, endM: hi };
}
/** 3D tiles ground sits ~12 m below this DEM (absolute meters above datum). */
export const ALT_OFFSET_M = -12;
const FALLBACK_ELEVATION_M = 255;

const elevationRoutes = (elevationsFile as { routes: Record<string, ElevationSample[]> }).routes;

export function distanceMeters(a: LatLng, b: LatLng) {
  const p1 = (a.lat * Math.PI) / 180;
  const p2 = (b.lat * Math.PI) / 180;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function bearing(a: LatLng, b: LatLng) {
  const p1 = (a.lat * Math.PI) / 180;
  const p2 = (b.lat * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const y = Math.sin(dLng) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dLng);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

export function shortestAngleDelta(from: number, to: number) {
  return ((((to - from) % 360) + 540) % 360) - 180;
}

/** ∫₀ᵘ smoothstep(t) dt = u³ − u⁴/2 */
function smoothstepIntegral(u: number) {
  const x = Math.min(1, Math.max(0, u));
  return x * x * x * (1 - x / 2);
}

function pointAlong(points: LatLng[], segmentLengths: number[], distance: number): Sample {
  let walked = 0;
  for (let i = 0; i < segmentLengths.length; i += 1) {
    const len = segmentLengths[i];
    if (walked + len >= distance || i === segmentLengths.length - 1) {
      const t = len === 0 ? 0 : Math.min(1, Math.max(0, (distance - walked) / len));
      return {
        lat: points[i].lat + (points[i + 1].lat - points[i].lat) * t,
        lng: points[i].lng + (points[i + 1].lng - points[i].lng) * t,
        distance,
      };
    }
    walked += len;
  }
  const end = points[points.length - 1];
  return { ...end, distance };
}

/** Resample route coordinates to evenly spaced points every `spacingM` meters. */
export function resampleRoute(coordinates: [number, number][], spacingM = SPACING_M): Sample[] {
  if (coordinates.length === 0) return [];
  const points = coordinates.map(([lat, lng]) => ({ lat, lng }));
  if (points.length === 1) return [{ ...points[0], distance: 0 }];

  const segmentLengths: number[] = [];
  let total = 0;
  for (let i = 0; i < points.length - 1; i += 1) {
    const len = distanceMeters(points[i], points[i + 1]);
    segmentLengths.push(len);
    total += len;
  }

  const samples: Sample[] = [{ ...points[0], distance: 0 }];
  if (total <= 0) return samples;

  for (let d = spacingM; d < total; d += spacingM) {
    samples.push(pointAlong(points, segmentLengths, d));
  }

  const end = points[points.length - 1];
  const last = samples[samples.length - 1];
  if (distanceMeters(last, end) > 0.5) {
    samples.push({ ...end, distance: total });
  } else {
    samples[samples.length - 1] = { ...end, distance: total };
  }
  return samples;
}

function interpolateElevation(samples: ElevationSample[] | undefined, distanceM: number): number {
  if (!samples || samples.length === 0) return FALLBACK_ELEVATION_M + ALT_OFFSET_M;
  if (samples.length === 1) return samples[0].e + ALT_OFFSET_M;

  const d = distanceM;
  if (d <= samples[0].d) return samples[0].e + ALT_OFFSET_M;
  const last = samples[samples.length - 1];
  if (d >= last.d) return last.e + ALT_OFFSET_M;

  for (let i = 0; i < samples.length - 1; i += 1) {
    const a = samples[i];
    const b = samples[i + 1];
    if (d <= b.d) {
      const span = b.d - a.d;
      const t = span === 0 ? 0 : (d - a.d) / span;
      return a.e + (b.e - a.e) * t + ALT_OFFSET_M;
    }
  }
  return last.e + ALT_OFFSET_M;
}

export type FlythroughPath = {
  samples: Sample[];
  totalLengthM: number;
  startM: number;
  endM: number;
  flightLengthM: number;
  durationMs: number;
  cameraRangeM: number;
  pointAt: (distanceM: number) => LatLng;
  progressToDistance: (p: number) => number;
  headingTarget: (distanceM: number) => number;
  elevationAt: (distanceM: number) => number;
};

function snapSightDistances(samples: Sample[], sights: Array<{ lat: number; lng: number }>): number[] {
  const snapped: number[] = [];
  for (const sight of sights) {
    let best = { distance: 0, gap: Number.POSITIVE_INFINITY };
    for (const sample of samples) {
      const gap = distanceMeters(sample, sight);
      if (gap < best.gap) best = { distance: sample.distance, gap };
    }
    if (best.gap <= SIGHT_SNAP_M) snapped.push(best.distance);
  }
  return snapped;
}

export function buildFlythroughPath(
  coordinates: [number, number][],
  routeId?: string,
  sights?: Array<{ lat: number; lng: number }>,
): FlythroughPath {
  const samples = resampleRoute(coordinates);
  const totalLengthM = samples.length > 0 ? samples[samples.length - 1].distance : 0;
  const snappedDistances = snapSightDistances(samples, sights ?? []);
  const window = buildFlightWindow(totalLengthM, snappedDistances);
  const startM = window.startM;
  const endM = window.endM;
  const flightLengthM = Math.max(0, endM - startM);
  const durationMs = clamp((flightLengthM / 42) * 1000, 35000, 45000);
  const cameraRangeM = cameraRangeForLengthM(flightLengthM);
  const lookaheadM = headingLookaheadForRangeM(cameraRangeM);
  const elevSamples = routeId ? elevationRoutes[routeId] : undefined;

  const segmentPoints = samples.map((s) => ({ lat: s.lat, lng: s.lng }));
  const segmentLengths: number[] = [];
  for (let i = 0; i < samples.length - 1; i += 1) {
    segmentLengths.push(samples[i + 1].distance - samples[i].distance);
  }

  function pointAt(distanceM: number): LatLng {
    if (samples.length === 0) return { lat: 0, lng: 0 };
    const d = Math.min(Math.max(0, distanceM), totalLengthM);
    if (samples.length === 1) return { lat: samples[0].lat, lng: samples[0].lng };
    return pointAlong(segmentPoints, segmentLengths, d);
  }

  // Trapezoid velocity with smoothstep ramps over the scenic window.
  // p=0 → startM, p=1 → endM. ∫v = V*(1−RAMP) = L  ⇒  V = L/(1−RAMP)
  function progressToDistance(p: number): number {
    const t = Math.min(1, Math.max(0, p));
    if (flightLengthM <= 0) return startM;
    const V = flightLengthM / (1 - RAMP);
    let offset: number;
    if (t <= RAMP) {
      offset = V * RAMP * smoothstepIntegral(t / RAMP);
    } else if (t <= 1 - RAMP) {
      offset = V * RAMP * 0.5 + V * (t - RAMP);
    } else {
      const u = (1 - t) / RAMP;
      offset = V * (1 - 1.5 * RAMP) + V * RAMP * (0.5 - smoothstepIntegral(u));
    }
    return startM + offset;
  }

  function headingTarget(distanceM: number): number {
    const d = Math.min(Math.max(0, distanceM), totalLengthM);
    if (totalLengthM <= 0 || samples.length < 2) return 0;
    const look = Math.min(d + lookaheadM, totalLengthM);
    if (look <= d + 0.01) {
      const back = Math.max(0, totalLengthM - Math.min(lookaheadM, totalLengthM));
      return bearing(pointAt(back), pointAt(totalLengthM));
    }
    const a = pointAt(d);
    const b = pointAt(look);
    if (a.lat === b.lat && a.lng === b.lng) {
      const back = Math.max(0, d - 1);
      return bearing(pointAt(back), a);
    }
    return bearing(a, b);
  }

  function elevationAt(distanceM: number): number {
    return interpolateElevation(elevSamples, distanceM);
  }

  return {
    samples,
    totalLengthM,
    startM,
    endM,
    flightLengthM,
    durationMs,
    cameraRangeM,
    pointAt,
    progressToDistance,
    headingTarget,
    elevationAt,
  };
}

export type SmoothedPose = {
  lat: number;
  lng: number;
  altitude: number;
  heading: number;
};

export function createPoseSmoother(initial: SmoothedPose) {
  let lat = initial.lat;
  let lng = initial.lng;
  let altitude = initial.altitude;
  let heading = initial.heading;

  return {
    get(): SmoothedPose {
      return { lat, lng, altitude, heading };
    },
    reset(pose: SmoothedPose) {
      lat = pose.lat;
      lng = pose.lng;
      altitude = pose.altitude;
      heading = pose.heading;
    },
    step(target: SmoothedPose, dt: number): SmoothedPose {
      const safeDt = Math.max(0, Math.min(0.1, dt));
      const centerAlpha = 1 - Math.exp(-safeDt / CENTER_TAU_S);
      const headingAlpha = 1 - Math.exp(-safeDt / HEADING_TAU_S);
      lat += (target.lat - lat) * centerAlpha;
      lng += (target.lng - lng) * centerAlpha;
      altitude += (target.altitude - altitude) * centerAlpha;
      heading = (heading + shortestAngleDelta(heading, target.heading) * headingAlpha + 360) % 360;
      return { lat, lng, altitude, heading };
    },
  };
}

/** Deterministic seek: simulate the heading/center smoother from 0→p at 60 fps (over the flight window). */
export function seekPose(path: FlythroughPath, progress: number): SmoothedPose {
  const p = Math.min(1, Math.max(0, progress));
  const d0 = path.progressToDistance(0);
  const start = path.pointAt(d0);
  const smoother = createPoseSmoother({
    lat: start.lat,
    lng: start.lng,
    altitude: path.elevationAt(d0),
    heading: path.headingTarget(d0),
  });
  if (p <= 0) return smoother.get();

  const durationS = path.durationMs / 1000;
  const endTime = p * durationS;
  for (let t = SEEK_DT; t <= endTime + 1e-9; t += SEEK_DT) {
    const frac = Math.min(1, t / durationS);
    const d = path.progressToDistance(frac);
    const point = path.pointAt(d);
    smoother.step(
      {
        lat: point.lat,
        lng: point.lng,
        altitude: path.elevationAt(d),
        heading: path.headingTarget(d),
      },
      SEEK_DT,
    );
  }
  return smoother.get();
}

export function nearestRouteDistance(path: FlythroughPath, lat: number, lng: number): number {
  let best = { distance: 0, gap: Number.POSITIVE_INFINITY };
  for (const sample of path.samples) {
    const gap = distanceMeters(sample, { lat, lng });
    if (gap < best.gap) best = { distance: sample.distance, gap };
  }
  return best.distance;
}
