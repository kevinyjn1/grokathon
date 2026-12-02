"use client";

import dynamic from "next/dynamic";

const RoutePreview = dynamic(() => import("@/components/route-preview").then((mod) => mod.RoutePreview), {
  ssr: false,
  loading: () => (
    <div
      className="fixed inset-0 bg-canvas"
      data-route-preview
      data-preview-mode="fallback"
      data-preview-chrome="hidden"
      data-preview-progress="0"
    >
      <p className="px-4 py-8 text-sm font-semibold text-muted" role="status" data-preview-status>
        Loading the preview.
      </p>
    </div>
  ),
});

/** Reusable scenic glide for R4 / X3. Loads only the five approved routes. */
export function RouteGlide({
  routeId,
  coordinates = null,
  autoplay = false,
  onClose,
  force2d = false,
  bottomInset = 0,
}: {
  routeId: string;
  coordinates?: [number, number][] | null;
  autoplay?: boolean;
  onClose?: () => void;
  force2d?: boolean;
  bottomInset?: number;
}) {
  return (
    <RoutePreview
      routeId={routeId}
      coordinates={coordinates}
      recording={autoplay}
      onClose={onClose}
      force2d={force2d}
      bottomInset={bottomInset}
    />
  );
}

export default RouteGlide;
