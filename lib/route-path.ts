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
