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
      <p className="pointer-events-none fixed top-5 left-5 z-[120] rounded-full bg-black/70 px-3 py-1 text-[12px] font-medium tracking-[0.08em] text-muted uppercase">
        Preview · {route?.name ?? "Scenic road"}
      </p>
      {/* Single close control — do not also put drive-player-close inside RoutePreview. */}
      <button
        type="button"
        data-testid="drive-player-close"
        className="fixed top-5 right-5 z-[120] h-12 rounded-full bg-raised px-5 text-[15px] font-semibold text-ink shadow-lg"
        onClick={() => closeDrivePreview()}
      >
        Close
      </button>
      {/* Flythrough plugs in here: render <DriveFlythrough routeId=... /> from components/drive-flythrough when present. */}
      <RouteGlide routeId={routeId} force2d onClose={() => closeDrivePreview()} />
    </div>
  );
}
