"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { RideMap } from "@/components/ride-map";
import type { ScenicStop } from "@/lib/types";

const CHIME_EVENT = "long-way-chime";

function chimeOn() {
  try {
    return window.localStorage.getItem("long-way-chime") === "on";
  } catch {
    return false;
  }
}

function ding() {
  if (!chimeOn()) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const audio = new AudioContext();
  const oscillator = audio.createOscillator();
  const gain = audio.createGain();
  oscillator.frequency.value = 784;
  gain.gain.value = 0.03;
  oscillator.connect(gain);
  gain.connect(audio.destination);
  oscillator.start();
  oscillator.stop(audio.currentTime + 0.08);
  oscillator.onended = () => void audio.close();
}

function PinSequence({
  routeId,
  polyline,
  stops,
  className,
}: {
  routeId?: string | null;
  polyline?: [number, number][] | null;
  stops: ScenicStop[];
  className?: string;
}) {
  const reduce = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const [count, setCount] = useState(reduce ? stops.length : Math.min(1, stops.length));

  useEffect(() => {
    if (reduce || stops.length <= 1) return;
    const timers = stops.slice(1).map((_, index) => window.setTimeout(() => setCount(index + 2), 360 * (index + 1)));
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [reduce, stops]);

  useEffect(() => {
    if (count > 0) ding();
  }, [count]);

  return <RideMap routeId={routeId} polyline={polyline} stops={stops.slice(0, count)} className={className} />;
}

export function ScenicMap({
  routeId,
  polyline,
  stops,
  className,
}: {
  routeId?: string | null;
  polyline?: [number, number][] | null;
  stops: ScenicStop[];
  className?: string;
}) {
  const key = stops.map((stop) => stop.id).join("|");
  return <PinSequence key={key} routeId={routeId} polyline={polyline} stops={stops} className={className} />;
}

export function ChimeToggle() {
  const on = useSyncExternalStore(
    (notify) => {
      window.addEventListener(CHIME_EVENT, notify);
      return () => window.removeEventListener(CHIME_EVENT, notify);
    },
    chimeOn,
    () => false,
  );
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => {
        window.localStorage.setItem("long-way-chime", on ? "off" : "on");
        window.dispatchEvent(new Event(CHIME_EVENT));
      }}
      className="inline-flex min-h-12 items-center rounded-control border border-line bg-raised px-4 text-sm font-semibold text-ink hover:bg-raised-hover"
    >
      {on ? "Chime on" : "Chime off"}
    </button>
  );
}
