"use client";

import { DriveFlythrough } from "./drive-flythrough";
import { getGlideRoute } from "@/lib/polyline";

export function FlythroughPage({ routeId, capture }: { routeId: string; capture: boolean }) {
  const route = getGlideRoute(routeId);
  if (!route) {
    return (
      <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black px-6 text-center text-white">
        <p className="text-[16px] font-semibold">Route not found.</p>
      </div>
    );
  }
  return (
    <DriveFlythrough
      routeId={routeId}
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
