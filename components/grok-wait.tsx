"use client";

import { useEffect, useState } from "react";

/** Live wait: sent, then choosing with a seconds counter, then how long Grok took. */
export function GrokWait({
  startedAt,
  answeredSeconds,
}: {
  startedAt: number;
  answeredSeconds: number | null;
}) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (answeredSeconds != null) return;
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [answeredSeconds, startedAt]);

  if (answeredSeconds != null) {
    return (
      <p className="text-[17px] leading-6" data-testid="grok-wait" data-answered={answeredSeconds}>
        Grok answered in {answeredSeconds} s
      </p>
    );
  }

  const elapsed = Math.max(0, Math.floor((now - startedAt) / 1000));
  const choosing = elapsed >= 1;
  return (
    <div className="space-y-2" data-testid="grok-wait" data-seconds={elapsed}>
      <p className="text-[17px] leading-6">Sent to Grok</p>
      {choosing ? <p className="text-[17px] leading-6">Grok is choosing</p> : null}
      <p className="text-[17px] leading-6 tabular-nums">{elapsed}s</p>
    </div>
  );
}
