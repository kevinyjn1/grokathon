"use client";

import { BackButton } from "@/components/back-button";
import { playableRouteId } from "@/lib/drive-preview";
import { getGlideRoute } from "@/lib/polyline";
import { DriveFlythrough } from "./drive-flythrough";

export function FlythroughPage({ routeId, capture }: { routeId: string; capture: boolean }) {
  const glideId = playableRouteId(routeId);
  const route = getGlideRoute(glideId);
  if (!route) {
    return (
      <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black px-6 text-center text-white">
        <BackButton href="/" layer="player" />
        <p className="text-[16px] font-semibold">Route not found.</p>
      </div>
    );
  }
  return (
    <DriveFlythrough
      routeId={glideId}
      capture={capture}
      onClose={() => {
        if (typeof window !== "undefined" && window.history.length > 1) {
          window.history.back();
        } else {
          window.location.href = "/";
        }
      }}
    />
  );
}
