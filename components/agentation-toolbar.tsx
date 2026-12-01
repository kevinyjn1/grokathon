"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";

const AgentationLazy = dynamic(
  () => import("agentation").then((mod) => mod.Agentation),
  { ssr: false },
);

/** Dev-only visual feedback toolbar. Only with ?debug=1 on the top-level window. */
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
      // Never cover Confirm / Accept unless explicitly debugging.
      if (params.get("debug") !== "1") {
        setShow(false);
        return;
      }
      if (params.has("shoot") || params.get("embed") === "1") {
        setShow(false);
        return;
      }
      // Never render inside iframes (demo phones, embed pages).
      if (window.self !== window.top) {
        setShow(false);
        return;
      }
      setShow(true);
    };

    sync();
    window.addEventListener("popstate", sync);
    return () => {
      window.removeEventListener("popstate", sync);
    };
  }, []);

  if (!show) return null;
  return (
    <div className="agentation-dock" data-testid="agentation-host" data-force="1">
      <AgentationLazy endpoint="http://localhost:4747" />
    </div>
  );
}
