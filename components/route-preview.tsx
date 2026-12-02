"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DriveMoment } from "@/components/glide/drive-moment";
import { FlyoverStage, type GlideBridge } from "@/components/glide/flyover-stage";
import { LegTitle } from "@/components/glide/leg-title";
import { StreetStage } from "@/components/glide/street-stage";
import { useSpeaker } from "@/components/voice/use-speaker";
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
  bottomInset = 0,
}: {
  routeId: string;
  coordinates?: [number, number][] | null;
  onClose?: () => void;
  recording?: boolean;
  force2d?: boolean;
  bottomInset?: number;
}) {
  const filmed = getGlideRoute(routeId);
  if (!filmed) return <MissingRoute routeId={routeId} onClose={onClose} recording={recording} />;
  const route = coordinates && coordinates.length >= 2 ? { ...filmed, coordinates } : filmed;
  return (
    <RoutePlayer
      key={`${route.routeId}:${coordinates?.length ?? 0}`}
      route={route}
      onClose={onClose}
      recording={recording}
      force2d={force2d}
      bottomInset={bottomInset}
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
  bottomInset,
}: {
  route: GlideRoute;
  onClose?: () => void;
  recording: boolean;
  force2d: boolean;
  bottomInset: number;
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
  const [lookAnchored, setLookAnchored] = useState(false);
  const { speak } = useSpeaker();
  const spoken = useRef("");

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
    let shownPhase = "";
    let active = true;
    const loop = (now: number) => {
      if (!active) return;
      const next = advancePlayback(playback.current, now, glide.durationMs);
      playback.current = next;
      const pose = glide.sample(next.progress);
      const phase = pose.moment
        ? `${pose.moment.index}:${pose.moment.elapsedMs > pose.moment.holdMs - 220 ? "out" : "in"}`
        : "";
      if (pose.leg !== shownLeg || next.playing !== shownPlaying || phase !== shownPhase || now - lastUi > 100) {
        shownLeg = pose.leg;
        shownPlaying = next.playing;
        shownPhase = phase;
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
    const moment = ui.pose.moment;
    if (!moment) {
      spoken.current = "";
      return;
    }
    const id = `${moment.index}:${moment.caption}`;
    if (spoken.current === id) return;
    spoken.current = id;
    speak(moment.caption);
  }, [speak, ui.pose.moment]);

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
  const streetOverlay = engine === "flyover" && ui.pose.view === "street" && panos.length > 0 && !ui.pose.moment;
  const moment = ui.pose.moment;
  const momentMark = moment ? { lat: moment.lookLat, lng: moment.lookLng, caption: moment.caption } : null;
  const headerButton = { height: 36, minHeight: 36, paddingInline: 10, fontSize: 13 } as const;
  const timing =
    ui.pose.etaMinutes != null
      ? `${ui.pose.etaMinutes} min left · +${route.extraMinutes} min`
      : `+${route.extraMinutes} min · ${Math.round(ui.progress * 100)}%`;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-canvas"
      style={bottomInset > 0 ? { bottom: bottomInset } : undefined}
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
        <div
          className="relative z-30 flex shrink-0 flex-nowrap items-center gap-2 px-3 py-2"
          style={{ paddingTop: "max(8px, env(safe-area-inset-top))" }}
        >
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-semibold text-ink">{route.name}</p>
            <p className="truncate text-[12px] text-muted" data-preview-eta>
              {timing}
            </p>
          </div>
          <div className="flex shrink-0 flex-nowrap items-center gap-1.5">
            {canFlyover && canStreet ? (
              <>
                <Button
                  variant={engine === "flyover" ? "primary" : "secondary"}
                  aria-pressed={engine === "flyover"}
                  style={headerButton}
                  onClick={() => setEngine("flyover")}
                >
                  3D flyover
                </Button>
                <Button
                  variant={engine === "street" ? "primary" : "secondary"}
                  aria-pressed={engine === "street"}
                  style={headerButton}
                  onClick={() => setEngine("street")}
                >
                  Street level
                </Button>
              </>
            ) : null}
            <Button
              variant="secondary"
              autoFocus={!awaitingPlay}
              onClick={onClose}
              data-testid="preview-close"
              style={headerButton}
            >
              Close
            </Button>
          </div>
        </div>
      ) : null}
      <div className="relative min-h-0 flex-1 overflow-hidden">
        {showMap || (engine === "street" && panos.length === 0) ? (
          <LeafletStage
            coordinates={route.coordinates}
            focus={ui.pose}
            glideMs={ui.playing ? 120 : 0}
            follow={engine !== "fallback"}
            mark={engine === "fallback" ? momentMark : null}
          />
        ) : null}
        {engine === "flyover" ? (
          <FlyoverStage
            coordinates={route.coordinates}
            label={`Flyover of ${route.name}`}
            bridge={bridge}
            onLookAnchor={setLookAnchored}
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
              look={moment ? { lat: moment.lookLat, lng: moment.lookLng } : null}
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
        {moment && (engine === "street" || engine === "flyover") ? (
          <DriveMoment
            key={moment.index}
            moment={moment}
            pose={ui.pose}
            mode={engine}
            hideArrow={engine === "flyover" && lookAnchored}
          />
        ) : null}
        <div className="pointer-events-none absolute bottom-4 left-4 z-20 flex max-w-[70%] flex-col gap-4">
          {moment ? (
            <p className="inline-block max-w-full whitespace-nowrap rounded-card bg-canvas px-3 py-2 text-[15px] font-semibold" data-preview-moment>
              {moment.index} of {moment.total} · {moment.name}
            </p>
          ) : (
            <LegTitle leg={ui.leg} />
          )}
          {!chrome && note ? (
            <p className="inline-block max-w-full rounded-card bg-canvas px-4 py-2 text-sm font-semibold text-muted" role="status" data-preview-status>
              {note}
            </p>
          ) : null}
        </div>
      </div>
      {chrome ? (
        <footer className="px-3 pt-3 md:px-8" style={{ paddingBottom: "max(12px, env(safe-area-inset-bottom))" }}>
          {note ? (
            <p className="mb-4 text-sm text-muted" role="status" data-preview-status>
              {note}
            </p>
          ) : null}
          <div className="relative">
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
              className="relative z-0 h-12 w-full cursor-pointer accent-maize"
            />
            {glide.moments.map((mark) => (
              <button
                key={mark.index}
                type="button"
                data-testid="moment-tick"
                aria-label={`${mark.index} of ${mark.total}, ${mark.name}`}
                className="absolute top-1/2 z-10 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_0_0_2px_rgba(0,0,0,0.45)]"
                style={{ left: `${mark.progress * 100}%` }}
                onClick={() => scrub(Math.min(0.999, mark.progress + 120 / glide.durationMs))}
              />
            ))}
          </div>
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
