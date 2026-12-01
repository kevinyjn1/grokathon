"use client";

import { useEffect, useRef, useState } from "react";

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
  const [scale, setScale] = useState(0.4);
  const [frameSrc, setFrameSrc] = useState<string | null>(null);

  useEffect(() => {
    const slot = slotRef.current;
    if (!slot) return;
    const sync = () => {
      const width = slot.clientWidth;
      const height = slot.clientHeight;
      const next = Math.min(width / 390, height / 844);
      setScale(Number.isFinite(next) && next > 0 ? Math.min(next, 1) : 0.4);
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
        className="demo-phone"
        data-testid={testId}
        style={{ width: `${390 * scale}px`, height: `${844 * scale}px` }}
      >
        {frameSrc ? (
          <iframe
            key={frameSrc}
            title={testId}
            src={frameSrc}
            style={{ transform: `scale(${scale})` }}
            allow="autoplay; clipboard-write"
          />
        ) : (
          <div className="h-full w-full bg-[#0b0b0c]" aria-hidden="true" />
        )}
      </div>
    </div>
  );
}
