"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";

const AgentationLazy = dynamic(
  () => import("agentation").then((mod) => mod.Agentation),
  { ssr: false },
);

/** Dev-only visual feedback toolbar. Exactly one, top-level window only. */
export function AgentationToolbar() {
  if (process.env.NODE_ENV !== "development") return null;
  return <AgentationMount />;
}

function AgentationMount() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const sync = () => {
      const params = new URLSearchParams(window.location.search);
      if (params.has("shoot") || params.get("embed") === "1") {
        setShow(false);
        return;
      }
      // Never render inside iframes (demo phones, embed pages).
      if (window.self !== window.top) {
        setShow(false);
        return;
      }
      const forced = params.get("agentation") === "1";
      const narrow = window.matchMedia("(max-width: 599px)").matches;
      setShow(forced || !narrow);
    };

    sync();
    const media = window.matchMedia("(max-width: 599px)");
    media.addEventListener("change", sync);
    window.addEventListener("popstate", sync);
    return () => {
      media.removeEventListener("change", sync);
      window.removeEventListener("popstate", sync);
    };
  }, []);

  if (!show) return null;
  return (
    <div className="agentation-dock" data-testid="agentation-host">
      <AgentationLazy endpoint="http://localhost:4747" />
    </div>
  );
}
