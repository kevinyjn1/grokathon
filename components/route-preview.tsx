"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { LeafletStage } from "@/components/leaflet-stage";
import { Button } from "@/components/ui/button";
import { getRoute } from "@/lib/catalog";
import {
  collectPanoramas,
  createFlyover,
  createStreetView,
  flyoverAvailable,
  googleMapsKey,
  headingLibrary,
  type PanoStep,
} from "@/lib/google-maps";
import { headingDegrees, traceRoute, type PathSample } from "@/lib/route-path";

const STEP_MS = 1500;
const KEY_NOTE = "Add a Google Maps key for street view.";

export function RoutePreview({ routeId, onClose }: { routeId: string; onClose: () => void }) {
  const route = getRoute(routeId);
  const trace = useMemo(
    () => (route ? traceRoute(route.coordinates, route.legs) : traceRoute([], [])),
    [route],
  );
  const key = googleMapsKey();
  const [engine, setEngine] = useState<"loading" | "street" | "fallback">(key ? "loading" : "fallback");
  const [view, setView] = useState<"street" | "3d">("street");
  const [can3d, setCan3d] = useState(false);
  const [panos, setPanos] = useState<PanoStep[]>([]);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(true);
  const indexRef = useRef(0);
  const [note, setNote] = useState(key ? "" : KEY_NOTE);
  const streetRef = useRef<HTMLDivElement>(null);
  const threeRef = useRef<HTMLDivElement>(null);
  const showPano = useRef<((step: PanoStep) => void) | null>(null);
  const flyover = useRef<{ fly: (step: PathSample) => void; destroy: () => void } | null>(null);

  const steps: PathSample[] = engine === "street" && view === "3d" ? trace.vertices : engine === "street" ? panos : trace.samples;
  const step = steps[Math.min(index, Math.max(steps.length - 1, 0))] ?? null;
  const progress = steps.length > 1 ? index / (steps.length - 1) : 0;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose]);

  useEffect(() => {
    if (!key || !route) return;
    let cancelled = false;
    const fail = (message: string) => {
      if (cancelled) return;
      setEngine("fallback");
      setNote(message);
      setCan3d(false);
    };
    void (async () => {
      try {
        const compute = (await headingLibrary()) ?? headingDegrees;
        const found = await collectPanoramas(trace.samples, compute);
        if (cancelled) return;
        if (found.length === 0) {
          fail("No street-level imagery on this road.");
          return;
        }
        setPanos(found);
        setEngine("street");
        setIndex(0);
        const available = await flyoverAvailable();
        if (!cancelled) setCan3d(available);
      } catch {
        fail(KEY_NOTE);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [key, route, trace.samples]);

  useEffect(() => {
    if (engine !== "street") return;
    const container = streetRef.current;
    if (!container || panos.length === 0) return;
    let cancelled = false;
    void createStreetView(container)
      .then((panorama) => {
        if (cancelled) return;
        showPano.current = panorama.show;
        panorama.show(panos[0]);
      })
      .catch(() => {
        if (!cancelled) {
          setEngine("fallback");
          setNote(KEY_NOTE);
        }
      });
    return () => {
      cancelled = true;
      showPano.current = null;
    };
  }, [engine, panos]);

  useEffect(() => {
    if (engine !== "street" || view !== "street") return;
    const current = panos[index];
    if (current) showPano.current?.(current);
  }, [engine, view, index, panos]);

  useEffect(() => {
    if (view !== "3d" || engine !== "street") return;
    const container = threeRef.current;
    const first = trace.vertices[0];
    if (!container || !first) return;
    let cancelled = false;
    void createFlyover(container, first)
      .then((created) => {
        if (cancelled || !created) {
          created?.destroy();
          if (!cancelled) {
            setCan3d(false);
            setView("street");
          }
          return;
        }
        flyover.current = created;
        created.fly(trace.vertices[Math.min(index, trace.vertices.length - 1)] ?? first);
      })
      .catch(() => {
        if (!cancelled) {
          setCan3d(false);
          setView("street");
        }
      });
    return () => {
      cancelled = true;
      flyover.current?.destroy();
      flyover.current = null;
    };
    // Recreate only when the 3D view opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, engine, routeId]);

  useEffect(() => {
    if (view !== "3d") return;
    const current = trace.vertices[index];
    if (current) flyover.current?.fly(current);
  }, [view, index, trace.vertices]);

  useEffect(() => {
    indexRef.current = index;
  }, [index]);

  useEffect(() => {
    if (!playing || steps.length < 2) return;
    const timer = window.setInterval(() => {
      if (indexRef.current >= steps.length - 1) {
        setPlaying(false);
        return;
      }
      setIndex(indexRef.current + 1);
    }, STEP_MS);
    return () => window.clearInterval(timer);
  }, [playing, steps.length]);

  if (!route) return null;

  function togglePlay() {
    if (playing) {
      setPlaying(false);
      return;
    }
    if (steps.length > 0 && index >= steps.length - 1) setIndex(0);
    setPlaying(true);
  }

  function toggle3d() {
    setIndex(0);
    setPlaying(true);
    setView((current) => (current === "3d" ? "street" : "3d"));
  }

  const mode = engine === "street" ? view : "fallback";

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-canvas" role="dialog" aria-modal="true" aria-label={`Preview ${route.name}`} data-route-preview data-preview-mode={mode}>
      <header className="flex items-center justify-between gap-4 px-4 py-4 md:px-8">
        <div>
          <p className="text-sm font-semibold text-muted">Preview</p>
          <h2 className="mt-2 text-xl font-semibold">{route.name}</h2>
        </div>
        <div className="flex items-center gap-4">
          {can3d ? (
            <Button variant={view === "3d" ? "primary" : "secondary"} aria-pressed={view === "3d"} onClick={toggle3d}>
              3D flyover
            </Button>
          ) : null}
          <Button variant="secondary" autoFocus onClick={onClose}>
            Close
          </Button>
        </div>
      </header>
      <div className="relative min-h-0 flex-1">
        {engine === "street" ? <div ref={streetRef} className={view === "street" ? "absolute inset-0" : "hidden"} /> : null}
        {engine === "street" ? <div ref={threeRef} className={view === "3d" ? "absolute inset-0" : "hidden"} /> : null}
        {engine !== "street" ? (
          <LeafletStage coordinates={route.coordinates} focus={step} glideMs={playing ? STEP_MS : 0} follow />
        ) : null}
        {engine === "street" ? (
          <div className="pointer-events-none absolute right-4 bottom-4 z-10 h-32 w-48 overflow-hidden rounded-card border border-line">
            <LeafletStage coordinates={route.coordinates} focus={step} glideMs={0} follow={false} />
          </div>
        ) : null}
        <div className="pointer-events-none absolute bottom-4 left-4 z-20 max-w-[70%]">
          <p className="inline-block rounded-card bg-canvas px-4 py-2 text-headline font-semibold" data-preview-leg>
            {step?.leg ?? route.legs[0]}
          </p>
        </div>
      </div>
      <footer className="px-4 py-4 md:px-8">
        {note ? (
          <p className="mb-4 text-sm text-muted" role="status">
            {note}
          </p>
        ) : null}
        <div
          className="h-2 overflow-hidden rounded-control bg-raised"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress * 100)}
          aria-label="Route preview"
        >
          <div className="h-full bg-maize motion-safe:transition-[width] motion-safe:duration-[1500ms]" style={{ width: `${progress * 100}%` }} />
        </div>
        <div className="mt-4">
          <Button onClick={togglePlay}>{playing ? "Pause" : "Play"}</Button>
        </div>
      </footer>
    </div>
  );
}
