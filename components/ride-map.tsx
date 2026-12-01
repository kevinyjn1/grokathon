"use client";

import dynamic from "next/dynamic";
import { cn } from "@/lib/utils";
import type { MapProps } from "@/lib/types";

const Inner = dynamic(() => import("@/components/ride-map-inner"), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse bg-[#1a120e]" />,
});

export function RideMap({ hud, className, ...props }: MapProps) {
  return (
    <div className={cn("relative h-[320px] overflow-hidden rounded-2xl border border-[#4a3428] bg-[#1a120e] lg:h-[420px]", className)}>
      <Inner {...props} className="h-full w-full" />
      <div className="pointer-events-none absolute inset-0 z-[450] shadow-[inset_0_0_70px_rgba(0,0,0,0.55)]" />
      {hud ? (
        <div className="pointer-events-none absolute top-3 right-3 z-[500] max-w-[70%] rounded-xl border border-[#f0a202]/40 bg-[#140e0c]/85 px-3 py-2 text-right backdrop-blur">
          <p className="text-[10px] tracking-[0.18em] text-[#f0a202] uppercase">{hud.kicker}</p>
          <p className="font-serif text-lg leading-tight text-[#f6efe4]">{hud.title}</p>
        </div>
      ) : null}
    </div>
  );
}
