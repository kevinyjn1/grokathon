"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { BackButton } from "@/components/back-button";
import { playableRouteId } from "@/lib/drive-preview";
import { googleMapsKey, loadGoogleMaps } from "@/lib/google-maps";
import { getGlideRoute, sightDistances } from "@/lib/polyline";
import {
  buildFlythroughPath,
  createPoseSmoother,
  seekPose,
  type FlythroughPath,
  type SmoothedPose,
} from "./flythrough-path";
import "./flythrough.css";

const TILT_DEG = 66;
const STEADY_TIMEOUT_MS = 9000;
const STEADY_HOLD_MS = 600;
const FADE_MS = 500;
const PREWARM_STEP_MS = 350;
const PREWARM_STEADY_TIMEOUT_MS = 4000;
const SIGHT_RADIUS_M = 220;
const LINE_UNDERLAY = "rgba(255,203,5,0.28)";
const LINE_CORE = "#FFD84D";

type Map3D = HTMLElement & {
  mode?: string;
  center?: { lat: number; lng: number; altitude: number };
  heading?: number;
  tilt?: number;
  range?: number;
  roll?: number;
  defaultUIHidden?: boolean;
  gestureHandling?: string;
  qualityMode?: string;
};

type FlythroughApi = {
  ready: boolean;
  steady: boolean;
  durationMs: number;
  progress: number;
  seek: (p: number) => void;
  play: () => void;
  pause: () => void;
};

declare global {
  interface Window {
    __flythrough?: FlythroughApi;
  }
}

export type DriveFlythroughProps = {
  routeId: string;
  line?: [number, number][] | null;
  onClose: () => void;
  capture?: boolean;
};

function applyCamera(map: Map3D, pose: SmoothedPose, rangeM: number) {
  map.center = { lat: pose.lat, lng: pose.lng, altitude: pose.altitude };
  map.heading = pose.heading;
  map.tilt = TILT_DEG;
  map.range = rangeM;
  map.roll = 0;
}

export function DriveFlythrough({ routeId, line = null, onClose, capture = false }: DriveFlythroughProps) {
  const glideId = useMemo(() => playableRouteId(routeId), [routeId]);
  const route = useMemo(() => getGlideRoute(glideId), [glideId]);
  const driveLine = line && line.length >= 2 ? line : null;
  const path = useMemo(() => {
    if (!route) return null;
    if (driveLine) return buildFlythroughPath(driveLine);
    return buildFlythroughPath(route.coordinates, glideId, route.sights);
  }, [route, glideId, driveLine]);
  const sights = useMemo(() => {
    if (!route || !path || driveLine) return [] as Array<{ name: string; distance: number }>;
    const placed = sightDistances(route.coordinates, route.sights);
    if (placed.length > 0) return placed.map((s) => ({ name: s.name, distance: s.distance }));
    return route.sights.map((sight) => {
      let best = { distance: 0, gap: Number.POSITIVE_INFINITY };
      for (const sample of path.samples) {
        const gap =
          Math.hypot(sample.lat - sight.lat, sample.lng - sight.lng) * 111_320;
        if (gap < best.gap) best = { distance: sample.distance, gap };
      }
      return { name: sight.name, distance: best.distance };
    });
  }, [route, path, driveLine]);

  const hostRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<Map3D | null>(null);
  const pathRef = useRef<FlythroughPath | null>(null);
  const smootherRef = useRef<ReturnType<typeof createPoseSmoother> | null>(null);
  const progressFillRef = useRef<HTMLDivElement>(null);
  const captionRef = useRef<HTMLDivElement>(null);
  const captionTextRef = useRef<string | null>(null);
  const rafRef = useRef(0);
  const playingRef = useRef(false);
  const progressRef = useRef(0);
  const elapsedRef = useRef(0);
  const lastTsRef = useRef(0);
  const readyRef = useRef(false);
  const steadyRef = useRef(false);
  const finishedRef = useRef(false);

  const missing = !route || !path;
  const [unavailable, setUnavailable] = useState(missing);
  const [loading, setLoading] = useState(!missing);
  const [fading, setFading] = useState(false);
  const [finished, setFinished] = useState(false);

  useEffect(() => {
    pathRef.current = path;
  }, [path]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !capture) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, capture]);

  // Warm mounts with capture=true (no autoplay). When Play opens, start the glide.
  useEffect(() => {
    if (capture) return;
    window.__flythrough?.play?.();
  }, [capture]);

  useEffect(() => {
    if (!route || !path) return;
    const drawn = driveLine ?? route.coordinates;
    const activePath = path;

    let cancelled = false;
    let map: Map3D | null = null;
    let steadyTimer = 0;
    let holdTimer = 0;
    let fadeTimer = 0;
    let prewarmTimer = 0;
    let postWarmTimer = 0;
    let phase: "initial" | "holding" | "prewarm" | "awaiting-post-warm" | "ready" = "initial";
    let steadyHandler: ((event: Event) => void) | null = null;
    let errorHandler: (() => void) | null = null;
    readyRef.current = false;
    steadyRef.current = false;
    finishedRef.current = false;
    playingRef.current = false;
    progressRef.current = 0;
    elapsedRef.current = 0;
    lastTsRef.current = 0;

    const rangeM = activePath.cameraRangeM;

    const api: FlythroughApi = {
      ready: false,
      steady: false,
      durationMs: activePath.durationMs,
      progress: 0,
      seek(p: number) {
        const current = pathRef.current;
        const target = mapRef.current;
        if (!current || !target) return;
        const clamped = Math.min(1, Math.max(0, p));
        progressRef.current = clamped;
        elapsedRef.current = clamped * current.durationMs;
        api.progress = clamped;
        paintProgress(progressFillRef.current, clamped);
        const pose = seekPose(current, clamped);
        smootherRef.current?.reset(pose);
        applyCamera(target, pose, current.cameraRangeM);
        paintCaption(current, clamped, sights, captionRef.current, captionTextRef);
        if (clamped >= 1) {
          finishedRef.current = true;
          setFinished(true);
          playingRef.current = false;
        } else {
          finishedRef.current = false;
          setFinished(false);
        }
      },
      play() {
        if (!readyRef.current || finishedRef.current) return;
        playingRef.current = true;
        lastTsRef.current = 0;
        bumpLoop();
      },
      pause() {
        playingRef.current = false;
      },
    };

    function bumpLoop() {
      if (rafRef.current) return;
      rafRef.current = requestAnimationFrame(tick);
    }

    function tick(now: number) {
      rafRef.current = 0;
      const current = pathRef.current;
      const target = mapRef.current;
      const smoother = smootherRef.current;
      if (!current || !target || !smoother) return;

      if (playingRef.current) {
        if (lastTsRef.current === 0) lastTsRef.current = now;
        const dtMs = Math.min(64, Math.max(0, now - lastTsRef.current));
        lastTsRef.current = now;
        elapsedRef.current = Math.min(current.durationMs, elapsedRef.current + dtMs);
        const p = current.durationMs <= 0 ? 1 : elapsedRef.current / current.durationMs;
        progressRef.current = p;
        api.progress = p;
        paintProgress(progressFillRef.current, p);

        const distance = current.progressToDistance(p);
        const point = current.pointAt(distance);
        const heading = current.headingTarget(distance);
        const altitude = current.elevationAt(distance);
        const pose = smoother.step(
          { lat: point.lat, lng: point.lng, altitude, heading },
          dtMs / 1000,
        );
        applyCamera(target, pose, current.cameraRangeM);
        paintCaption(current, p, sights, captionRef.current, captionTextRef);

        if (p >= 1) {
          playingRef.current = false;
          finishedRef.current = true;
          setFinished(true);
        }
      }

      if (playingRef.current) bumpLoop();
    }

    function publish() {
      window.__flythrough = api;
    }

    publish();

    async function mount() {
      try {
        const key = googleMapsKey();
        if (!key) throw new Error("missing key");
        const importLibrary = await loadGoogleMaps(key);
        const maps3d = await importLibrary("maps3d");
        const Element = maps3d.Map3DElement as (new (options?: object) => Map3D) | undefined;
        if (cancelled) return;
        if (!Element || !hostRef.current) throw new Error("Map3DElement missing");

        const startDistance = activePath.progressToDistance(0);
        const start = activePath.pointAt(startDistance);
        const startHeading = activePath.headingTarget(startDistance);
        const startAltitude = activePath.elevationAt(startDistance);
        const startPose: SmoothedPose = {
          lat: start.lat,
          lng: start.lng,
          altitude: startAltitude,
          heading: startHeading,
        };
        smootherRef.current = createPoseSmoother(startPose);

        map = new Element({
          center: { lat: start.lat, lng: start.lng, altitude: startAltitude },
          heading: startHeading,
          tilt: TILT_DEG,
          range: rangeM,
          roll: 0,
          mode: "SATELLITE",
          defaultUIHidden: true,
        });
        try {
          map.mode = "SATELLITE";
        } catch {
          map.mode = "HYBRID";
        }
        if (capture) {
          try {
            map.qualityMode = "FIDELITY";
          } catch {
            // qualityMode is beta-only
          }
        }
        map.defaultUIHidden = true;
        map.style.width = "100%";
        map.style.height = "100%";
        map.style.display = "block";
        hostRef.current.replaceChildren(map);
        mapRef.current = map;
        applyCamera(map, startPose, rangeM);

        const Polyline = maps3d.Polyline3DElement as (new (options?: object) => HTMLElement) | undefined;
        if (Polyline && drawn.length > 1) {
          const appendGlowLine = (
            linePath: Array<{ lat: number; lng: number; altitude?: number }>,
            altitudeMode: string,
          ) => {
            const underlay = new Polyline({
              path: linePath,
              altitudeMode,
              drawsOccludedSegments: true,
              strokeColor: LINE_UNDERLAY,
              strokeWidth: 26,
            });
            const core = new Polyline({
              path: linePath,
              altitudeMode,
              drawsOccludedSegments: true,
              strokeColor: LINE_CORE,
              strokeWidth: 7,
            });
            map!.append(underlay);
            map!.append(core);
          };
          try {
            appendGlowLine(
              drawn.map(([lat, lng]) => ({ lat, lng })),
              "CLAMP_TO_GROUND",
            );
          } catch {
            try {
              appendGlowLine(
                drawn.map(([lat, lng]) => ({ lat, lng, altitude: 2 })),
                "RELATIVE_TO_GROUND",
              );
            } catch {
              // camera still runs without the line
            }
          }
        }

        const beginFlight = () => {
          if (cancelled || readyRef.current) return;
          phase = "ready";
          readyRef.current = true;
          api.ready = true;
          publish();
          setFading(true);
          fadeTimer = window.setTimeout(() => {
            if (cancelled) return;
            setLoading(false);
            setFading(false);
            if (!capture) {
              playingRef.current = true;
              lastTsRef.current = 0;
              bumpLoop();
            }
          }, FADE_MS);
        };

        const delay = (ms: number) =>
          new Promise<void>((resolve) => {
            prewarmTimer = window.setTimeout(resolve, ms);
          });

        const runPreWarm = async () => {
          const current = pathRef.current;
          const target = mapRef.current;
          if (!current || !target) {
            beginFlight();
            return;
          }
          phase = "prewarm";
          for (const p of [0.08, 0.04] as const) {
            if (cancelled) return;
            const pose = seekPose(current, p);
            smootherRef.current?.reset(pose);
            applyCamera(target, pose, current.cameraRangeM);
            await delay(PREWARM_STEP_MS);
          }
          if (cancelled) return;
          phase = "awaiting-post-warm";
          postWarmTimer = window.setTimeout(() => {
            if (cancelled || phase !== "awaiting-post-warm") return;
            beginFlight();
          }, PREWARM_STEADY_TIMEOUT_MS);
          const pose0 = seekPose(current, 0);
          smootherRef.current?.reset(pose0);
          applyCamera(target, pose0, current.cameraRangeM);
        };

        const onFirstSteady = () => {
          if (cancelled || phase !== "initial") return;
          phase = "holding";
          steadyRef.current = true;
          api.steady = true;
          publish();
          window.clearTimeout(steadyTimer);
          holdTimer = window.setTimeout(() => {
            if (cancelled) return;
            if (capture) {
              beginFlight();
            } else {
              void runPreWarm();
            }
          }, STEADY_HOLD_MS);
        };

        const onPostWarmSteady = () => {
          if (cancelled || phase !== "awaiting-post-warm") return;
          window.clearTimeout(postWarmTimer);
          beginFlight();
        };

        steadyHandler = (event: Event) => {
          const typed = event as Event & { isSteady?: boolean; detail?: { isSteady?: boolean } };
          const isSteady = typed.isSteady ?? typed.detail?.isSteady;
          if (isSteady === false) {
            steadyRef.current = false;
            api.steady = false;
            publish();
            return;
          }
          if (isSteady === true || isSteady === undefined) {
            steadyRef.current = true;
            api.steady = true;
            publish();
            if (phase === "initial") onFirstSteady();
            else if (phase === "awaiting-post-warm") onPostWarmSteady();
          }
        };
        errorHandler = () => {
          if (cancelled) return;
          setUnavailable(true);
          setLoading(false);
        };

        map.addEventListener("gmp-steadychange", steadyHandler);
        map.addEventListener("gmp-error", errorHandler);
        steadyTimer = window.setTimeout(onFirstSteady, STEADY_TIMEOUT_MS);
      } catch (err) {
        if (cancelled) return;
        console.error("[flythrough] mount failed", err);
        setUnavailable(true);
        setLoading(false);
      }
    }

    void mount();

    return () => {
      cancelled = true;
      playingRef.current = false;
      window.clearTimeout(steadyTimer);
      window.clearTimeout(holdTimer);
      window.clearTimeout(fadeTimer);
      window.clearTimeout(prewarmTimer);
      window.clearTimeout(postWarmTimer);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
      if (map && steadyHandler) map.removeEventListener("gmp-steadychange", steadyHandler);
      if (map && errorHandler) map.removeEventListener("gmp-error", errorHandler);
      map?.remove();
      mapRef.current = null;
      if (hostRef.current) hostRef.current.replaceChildren();
      if (window.__flythrough === api) delete window.__flythrough;
    };
    // capture only toggles chrome; keep it out of deps so warm→open does not reload tiles.
  }, [route, path, sights, driveLine]);

  function replay() {
    const current = pathRef.current;
    const target = mapRef.current;
    if (!current || !target) return;
    finishedRef.current = false;
    setFinished(false);
    progressRef.current = 0;
    elapsedRef.current = 0;
    paintProgress(progressFillRef.current, 0);
    const pose = seekPose(current, 0);
    smootherRef.current?.reset(pose);
    applyCamera(target, pose, current.cameraRangeM);
    captionTextRef.current = null;
    if (captionRef.current) {
      captionRef.current.textContent = "";
      captionRef.current.classList.remove("is-visible");
    }
    if (window.__flythrough) window.__flythrough.progress = 0;
    window.__flythrough?.play();
  }

  if (!route) {
    return (
      <div className="flythrough" role="dialog" aria-modal="true" aria-label="Drive flythrough">
        {!capture ? <BackButton onClick={onClose} layer="player" /> : null}
        <div className="flythrough__fallback">
          <p>Route not found.</p>
          <button type="button" className="flythrough__action" onClick={onClose} data-testid="flythrough-close">
            Close
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`flythrough${capture ? " flythrough--capture" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label={`Drive flythrough: ${route.name}`}
      data-testid="drive-flythrough"
      data-path-start={path ? `${path.samples[0]?.lat.toFixed(5)},${path.samples[0]?.lng.toFixed(5)}` : ""}
      data-path-end={
        path && path.samples.length
          ? `${path.samples[path.samples.length - 1]?.lat.toFixed(5)},${path.samples[path.samples.length - 1]?.lng.toFixed(5)}`
          : ""
      }
    >
      <div className="flythrough__progress-track" aria-hidden>
        <div ref={progressFillRef} className="flythrough__progress-fill" />
      </div>

      {!capture ? <BackButton onClick={onClose} layer="player" /> : null}

      <div className="flythrough__top-left">
        <p className="flythrough__route-name">{route.name}</p>
      </div>

      {!capture ? (
        <button
          type="button"
          className="flythrough__close"
          data-testid="flythrough-close"
          aria-label="Close"
          onClick={onClose}
        >
          Close
        </button>
      ) : null}

      <div ref={hostRef} className="flythrough__map" style={{ pointerEvents: "none" }} />

      <div ref={captionRef} className="flythrough__caption" aria-live="polite" />

      {loading && !unavailable ? (
        <div className={`flythrough__loading${fading ? " is-fading" : ""}`} role="status">
          <div className="skeleton flythrough__loading-fill" aria-hidden />
          <p className="flythrough__loading-label">Loading the 3D city</p>
          <div className="flythrough__shimmer" aria-hidden />
        </div>
      ) : null}

      {unavailable ? (
        <div className="flythrough__fallback">
          <p>3D view unavailable on this device</p>
          {!capture ? (
            <button type="button" className="flythrough__action" onClick={onClose} data-testid="flythrough-close">
              Close
            </button>
          ) : null}
        </div>
      ) : null}

      {finished && !capture ? (
        <div className="flythrough__end">
          <div className="flythrough__actions">
            <button type="button" className="flythrough__action" data-testid="flythrough-replay" onClick={replay}>
              Replay
            </button>
            <button type="button" className="flythrough__action flythrough__action--ghost" onClick={onClose}>
              Close
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function paintProgress(el: HTMLDivElement | null, p: number) {
  if (!el) return;
  el.style.width = `${Math.min(1, Math.max(0, p)) * 100}%`;
}

function paintCaption(
  path: FlythroughPath,
  progress: number,
  sights: Array<{ name: string; distance: number }>,
  el: HTMLDivElement | null,
  textRef: { current: string | null },
) {
  if (!el) return;
  const distance = path.progressToDistance(progress);
  let best: { name: string; gap: number } | null = null;
  for (const sight of sights) {
    const gap = Math.abs(sight.distance - distance);
    if (gap <= SIGHT_RADIUS_M && (!best || gap < best.gap)) {
      best = { name: sight.name, gap };
    }
  }
  const next = best?.name ?? null;
  if (next === textRef.current) {
    if (next) el.classList.add("is-visible");
    else el.classList.remove("is-visible");
    return;
  }
  textRef.current = next;
  if (next) {
    el.textContent = next;
    el.classList.add("is-visible");
  } else {
    el.classList.remove("is-visible");
  }
}

export default DriveFlythrough;
