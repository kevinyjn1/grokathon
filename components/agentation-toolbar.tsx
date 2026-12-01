"use client";

import dynamic from "next/dynamic";

const AgentationLazy = dynamic(
  () => import("agentation").then((mod) => mod.Agentation),
  { ssr: false },
);

/** Dev-only visual feedback toolbar. */
export function AgentationToolbar() {
  if (process.env.NODE_ENV !== "development") return null;
  return <AgentationMount />;
}

function AgentationMount() {
  if (typeof window !== "undefined" && new URLSearchParams(window.location.search).has("shoot")) {
    return null;
  }
  return <AgentationLazy endpoint="http://localhost:4747" />;
}
