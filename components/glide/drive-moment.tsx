"use client";

import { useEffect, useState } from "react";
import { headingDegrees, type GlideMoment } from "@/lib/route-path";

const FADE_OUT_MS = 200;
const STREET_FOV = 90;
const FLY_FOV = 55;

function wrap(delta: number) {
  return ((((delta % 360) + 540) % 360) - 180);
}

function screenX(heading: number, bearing: number, fov: number) {
  const delta = wrap(bearing - heading);
  const x = 50 + (delta / fov) * 50;
  return Math.min(88, Math.max(12, x));
}

export function DriveMoment({
  moment,
  pose,
  mode,
  hideArrow,
}: {
  moment: GlideMoment;
  pose: { lat: number; lng: number; heading: number };
  mode: "street" | "flyover";
  hideArrow: boolean;
}) {
  const bearing = headingDegrees(pose, { lat: moment.lookLat, lng: moment.lookLng });
  const tracking = mode === "flyover";
  const offset = screenX(pose.heading, bearing, tracking ? FLY_FOV : STREET_FOV);
  const [settled, setSettled] = useState(
    () => tracking || window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const shown = moment.elapsedMs < moment.holdMs - FADE_OUT_MS;

  useEffect(() => {
    if (tracking || settled) return;
    const frame = requestAnimationFrame(() => setSettled(true));
    return () => cancelAnimationFrame(frame);
  }, [settled, tracking]);

  const left = tracking || settled ? (tracking ? offset : 50) : offset;
  const top = tracking ? 58 : 46;
  const turn = tracking ? wrap(bearing - pose.heading) : 0;

  return (
    <div
      className="drive-moment pointer-events-none absolute z-20"
      data-shown={shown ? "1" : "0"}
      data-track={tracking ? "1" : "0"}
      data-testid="drive-moment"
      data-moment-index={moment.index}
      style={{ left: `${left}%`, top: `${top}%` }}
    >
      <div className="flex flex-col items-center">
        {hideArrow ? null : (
          <div style={{ transform: `rotate(${turn}deg)` }}>
            <svg
              className="drive-moment-arrow"
              width="28"
              height="36"
              viewBox="0 0 28 36"
              aria-hidden="true"
              style={{ filter: "drop-shadow(0 2px 3px rgba(0,0,0,0.7))" }}
            >
              <path d="M14 2 26 20h-8v14h-8V20H2Z" fill="#fff" />
            </svg>
          </div>
        )}
        <p className="drive-moment-caption" data-testid="moment-caption">
          {moment.caption}
        </p>
      </div>
    </div>
  );
}
