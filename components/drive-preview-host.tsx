"use client";

import dynamic from "next/dynamic";
import { useEffect, useState, useSyncExternalStore } from "react";
import { closeDrivePreview, getDrivePreviewRouteId, subscribeDrivePreview } from "@/lib/drive-preview";
import { getRoute } from "@/lib/catalog";

const RouteGlide = dynamic(() => import("@/components/glide/route-glide").then((mod) => mod.RouteGlide), {
  ssr: false,
  loading: () => <div className="h-full w-full bg-black" />,
});

function useDrivePreviewRouteId() {
  return useSyncExternalStore(subscribeDrivePreview, getDrivePreviewRouteId, () => null);
}

/** Mount once in root layout. Every "Play the drive" button calls openDrivePreview(). */
export function DrivePreviewHost() {
  const routeId = useDrivePreviewRouteId();
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!routeId) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeDrivePreview();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [routeId]);

  if (!mounted || !routeId) return null;
  const route = getRoute(routeId);

  return (
    <div className="fixed inset-0 z-[80] flex flex-col bg-black text-ink" data-testid="drive-player" role="dialog" aria-modal="true" aria-label="Drive preview">
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-start justify-between px-5 pt-5">
        <div className="pointer-events-auto">
          <p className="text-[12px] font-medium tracking-[0.08em] text-muted uppercase">Preview</p>
          <p className="mt-1 text-[17px] font-semibold">{route?.name ?? "Scenic road"}</p>
        </div>
        <button
          type="button"
          data-testid="drive-player-close"
          className="pointer-events-auto h-12 rounded-full bg-raised px-5 text-[15px] font-semibold"
          onClick={() => closeDrivePreview()}
        >
          Close
        </button>
      </div>
      <div className="min-h-0 flex-1">
        {/* Flythrough plugs in here: render <DriveFlythrough routeId=... /> from components/drive-flythrough when present. */}
        <RouteGlide routeId={routeId} />
      </div>
    </div>
  );
}
