"use client";

import dynamic from "next/dynamic";
import { Component, type ErrorInfo, type ReactNode, useEffect, useState, useSyncExternalStore } from "react";
import { closeDrivePreview, getDrivePreviewRouteId, subscribeDrivePreview } from "@/lib/drive-preview";
import { getRoute } from "@/lib/catalog";

type PreviewProps = { routeId: string; onClose?: () => void };

const RouteGlideLazy = dynamic(
  () => import("@/components/glide/route-glide").then((mod) => mod.RouteGlide),
  {
    ssr: false,
    loading: () => <div className="fixed inset-0 z-[90] bg-black" />,
  },
);

function GlideFallback({ routeId, onClose }: PreviewProps) {
  return <RouteGlideLazy routeId={routeId} autoplay onClose={onClose} />;
}

const DriveFlythroughLazy = dynamic(
  () =>
    import("@/components/drive-flythrough")
      .then((mod) => {
        if (!mod?.DriveFlythrough) throw new Error("DriveFlythrough missing");
        return mod.DriveFlythrough;
      })
      .catch(() => GlideFallback),
  {
    ssr: false,
    loading: () => <div className="fixed inset-0 z-[90] bg-black" />,
  },
);

class PreviewBoundary extends Component<
  { routeId: string; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Fall back to RouteGlide; never 500 the host page.
  }

  componentDidUpdate(prevProps: { routeId: string }) {
    if (prevProps.routeId !== this.props.routeId && this.state.failed) {
      this.setState({ failed: false });
    }
  }

  render() {
    if (this.state.failed) {
      return <GlideFallback routeId={this.props.routeId} onClose={closeDrivePreview} />;
    }
    return this.props.children;
  }
}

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
    <div
      data-testid="drive-player"
      data-drive-route={routeId}
      data-drive-name={route?.name ?? ""}
      className="fixed inset-0 z-[90] bg-black"
    >
      <div className="pointer-events-none absolute top-0 right-0 left-0 z-[130] flex items-start justify-between gap-3 px-5 pt-5">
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
      <PreviewBoundary routeId={routeId}>
        <DriveFlythroughLazy routeId={routeId} onClose={closeDrivePreview} />
      </PreviewBoundary>
    </div>
  );
}
