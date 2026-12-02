"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlyoverStage, type GlideBridge } from "@/components/glide/flyover-stage";
import { LegTitle } from "@/components/glide/leg-title";
import { StreetStage } from "@/components/glide/street-stage";
import { LeafletStage } from "@/components/leaflet-stage";
import { Button } from "@/components/ui/button";
import {
  advancePlayback,
  createPlayback,
  scrubPlayback,
  setPlaybackPlaying,
  setPlaybackSpeed,
  type Playback,
} from "@/lib/glide-clock";
import { collectPanoramas, flyoverAvailable, googleMapsKey, headingLibrary, type PanoStep } from "@/lib/google-maps";
import { getGlideRoute, listGlideRoutes, sightDistances, type GlideRoute } from "@/lib/polyline";
import { buildGlide, headingDegrees, traceRoute, type GlidePose } from "@/lib/route-path";

const KEY_NOTE = "";
const LOADING = "";
const FLYOVER_FAILED = "";
const STREET_INSTEAD = "";

type Engine = "pending" | "flyover" | "street" | "fallback";
type Availability = "pending" | "yes" | "no";

function dedupePanos(panos: PanoStep[]) {
  const unique: PanoStep[] = [];
  for (const pano of panos) {
    if (unique.at(-1)?.panoId === pano.panoId) continue;
    unique.push(pano);
  }
  return unique;
}

function wantsMotion(recording: boolean) {
  if (recording) return true;
  return !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function RoutePreview({
  routeId,
  coordinates = null,
  onClose,
  recording = false,
  force2d = false,
}: {
  routeId: string;
  coordinates?: [number, number][] | null;
  onClose?: () => void;
  recording?: boolean;
  force2d?: boolean;
}) {
  const filmed = getGlideRoute(routeId);
  if (!filmed) return <MissingRoute routeId={routeId} onClose={onClose} recording={recording} />;
  const route =
    coordinates && coordinates.length >= 2 ? { ...filmed, coordinates, sights: [] } : filmed;
  return (
    <RoutePlayer
      key={`${route.routeId}:${coordinates?.length ?? 0}`}
      route={route}
      onClose={onClose}
      recording={recording}
      force2d={force2d}
    />
  );
}

function MissingRoute({
  routeId,
  onClose,
  recording,
}: {
  routeId: string;
  onClose?: () => void;
  recording: boolean;
}) {
  const routes = listGlideRoutes();
  return (
    <div
      className="fixed inset-0 z-50 flex flex-col justify-center bg-canvas px-4 md:px-8"
      data-route-preview
      data-preview-mode="fallback"
      data-preview-chrome={recording ? "hidden" : "visible"}
      data-preview-progress="0"
    >
      <p className="text-sm font-semibold text-muted">Route preview</p>
      <h2 className="mt-2 text-xl font-semibold">{routeId ? "Route unavailable" : "Pick a route"}</h2>
      <p className="mt-4 max-w-md text-base text-muted" role="status" data-preview-status>
        {routeId
          ? "This id is not one of the five approved scenic roads."
          : "Choose one of the five approved scenic roads."}
      </p>
      <ul className="mt-8 grid max-w-lg gap-3">
        {routes.map((route) => (
          <li key={route.routeId}>
            <a
              className="block rounded-control border border-line bg-raised px-4 py-3 text-base font-semibold text-ink hover:bg-raised-hover"
              href={`/preview?route=${encodeURIComponent(route.routeId)}`}
              data-preview-pick={route.routeId}
            >
              {route.name}
              <span className="mt-1 block text-sm font-normal text-muted">
                {route.durationMinutes != null ? `${route.durationMinutes} min` : "Scenic"} · +{route.extraMinutes} min
              </span>
            </a>
          </li>
        ))}
      </ul>
      {onClose ? (
        <div className="mt-8">
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function RoutePlayer({
  route,
  onClose,
  recording,
  force2d,
}: {
  route: GlideRoute;
  onClose?: () => void;
  recording: boolean;
  force2d: boolean;
}) {
  const placedSights = useMemo(() => sightDistances(route.coordinates, route.sights), [route]);
  const glide = useMemo(
    () =>
      buildGlide(route.coordinates, route.legs, {
        sights: placedSights,
        durationMinutes: route.durationMinutes,
      }),
    [route, placedSights],
  );
  const trace = useMemo(() => {
    const path = traceRoute(route.coordinates, route.legs, 90);
    const sightSamples = placedSights.map((sight) => ({
      lat: sight.lat,
      lng: sight.lng,
      distance: sight.distance,
      leg: sight.name,
      heading: 0,
    }));
    // Prefer sight panoramas, then sparse path samples for continuous street glide.
    const pathEvery = path.samples.filter((_, index) => index % 3 === 0);
    const merged = [...sightSamples, ...pathEvery].sort((a, b) => a.distance - b.distance);
    return { ...path, samples: merged.length > 0 ? merged : path.samples };
  }, [route, placedSights]);
  const key = googleMapsKey();
  const chrome = !recording;
  const [engine, setEngine] = useState<Engine>(force2d || !key ? "fallback" : "pending");
  const [note, setNote] = useState(force2d ? FLYOVER_FAILED : key ? LOADING : KEY_NOTE);
  const [canFlyover, setCanFlyover] = useState(false);
  const [canStreet, setCanStreet] = useState(false);
  const [panos, setPanos] = useState<PanoStep[]>([]);
  const [clock] = useState(() => {
    const playing = (!key || force2d) && wantsMotion(recording);
    return createPlayback(performance.now(), playing);
  });
  const playback = useRef(clock);
  const [ui, setUi] = useState(() => {
    const pose = glide.sample(clock.progress);
    return { progress: clock.progress, playing: clock.playing, speed: clock.speed, leg: pose.leg, pose };
  });
  const [awaitingPlay, setAwaitingPlay] = useState(() => !recording && !force2d && Boolean(key));

  const bridge = useRef<GlideBridge>({
    sample: glide.sample,
    durationMs: glide.durationMs,
    getProgress: () => playback.current.progress,
    getPlaying: () => playback.current.playing,
    getSpeed: () => playback.current.speed,
  });
  useEffect(() => {
    bridge.current.sample = glide.sample;
    bridge.current.durationMs = glide.durationMs;
  }, [glide]);

  const flyStatus = useRef<Availability>(force2d || !key ? "no" : "pending");
  const streetStatus = useRef<Availability>(force2d || !key ? "no" : "pending");
  const flyFailed = useRef(force2d);

  const show = useCallback(
    (next: Playback, pose?: GlidePose) => {
      playback.current = next;
      const frame = pose ?? glide.sample(next.progress);
      setUi({ progress: next.progress, playing: next.playing, speed: next.speed, leg: frame.leg, pose: frame });
    },
    [glide],
  );

  const begin = useCallback(() => {
    if (awaitingPlay || playback.current.playing || !wantsMotion(recording)) return;
    const now = performance.now();
    show({ ...playback.current, playing: true, updatedAt: now });
  }, [awaitingPlay, recording, show]);

  const playDrive = useCallback(() => {
    setAwaitingPlay(false);
    const now = performance.now();
    show(setPlaybackPlaying(playback.current, true, now, glide.durationMs));
  }, [glide, show]);

  const togglePlay = useCallback(() => {
    if (awaitingPlay) {
      playDrive();
      return;
    }
    const now = performance.now();
    show(setPlaybackPlaying(playback.current, !playback.current.playing, now, glide.durationMs));
  }, [awaitingPlay, glide, playDrive, show]);

  function scrub(progress: number) {
    const now = performance.now();
    const advanced = advancePlayback(playback.current, now, glide.durationMs);
    show(scrubPlayback(advanced, progress, now));
  }

  function toggleSpeed() {
    const now = performance.now();
    const speed = playback.current.speed === 1 ? 2 : 1;
    show(setPlaybackSpeed(playback.current, speed, now, glide.durationMs));
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose?.();
      const target = event.target;
      const typing =
        target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLButtonElement;
      if (event.key === " " && !typing) {
        event.preventDefault();
        togglePlay();
      }
    };
    window.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose, togglePlay]);

  useEffect(() => {
    let frame = 0;
    let lastUi = 0;
    let shownLeg = glide.sample(playback.current.progress).leg;
    let shownPlaying = playback.current.playing;
    let active = true;
    const loop = (now: number) => {
      if (!active) return;
      const next = advancePlayback(playback.current, now, glide.durationMs);
      playback.current = next;
      const pose = glide.sample(next.progress);
      if (pose.leg !== shownLeg || next.playing !== shownPlaying || now - lastUi > 100) {
        shownLeg = pose.leg;
        shownPlaying = next.playing;
        lastUi = now;
        setUi({ progress: next.progress, playing: next.playing, speed: next.speed, leg: pose.leg, pose });
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => {
      active = false;
      cancelAnimationFrame(frame);
    };
  }, [glide]);

  useEffect(() => {
    if (!key || force2d) return;
    let cancel = false;

    const settle = () => {
      if (cancel) return;
      if (!flyFailed.current && flyStatus.current === "yes") {
        setCanFlyover(true);
        setEngine("flyover");
        return;
      }
      if (!flyFailed.current && flyStatus.current === "pending") return;
      if (streetStatus.current === "yes") {
        setEngine("street");
        setNote(STREET_INSTEAD);
        return;
      }
      if (streetStatus.current === "pending") return;
      setEngine("fallback");
      setNote(FLYOVER_FAILED);
      begin();
    };

    void flyoverAvailable()
      .then((available) => {
        if (cancel || flyFailed.current) return;
        flyStatus.current = available ? "yes" : "no";
        settle();
      })
      .catch(() => {
        if (cancel) return;
        flyStatus.current = "no";
        settle();
      });

    void (async () => {
      try {
        const compute = (await headingLibrary()) ?? headingDegrees;
        const found = dedupePanos(await collectPanoramas(trace.samples, compute));
        if (cancel) return;
        if (found.length === 0) {
          streetStatus.current = "no";
        } else {
          streetStatus.current = "yes";
          setPanos(found);
          setCanStreet(true);
        }
      } catch {
        if (cancel) return;
        streetStatus.current = "no";
      }
      settle();
    })();

    return () => {
      cancel = true;
    };
  }, [key, force2d, trace, begin]);

  function onFlyoverError() {
    flyFailed.current = true;
    flyStatus.current = "no";
    setCanFlyover(false);
    if (streetStatus.current === "yes") {
      setEngine("street");
      setNote(STREET_INSTEAD);
      return;
    }
    if (streetStatus.current === "pending") {
      setEngine("fallback");
      setNote(LOADING);
      return;
    }
    setEngine("fallback");
    setNote(FLYOVER_FAILED);
    begin();
  }

  function onStreetError() {
    setCanStreet(false);
    setPanos([]);
    setEngine("fallback");
    setNote(key ? FLYOVER_FAILED : KEY_NOTE);
    begin();
  }

  const mode = engine === "pending" ? "fallback" : engine;
  const dialog = Boolean(onClose) && !recording;
  const showMap = engine === "fallback" || engine === "pending";
  const showInset = chrome && (engine === "flyover" || engine === "street");
  const streetOverlay = engine === "flyover" && ui.pose.view === "street" && panos.length > 0;
  const timing =
    ui.pose.etaMinutes != null
      ? `${ui.pose.etaMinutes} min left · +${route.extraMinutes} min`
      : `+${route.extraMinutes} min · ${Math.round(ui.progress * 100)}%`;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-canvas"
      role={dialog ? "dialog" : undefined}
      aria-modal={dialog ? true : undefined}
      aria-label={`Preview ${route.name}`}
      data-route-preview
      data-preview-mode={mode}
      data-preview-pending={engine === "pending" ? "1" : "0"}
      data-preview-chrome={chrome ? "visible" : "hidden"}
      data-preview-progress={Math.round(ui.progress * 1000)}
      data-preview-route={route.routeId}
      data-preview-view={ui.pose.view}
    >
      {chrome && !onClose ? (
        <header className="flex flex-wrap items-center justify-between gap-4 px-4 py-4 md:px-8">
          <div>
            <p className="text-sm font-semibold text-muted">Route preview</p>
            <h2 className="mt-2 text-xl font-semibold">{route.name}</h2>
            <p className="mt-2 text-sm text-muted" data-preview-eta>
              {timing}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            {canFlyover && canStreet ? (
              <>
                <Button
                  variant={engine === "flyover" ? "primary" : "secondary"}
                  aria-pressed={engine === "flyover"}
                  onClick={() => setEngine("flyover")}
                >
                  3D flyover
                </Button>
                <Button
                  variant={engine === "street" ? "primary" : "secondary"}
                  aria-pressed={engine === "street"}
                  onClick={() => setEngine("street")}
                >
                  Street level
                </Button>
              </>
            ) : null}
          </div>
        </header>
      ) : null}
      {chrome && onClose ? (
        <div className="relative z-30 flex h-[72px] shrink-0 items-center justify-between gap-4 px-4 md:px-8">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-muted">{route.name}</p>
            <p className="mt-1 truncate text-sm text-muted" data-preview-eta>
              {timing}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-3">
            {canFlyover && canStreet ? (
              <>
                <Button
                  variant={engine === "flyover" ? "primary" : "secondary"}
                  aria-pressed={engine === "flyover"}
                  onClick={() => setEngine("flyover")}
                >
                  3D flyover
                </Button>
                <Button
                  variant={engine === "street" ? "primary" : "secondary"}
                  aria-pressed={engine === "street"}
                  onClick={() => setEngine("street")}
                >
                  Street level
                </Button>
              </>
            ) : null}
            <Button variant="secondary" autoFocus={!awaitingPlay} onClick={onClose} data-testid="preview-close">
              Close
            </Button>
          </div>
        </div>
      ) : null}
      <div className="relative min-h-0 flex-1 overflow-hidden">
        {showMap || (engine === "street" && panos.length === 0) ? (
          <LeafletStage coordinates={route.coordinates} focus={ui.pose} glideMs={ui.playing ? 120 : 0} follow={engine !== "fallback"} />
        ) : null}
        {engine === "flyover" ? (
          <FlyoverStage
            coordinates={route.coordinates}
            label={`Flyover of ${route.name}`}
            bridge={bridge}
            onReady={() => {
              setNote("");
              if (recording) begin();
            }}
            onError={onFlyoverError}
          />
        ) : null}
        {(engine === "street" || streetOverlay) && panos.length > 0 ? (
          <div
            className="absolute inset-0 z-[5] transition-opacity duration-[600ms] ease-out"
            style={{ opacity: streetOverlay || engine === "street" ? 1 : 0 }}
            data-street-overlay={streetOverlay ? "1" : "0"}
          >
            <StreetStage
              panos={panos}
              distance={ui.pose.distance}
              onReady={() => {
                if (engine === "street") begin();
              }}
              onError={onStreetError}
            />
          </div>
        ) : null}
        {showInset ? (
          <div className="pointer-events-none absolute right-4 bottom-4 z-10 hidden h-32 w-48 overflow-hidden rounded-card border border-line md:block">
            <LeafletStage coordinates={route.coordinates} focus={ui.pose} glideMs={ui.playing ? 120 : 0} follow={false} />
          </div>
        ) : null}
        <div className="pointer-events-none absolute bottom-4 left-4 z-20 flex max-w-[70%] flex-col gap-4">
          <LegTitle leg={ui.leg} />
          {!chrome && note ? (
            <p className="inline-block max-w-full rounded-card bg-canvas px-4 py-2 text-sm font-semibold text-muted" role="status" data-preview-status>
              {note}
            </p>
          ) : null}
        </div>
      </div>
      {chrome ? (
        <footer className="px-4 py-4 md:px-8">
          {note ? (
            <p className="mb-4 text-sm text-muted" role="status" data-preview-status>
              {note}
            </p>
          ) : null}
          <input
            type="range"
            min={0}
            max={1000}
            step={1}
            value={Math.round(ui.progress * 1000)}
            aria-label="Route preview"
            aria-valuemin={0}
            aria-valuemax={1000}
            aria-valuenow={Math.round(ui.progress * 1000)}
            onChange={(event) => scrub(Number(event.target.value) / 1000)}
            className="h-12 w-full cursor-pointer accent-maize"
          />
          <div className="mt-4 flex flex-wrap items-center gap-4">
            <Button onClick={togglePlay} autoFocus={awaitingPlay} data-preview-play>
              {awaitingPlay ? "Play the drive" : ui.playing ? "Pause" : "Play the drive"}
            </Button>
            <Button variant="secondary" aria-label="Playback speed" aria-pressed={ui.speed === 2} onClick={toggleSpeed}>
              {ui.speed === 2 ? "2×" : "1×"}
            </Button>
          </div>
        </footer>
      ) : null}
    </div>
  );
}
