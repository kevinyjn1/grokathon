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
  const shellRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);

  useEffect(() => {
    const el = shellRef.current;
    if (!el) return;
    const sync = () => {
      const width = el.clientWidth;
      const height = el.clientHeight;
      const next = Math.min(width / 390, height / 844);
      setScale(Number.isFinite(next) && next > 0 ? next : 0.5);
    };
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const framed = src.includes("?") ? `${src}&embed=1` : `${src}?embed=1`;
  const keyed = `${framed}${framed.includes("?") ? "&" : "?"}bump=${bump}`;

  return (
    <div className="demo-phone" ref={shellRef} data-testid={testId}>
      <iframe
        title={testId}
        src={keyed}
        style={{ transform: `scale(${scale})` }}
        allow="autoplay; clipboard-write"
      />
    </div>
  );
}
