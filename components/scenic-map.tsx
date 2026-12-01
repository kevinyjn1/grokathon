"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { RideMap } from "@/components/ride-map";
import type { ScenicStop } from "@/lib/types";

const CHIME_EVENT = "long-way-chime";
const STAGGER_MS = 120;

function chimeOn() {
  try {
    const stored = window.localStorage.getItem("long-way-chime");
    if (stored == null) return true;
    return stored === "on";
  } catch {
    return true;
  }
}

function ding() {
  if (!chimeOn()) return;
  try {
    const audio = new Audio("/sounds/ding.wav");
    audio.volume = 0.45;
    void audio.play().catch(() => {
      const ctx = new AudioContext();
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.frequency.value = 784;
      gain.gain.value = 0.04;
      oscillator.connect(gain);
      gain.connect(ctx.destination);
      oscillator.start();
      oscillator.stop(ctx.currentTime + 0.12);
      oscillator.onended = () => void ctx.close();
    });
  } catch {
    /* ignore audio failures */
  }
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
  const visible = Math.min(3, stops.length);
  const [count, setCount] = useState(reduce ? visible : Math.min(1, visible));
  const dinged = useRef(0);

  useEffect(() => {
    setCount(reduce ? visible : Math.min(1, visible));
    dinged.current = 0;
  }, [reduce, visible, stops.map((stop) => stop.id).join("|")]);

  useEffect(() => {
    if (reduce || visible <= 1) return;
    const timers = Array.from({ length: Math.max(0, visible - 1) }, (_, index) =>
      window.setTimeout(() => setCount(index + 2), STAGGER_MS * (index + 1)),
    );
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [reduce, visible, stops.map((stop) => stop.id).join("|")]);

  useEffect(() => {
    if (count <= 0 || count <= dinged.current) return;
    dinged.current = count;
    ding();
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
  return <PinSequence routeId={routeId} polyline={polyline} stops={stops} className={className} />;
}

export function ChimeToggle() {
  const on = useSyncExternalStore(
    (notify) => {
      window.addEventListener(CHIME_EVENT, notify);
      return () => window.removeEventListener(CHIME_EVENT, notify);
    },
    chimeOn,
    () => true,
  );
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => {
        window.localStorage.setItem("long-way-chime", on ? "off" : "on");
        window.dispatchEvent(new Event(CHIME_EVENT));
      }}
      className="inline-flex min-h-12 items-center rounded-control border border-line bg-raised px-4 text-sm font-medium text-ink hover:bg-raised-hover"
    >
      {on ? "Chime on" : "Chime off"}
    </button>
  );
}
