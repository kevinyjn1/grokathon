"use client";

import { useEffect, useState } from "react";

const ZONE = "America/Detroit";

export function Clock() {
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    const tick = () => setNow(new Date());
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  const time = now
    ? new Intl.DateTimeFormat("en-US", {
        hour: "numeric",
        minute: "2-digit",
        second: "2-digit",
        timeZone: ZONE,
      }).format(now)
    : "--:--:--";

  return <p className="text-headline font-semibold text-ink tabular-nums">{time}</p>;
}
