import { CAR_TRIP_MS } from "@/lib/ride-eta";

const starts = new Map<string, number>();

/** Same clock for the rider car and the driver dot, keyed by the road's ends. */
export function carMotionKey(line: [number, number][]) {
  const first = line[0];
  const last = line[line.length - 1];
  if (!first || !last) return "";
  return `${first[0].toFixed(4)},${first[1].toFixed(4)}>${last[0].toFixed(4)},${last[1].toFixed(4)}`;
}

export function carProgress(key: string, now: number, reduce: boolean) {
  if (!key) return 0;
  let started = starts.get(key);
  if (started == null) {
    started = now;
    starts.set(key, started);
  }
  const raw = Math.min(1, Math.max(0, (now - started) / CAR_TRIP_MS));
  if (reduce) return raw;
  return raw < 0.5 ? 2 * raw * raw : 1 - ((-2 * raw + 2) ** 2) / 2;
}
