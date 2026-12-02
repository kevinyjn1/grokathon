"use client";

import { useEffect, useRef, useState } from "react";

const PHONE_W = 390;
const PHONE_H = 844;

/** Scale that fits the frame's inner box and lands map tiles on whole device pixels. */
function fitScale(innerW: number, innerH: number) {
  if (!(innerW > 0) || !(innerH > 0)) return 0.4;
  const dpr = window.devicePixelRatio || 1;
  const max = Math.min(innerW / PHONE_W, innerH / PHONE_H, 1);
  const unit = 256 * dpr;
  const steps = Math.floor(max * unit + 1e-4);
  if (steps < 1) return max;
  return steps / unit;
}

export function PhoneFrame({
  src,
  testId,
  bump,
}: {
  src: string;
  testId: string;
  bump: number;
}) {
  const slotRef = useRef<HTMLDivElement>(null);
  const phoneRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.4);
  const [chrome, setChrome] = useState({ x: 0, y: 0 });
  const [frameSrc, setFrameSrc] = useState<string | null>(null);

  useEffect(() => {
    const slot = slotRef.current;
    const phone = phoneRef.current;
    if (!slot || !phone) return;
    const sync = () => {
      const box = getComputedStyle(phone);
      const borderX = (parseFloat(box.borderLeftWidth) || 0) + (parseFloat(box.borderRightWidth) || 0);
      const borderY = (parseFloat(box.borderTopWidth) || 0) + (parseFloat(box.borderBottomWidth) || 0);
      const innerW = slot.clientWidth - borderX;
      const innerH = slot.clientHeight - borderY;
      const next = fitScale(innerW, innerH);
      setChrome({ x: borderX, y: borderY });
      setScale(next);
    };
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(slot);
    return () => observer.disconnect();
  }, []);

  const framed = /(?:\?|&)embed=1(?:&|$)/.test(src)
    ? src
    : src.includes("?")
      ? `${src}&embed=1`
      : `${src}?embed=1`;
  const keyed = `${framed}${framed.includes("?") ? "&" : "?"}bump=${bump}`;

  // Wait one frame when the phone URL changes so the previous Leaflet map can
  // finish unmounting before the next document loads (new=1 → id, reset, bump).
  useEffect(() => {
    let alive = true;
    const clear = requestAnimationFrame(() => {
      if (!alive) return;
      setFrameSrc(null);
      requestAnimationFrame(() => {
        if (alive) setFrameSrc(keyed);
      });
    });
    return () => {
      alive = false;
      cancelAnimationFrame(clear);
    };
  }, [keyed]);

  return (
    <div className="demo-phone-slot" ref={slotRef}>
      <div
        ref={phoneRef}
        className="demo-phone"
        data-testid={testId}
        style={{
          boxSizing: "border-box",
          width: `${PHONE_W * scale + chrome.x}px`,
          height: `${PHONE_H * scale + chrome.y}px`,
        }}
      >
        {frameSrc ? (
          <iframe
            key={frameSrc}
            title={testId}
            src={frameSrc}
            style={{ transform: `scale(${scale})` }}
            allow="autoplay; clipboard-write; microphone"
          />
        ) : (
          <div className="skeleton h-full w-full" aria-hidden="true" />
        )}
      </div>
    </div>
  );
}
