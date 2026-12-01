"use client";

import dynamic from "next/dynamic";
import { useEffect, useState, useSyncExternalStore } from "react";
import { closeDrivePreview, getDrivePreviewRouteId, subscribeDrivePreview } from "@/lib/drive-preview";
import { getRoute } from "@/lib/catalog";

const RouteGlide = dynamic(() => import("@/components/glide/route-glide").then((mod) => mod.RouteGlide), {
  ssr: false,
  loading: () => <div className="fixed inset-0 z-[90] bg-black" />,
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
    <div data-testid="drive-player" data-drive-route={routeId} data-drive-name={route?.name ?? ""}>
      <div className="pointer-events-none fixed top-0 right-0 left-0 z-[120] flex items-start justify-between gap-3 px-5 pt-5">
        <div className="min-w-0 rounded-[14px] bg-black/70 px-4 py-3">
          <p className="text-[12px] font-medium tracking-[0.08em] text-muted uppercase">Preview</p>
          <p className="mt-1 truncate text-[16px] font-semibold text-ink">{route?.name ?? "Scenic road"}</p>
        </div>
        <button
          type="button"
          data-testid="drive-player-close"
          className="pointer-events-auto h-12 shrink-0 rounded-full bg-raised px-5 text-[15px] font-semibold text-ink shadow-lg"
          onClick={() => closeDrivePreview()}
        >
          Close
        </button>
      </div>
      {/* Flythrough plugs in here: render <DriveFlythrough routeId=... /> from components/drive-flythrough when present. */}
      <RouteGlide routeId={routeId} force2d onClose={() => closeDrivePreview()} />
    </div>
  );
}
