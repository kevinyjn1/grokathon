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

  return (
    <div className="demo-phone-slot" ref={slotRef}>
      <div
        className="demo-phone"
        data-testid={testId}
        style={{ width: `${390 * scale}px`, height: `${844 * scale}px` }}
      >
        <iframe title={testId} src={keyed} style={{ transform: `scale(${scale})` }} allow="autoplay; clipboard-write" />
      </div>
    </div>
  );
}
