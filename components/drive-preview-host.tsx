"use client";

import dynamic from "next/dynamic";
import { Component, type ErrorInfo, type ReactNode, useEffect, useSyncExternalStore } from "react";
import {
  closeDrivePreview,
  getDrivePreviewState,
  subscribeDrivePreview,
} from "@/lib/drive-preview";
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
  return (
    <>
      {onClose ? (
        <button
          type="button"
          data-testid="drive-player-close"
          className="absolute top-5 right-5 z-[130] h-12 rounded-full bg-raised px-5 text-[15px] font-semibold text-ink shadow-lg"
          onClick={onClose}
        >
          Close
        </button>
      ) : null}
      <RouteGlideLazy routeId={routeId} autoplay onClose={onClose} />
    </>
  );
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

function useDrivePreviewState() {
  return useSyncExternalStore(subscribeDrivePreview, getDrivePreviewState, () => ({
    active: null as string | null,
    warm: null as string | null,
  }));
}

function useIsClient() {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
}

/** Mount once in root layout. Every "Play the drive" button calls openDrivePreview(). */
export function DrivePreviewHost() {
  const { active, warm } = useDrivePreviewState();
  const mounted = useIsClient();
  const routeId = active ?? warm;
  const visible = Boolean(active);

  useEffect(() => {
    if (!visible) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeDrivePreview();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [visible]);

  if (!mounted || !routeId) return null;
  const route = getRoute(routeId);

  return (
    <div
      data-testid={visible ? "drive-player" : "drive-player-preload"}
      data-drive-route={routeId}
      data-drive-name={route?.name ?? ""}
      data-drive-warm={visible ? "0" : "1"}
      aria-hidden={!visible}
      className={
        visible
          ? "fixed inset-0 z-[90] bg-black"
          : "pointer-events-none fixed top-0 left-[-120vw] z-0 h-[100vh] w-[100vw] overflow-hidden opacity-0"
      }
    >
      <PreviewBoundary routeId={routeId}>
        {/* Keep capture=false so warm→open does not remount / reload tiles. */}
        <DriveFlythroughLazy routeId={routeId} onClose={closeDrivePreview} />
      </PreviewBoundary>
    </div>
  );
}
