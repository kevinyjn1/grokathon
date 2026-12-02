"use client";

import dynamic from "next/dynamic";
import { Component, type ErrorInfo, type ReactNode, useEffect, useState, useSyncExternalStore } from "react";
import {
  closeDrivePreview,
  getDrivePreviewServerState,
  getDrivePreviewState,
  subscribeDrivePreview,
} from "@/lib/drive-preview";
import { getRoute } from "@/lib/catalog";

type PreviewProps = { routeId: string; line?: [number, number][] | null; onClose?: () => void };

const RouteGlideLazy = dynamic(
  () => import("@/components/glide/route-glide").then((mod) => mod.RouteGlide),
  {
    ssr: false,
    loading: () => <div className="h-full w-full bg-black" />,
  },
);

function GlideFallback({ routeId, line = null, onClose }: PreviewProps) {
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
      <RouteGlideLazy routeId={routeId} coordinates={line} autoplay onClose={onClose} />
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
    loading: () => <div className="h-full w-full bg-black" />,
  },
);

class PreviewBoundary extends Component<
  { routeId: string; line: [number, number][] | null; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Fall back to RouteGlide; never 500 the host page.
  }

  componentDidUpdate(prevProps: { routeId: string; line: [number, number][] | null }) {
    if ((prevProps.routeId !== this.props.routeId || prevProps.line !== this.props.line) && this.state.failed) {
      this.setState({ failed: false });
    }
  }

  render() {
    if (this.state.failed) {
      return <GlideFallback routeId={this.props.routeId} line={this.props.line} onClose={closeDrivePreview} />;
    }
    return this.props.children;
  }
}

function useDrivePreviewState() {
  return useSyncExternalStore(subscribeDrivePreview, getDrivePreviewState, getDrivePreviewServerState);
}

const clientSubscribe = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;

function useIsClient() {
  return useSyncExternalStore(clientSubscribe, clientSnapshot, serverSnapshot);
}

/** Mount once in root layout. Every "Play the drive" button calls openDrivePreview(). */
export function DrivePreviewHost() {
  const { active, warm, line } = useDrivePreviewState();
  const mounted = useIsClient();
  const routeId = active ?? warm;
  const visible = Boolean(active);
  const river = routeId === "huron-river-drive";
  const [dock, setDock] = useState(0);

  useEffect(() => {
    if (!visible || !river) return;
    const tabs = document.querySelector("[data-testid='phone-tabs']");
    if (!tabs) return;
    const measure = () => setDock(Math.round(tabs.getBoundingClientRect().height));
    const frame = requestAnimationFrame(measure);
    window.addEventListener("resize", measure);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", measure);
    };
  }, [river, visible]);

  useEffect(() => {
    if (!visible) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeDrivePreview();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [visible]);

  useEffect(() => {
    if (!routeId) return;
    // Kick the Maps bootstrap as soon as a route is warmed.
    void import("@/lib/google-maps")
      .then((mod) => {
        const key = mod.googleMapsKey?.() ?? "";
        if (!key) return null;
        return mod.loadGoogleMaps(key);
      })
      .catch(() => null);
  }, [routeId]);

  if (!mounted || !routeId) return null;
  const route = getRoute(routeId);

  return (
    <div
      data-testid={visible ? "drive-player" : "drive-player-preload"}
      data-drive-route={routeId}
      data-drive-name={route?.name ?? ""}
      data-drive-warm={visible ? "0" : "1"}
      aria-hidden={!visible}
      inert={!visible}
      className={
        visible
          ? "fixed inset-x-0 top-0 z-[1300] bg-black"
          : "pointer-events-none fixed top-0 left-[-2000px] z-0 h-[844px] w-[390px] overflow-hidden opacity-0"
      }
      style={visible ? { bottom: dock } : undefined}
    >
      <PreviewBoundary routeId={routeId} line={line}>
        {river ? (
          visible ? (
            <RouteGlideLazy
              routeId={routeId}
              coordinates={line}
              onClose={closeDrivePreview}
              bottomInset={dock}
            />
          ) : null
        ) : (
          <DriveFlythroughLazy routeId={routeId} line={line} onClose={closeDrivePreview} capture={!visible} />
        )}
      </PreviewBoundary>
    </div>
  );
}
