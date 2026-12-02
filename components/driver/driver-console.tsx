"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { BackButton } from "@/components/back-button";
import { CrewRoster } from "@/components/driver/crew-roster";
import { useDriverBoard } from "@/components/driver/use-driver-board";
import { FleetConsole } from "@/components/robotaxi/fleet-console";
import { getDriver, getRoute } from "@/lib/catalog";
import { fareParts } from "@/lib/interpret";
import { useRoadLine } from "@/components/use-road-line";
import { campusPlaceByName } from "@/lib/campus-places";
import { openDrivePreview, playableRouteId, warmDrivePreview } from "@/lib/drive-preview";
import { getFleetRoute } from "@/lib/fleet-sim";
import { drawableRoadLine } from "@/lib/road-line";
import { assignedPickupLabel } from "@/lib/pickup-eta";
import { friendlyRideLabel, routeDisplayName, scenicDeltaLabel, shortDriverBrief } from "@/lib/ride-label";
import type { Ride } from "@/lib/types";
import { cn } from "@/lib/utils";
import "@/components/driver/driver-theme.css";

const DriverRouteMap = dynamic(
  () => import("@/components/driver/driver-route-map").then((mod) => mod.DriverRouteMap),
  {
    ssr: false,
    loading: () => <div className="skeleton h-full w-full" />,
  },
);

function curatedIdFor(ride: Ride, override?: string | null) {
  if (override) return playableRouteId(override) || null;
  return playableRouteId(ride.scenic?.routeId ?? ride.plan?.routeId) || null;
}

function polylineFor(ride: Ride, override?: string | null) {
  const filmed = getFleetRoute(curatedIdFor(ride, override))?.polyline ?? null;
  if (filmed) return filmed;
  return drawableRoadLine(ride.scenic?.polyline ?? null);
}

function chipsFor(ride: Ride) {
  const tags = (ride.scenic?.tags ?? []).slice(0, 3);
  if (tags.length) return tags.map((tag) => tag.replace(/^./, (char) => char.toUpperCase()));
  return ["Quiet", "Scenic"].slice(0, 2);
}

function stopThumbs(ride: Ride) {
  const stops = (ride.scenic?.stops ?? []).slice(0, 3);
  return stops.map((stop) => ({
    id: stop.id,
    name: stop.name,
    url: stop.photo?.url || `/api/streetview?lat=${stop.lat}&lng=${stop.lng}&heading=40`,
  }));
}

function activeRouteName(ride: Ride, override?: string | null) {
  if (override) return getRoute(override)?.name || routeDisplayName(ride);
  return routeDisplayName(ride);
}

const DRIVER_STEPS = ["Accept", "Arrived", "Start", "Finish"] as const;
const DRIVER_PARK = { lat: 42.27505, lng: -83.74255 };

/** index 0–3 is the live step. -1 is the empty legend. 4 means the ride is finished. */
function DriverSteps({ index }: { index: number }) {
  return (
    <ol aria-label="Ride steps" className="grid grid-cols-4 gap-2">
      {DRIVER_STEPS.map((label, step) => {
        const state = step < index ? "done" : step === index ? "now" : "next";
        return (
          <li key={label} aria-current={state === "now" ? "step" : undefined} className="min-w-0">
            <span
              className={cn(
                "mb-2 block h-0.5 rounded-full",
                state === "now" ? "bg-[#f5b544]" : state === "done" ? "bg-white/70" : "bg-white/15",
              )}
              aria-hidden
            />
            <span
              className={cn(
                "block text-[12px] leading-4",
                state === "now"
                  ? "font-semibold text-[#f5b544]"
                  : state === "done"
                    ? "font-medium text-white"
                    : "font-medium text-[var(--driver-text-3)]",
              )}
            >
              {label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function PickupEta({ ride }: { ride: Ride }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const label = assignedPickupLabel(ride.plan, now);
  if (!label) return null;
  return (
    <p className="mt-2 text-[15px] font-medium" data-testid="pickup-eta">
      {label}
    </p>
  );
}

export function DriverConsole({
  embed = false,
  rideId = null,
  auto = false,
}: {
  embed?: boolean;
  rideId?: string | null;
  auto?: boolean;
}) {
  const { board, open, openId, setOpenId, error, setError, pending, run } = useDriverBoard(rideId);
  const [robotaxi, setRobotaxi] = useState(false);
  const [keptSuggestionId, setKeptSuggestionId] = useState<string | null>(null);
  const [routeOverride, setRouteOverride] = useState<string | null>(null);
  const [arrivedLocal, setArrivedLocal] = useState(false);
  const [startedLocal, setStartedLocal] = useState(false);
  const [routeUpdated, setRouteUpdated] = useState(false);
  const [manual, setManual] = useState(false);

  const queue = useMemo(
    () => (board?.rides ?? []).filter((ride) => ride.status !== "talking"),
    [board?.rides],
  );

  const openSuggestion = open?.suggestions.find((item) => item.status === "open" && item.id !== keptSuggestionId);
  const thumbs = open ? stopThumbs(open) : [];
  const playId = open ? curatedIdFor(open, routeOverride) : null;
  const storedLine = open ? polylineFor(open, routeOverride) : null;
  const fromPlace = campusPlaceByName(open?.scenic?.pickupName ?? open?.pickup);
  const toPlace = campusPlaceByName(open?.scenic?.destinationName ?? open?.destination);
  const roadLine = useRoadLine(storedLine, fromPlace, toPlace);

  useEffect(() => {
    if (playId) warmDrivePreview(playId);
  }, [playId]);

  const driverProfile = getDriver(open?.plan?.driverName) ?? getDriver("Alex");
  const youAre = driverProfile
    ? `${driverProfile.name} · ${driverProfile.car}`
    : open?.plan?.driverName
      ? open.plan.driverName
      : "Alex · Model Y";

  async function acceptRide() {
    if (!open) return;
    if (open.status === "assigned" && !open.accepted) {
      const accepted = await run("accept");
      if (!accepted) return;
      setArrivedLocal(false);
      setStartedLocal(false);
      setRouteUpdated(false);
    }
  }

  async function markArrived() {
    const next = await run("arrived");
    if (next) {
      setArrivedLocal(true);
      setStartedLocal(false);
    }
  }

  async function startRide() {
    const next = await run("start");
    if (next) setStartedLocal(true);
  }

  async function finishRide() {
    await run("complete");
    setArrivedLocal(false);
    setStartedLocal(false);
    setRouteUpdated(false);
  }

  async function undoStep() {
    const next = await run("undo");
    if (!next) return;
    setArrivedLocal(Boolean(next.plan?.pickupArrived));
    setStartedLocal(Boolean(next.plan?.tripStarted));
    setRouteUpdated(false);
  }

  const arrived = Boolean(open?.plan?.pickupArrived || arrivedLocal);
  const tripStarted = Boolean(open?.plan?.tripStarted || startedLocal);
  const showQueue = Boolean(open && open.status === "assigned" && !open.accepted);
  const showInRide = Boolean(open && (open.status === "en_route" || (open.accepted && open.status === "assigned")));
  const showDone = Boolean(open && open.status === "done");
  const waiting = queue.filter((ride) => ride.status === "assigned" && !ride.accepted);
  const todayEarnings = (board?.rides ?? [])
    .filter((ride) => ride.status === "done")
    .reduce((sum, ride) => sum + fareParts(ride.extraMinutes ?? 0, ride.urgent).driver, 0);
  const offerPay = open ? fareParts(open.extraMinutes ?? 0, open.urgent) : null;
  const stepIndex = showDone ? 4 : showQueue ? 0 : showInRide ? (!arrived ? 1 : !tripStarted ? 2 : 3) : -1;
  const canUndo = Boolean(open && open.story !== "Cancelled" && open.plan?.driverName && (showDone || open.accepted));
  const inRidePhase = tripStarted ? "Riding" : arrived ? "At pickup" : "To pickup";
  const inRideDetail = tripStarted
    ? "The car is on the road."
    : arrived
      ? "Start when the rider is in. The car stays until then."
      : "Drive to the pickup.";
  const autoAction = useRef<() => void>(() => {});

  useEffect(() => {
    autoAction.current = () => {
      if (!open || pending || open.status === "done") return;
      if (open.status === "assigned" && !open.accepted) void acceptRide();
      else if (!arrived) void markArrived();
      else if (!tripStarted) void startRide();
      else void finishRide();
    };
  });

  useEffect(() => {
    if (!auto || manual) return;
    const timer = window.setInterval(() => autoAction.current(), 3000);
    return () => window.clearInterval(timer);
  }, [auto, manual]);

  return (
    <div className={cn("driver-shell relative", embed ? "flex h-full min-h-0 flex-col" : "min-h-dvh")} data-testid="driver-console">
      {robotaxi && !embed ? (
        <BackButton onClick={() => setRobotaxi(false)} />
      ) : canUndo ? (
        <BackButton
          onClick={() => {
            if (pending) return;
            setManual(true);
            void undoStep();
          }}
        />
      ) : embed ? null : (
        <BackButton href="/" />
      )}
      {robotaxi ? (
        <div className="flex min-h-dvh flex-col">
          {!embed ? (
            <header className="flex items-center justify-between gap-3 py-4 pr-5 pl-[128px]">
              <p className="text-[15px] font-semibold">Tesla Robotaxi</p>
              <button
                type="button"
                className="driver-ghost !w-auto px-4"
                aria-pressed={robotaxi}
                onClick={() => setRobotaxi(false)}
                data-testid="robotaxi-toggle"
              >
                Driver mode
              </button>
            </header>
          ) : null}
          <FleetConsole
            liveSuggestion={openSuggestion ? { text: openSuggestion.text, rideId: open?.rideId ?? "" } : null}
            onAcceptedSuggestion={() => {
              if (openSuggestion && open) void run("accept-change", openSuggestion.id, open.rideId);
            }}
          />
        </div>
      ) : (
        <div className={cn("mx-auto flex w-full min-h-0 flex-1 flex-col", embed ? "relative h-full" : "h-dvh max-w-[480px] lg:max-w-none lg:flex-row")}>
          <div className={cn("relative min-h-0 flex-1 basis-0 lg:min-h-0", embed && "absolute inset-0")}>
            <div className="absolute inset-0">
              <div className="skeleton absolute inset-0" aria-hidden />
              {open ? (
                <DriverRouteMap
                  line={roadLine}
                  moving={tripStarted && open.status === "en_route"}
                  fitPadBottom={embed ? 300 : 160}
                  className="relative z-[1] h-full w-full"
                />
              ) : (
                <DriverRouteMap line={null} focus={DRIVER_PARK} fitPadBottom={280} className="relative z-[1] h-full w-full" />
              )}
            </div>
          </div>

          <div className={cn("relative z-20 flex w-full shrink-0 flex-col lg:max-w-[480px] lg:border-l lg:border-[var(--driver-line)]", embed && "absolute inset-x-0 bottom-0 max-h-[70%] min-h-0 overflow-hidden")}>
            {!embed ? (
              <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2 px-5 pt-4">
                <div className="min-w-0">
                  <p className="text-[13px] font-medium text-[var(--driver-text-3)]">The Long Way</p>
                  <p className="text-[22px] leading-[26px] font-semibold">Driver</p>
                  <p className="mt-1 truncate text-[14px] text-[var(--driver-text-2)]" data-testid="driver-identity">
                    {youAre}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-2">
                  <p className="text-right" data-testid="driver-today">
                    <span className="block text-[12px] font-medium text-[var(--driver-text-3)]">Earned today</span>
                    <span className="text-[18px] leading-6 font-semibold">${todayEarnings}</span>
                  </p>
                  <div className="flex items-center gap-2">
                    <Link href="/ride?new=1" className="driver-text-btn">
                      Rider
                    </Link>
                    <button
                      type="button"
                      className="driver-ghost !h-10 !min-h-10 !w-auto px-4 text-[13px]"
                      aria-pressed={robotaxi}
                      onClick={() => setRobotaxi(true)}
                      data-testid="robotaxi-toggle"
                    >
                      Robotaxi
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-3 px-5 pt-4">
                <p className="min-w-0 truncate text-[14px] text-[var(--driver-text-2)]" data-testid="driver-identity">
                  {youAre}
                  {auto && !manual ? (
                    <span className="ml-2 text-[13px] font-semibold text-[#f5b544]" data-testid="driver-auto">
                      Auto
                    </span>
                  ) : null}
                </p>
                <p className="shrink-0 text-[13px] text-[var(--driver-text-2)]" data-testid="driver-today">
                  Today ${todayEarnings}
                </p>
              </div>
            )}

            <section
              className={cn(
                "sheet sheet-solid sheet-enter flex min-h-0 flex-col overflow-hidden px-5 pt-1",
                embed
                  ? "min-h-0 flex-1 pb-3"
                  : "max-h-[58dvh] shrink-0 pb-[max(16px,env(safe-area-inset-bottom))] lg:max-h-none lg:min-h-[calc(100dvh-148px)] lg:rounded-none lg:border-0",
              )}
            >
              <div className="sheet-handle lg:hidden" aria-hidden />

              {error ? (
                <p className="mb-3 rounded-[12px] border border-[var(--driver-danger)] px-4 py-3 text-[14px]" role="alert">
                  {error}
                </p>
              ) : null}

              {!board ? <p className="text-[14px] text-[var(--driver-text-2)]">Loading…</p> : null}

              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                {open && stepIndex >= 0 && !showDone ? (
                  <div className="mb-4">
                    <DriverSteps index={stepIndex} />
                  </div>
                ) : null}

                {showQueue && open ? (
                  <div data-testid="driver-request">
                    <p className="text-[13px] font-semibold text-[#f5b544]">New request</p>
                    {thumbs.length > 0 ? (
                      <div className="mt-3 flex gap-2">
                        {thumbs.map((thumb) => (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            key={thumb.id}
                            src={thumb.url}
                            alt=""
                            className="h-14 w-14 rounded-[10px] object-cover outline outline-1 outline-offset-[-1px] outline-white/10"
                            onError={(event) => {
                              (event.currentTarget as HTMLImageElement).style.display = "none";
                            }}
                          />
                        ))}
                      </div>
                    ) : null}
                    <p className="mt-3 truncate text-[22px] leading-[26px] font-semibold">{friendlyRideLabel(open)}</p>
                    <PickupEta ride={open} />
                    <p className="mt-2 text-[15px] leading-6 text-[var(--driver-text-2)]" data-testid="driver-scenic-line">
                      {scenicDeltaLabel(open)} · {activeRouteName(open, routeOverride)}
                    </p>
                    <p className="mt-3 text-[16px] leading-snug">{shortDriverBrief(open.plan?.brief)}</p>
                    {offerPay ? (
                      <p className="mt-3 text-[15px]" data-testid="driver-earn">
                        <span className="font-semibold">You earn ${offerPay.driver}</span>
                        <span className="text-[var(--driver-text-2)]"> · 80% · rider pays ${offerPay.total}</span>
                      </p>
                    ) : null}
                    <div className="mt-3 flex gap-2 overflow-x-auto">
                      {chipsFor(open).map((chip) => (
                        <span
                          key={chip}
                          className="inline-flex h-9 items-center rounded-full bg-[#1f1f22] px-3 text-[14px] font-medium text-white"
                        >
                          {chip}
                        </span>
                      ))}
                    </div>
                    {playId ? (
                      <button
                        type="button"
                        className="driver-ghost mt-4"
                        data-testid="play-drive"
                        onClick={() => openDrivePreview(playId)}
                      >
                        Play the drive
                      </button>
                    ) : null}
                  </div>
                ) : null}

                {showQueue && waiting.length > 1 ? (
                  <div className="mt-4">
                    <p className="mb-2 text-[13px] font-medium text-[var(--driver-text-3)]">Other requests</p>
                    <ul className="space-y-1">
                      {waiting
                        .filter((ride) => ride.rideId !== openId)
                        .slice(0, 4)
                        .map((ride) => (
                          <li key={ride.rideId}>
                            <button
                              type="button"
                              className="flex min-h-11 w-full items-center justify-between gap-3 rounded-[12px] px-3 text-left text-[14px] hover:bg-[#1f1f22]"
                              onClick={() => {
                                setOpenId(ride.rideId);
                                setKeptSuggestionId(null);
                                setRouteOverride(null);
                                setArrivedLocal(false);
                                setStartedLocal(false);
                                setRouteUpdated(false);
                                setError(null);
                              }}
                            >
                              <span className="min-w-0 truncate font-medium">{friendlyRideLabel(ride)}</span>
                              <span className="shrink-0 text-[12px] text-[var(--driver-text-3)]">{scenicDeltaLabel(ride)}</span>
                            </button>
                          </li>
                        ))}
                    </ul>
                  </div>
                ) : null}

                {showInRide && open ? (
                  <div>
                    {openSuggestion ? (
                      <div
                        className="mb-4 rounded-[14px] border border-[var(--driver-accent)] bg-[var(--driver-surface-2)] px-4 py-4"
                        data-testid="reroute-banner"
                      >
                        <p className="text-[16px] font-semibold">{openSuggestion.text}</p>
                        <div className="driver-row mt-4 flex gap-3">
                          <button
                            type="button"
                            className="driver-cta"
                            disabled={pending}
                            data-testid="take-it"
                            onClick={async () => {
                              const next = await run("accept-change", openSuggestion.id);
                              if (next) {
                                setRouteOverride(curatedIdFor(next));
                                setKeptSuggestionId(openSuggestion.id);
                                setRouteUpdated(true);
                              }
                            }}
                          >
                            Take it
                          </button>
                          <button
                            type="button"
                            className="driver-ghost"
                            disabled={pending}
                            data-testid="keep-route"
                            onClick={() => setKeptSuggestionId(openSuggestion.id)}
                          >
                            Keep route
                          </button>
                        </div>
                      </div>
                    ) : null}

                    {routeUpdated && !openSuggestion ? (
                      <p className="mb-3 text-[14px] font-medium text-[var(--driver-gold)]" role="status">
                        Route updated
                      </p>
                    ) : null}

                    <p className="text-[13px] font-semibold text-[#f5b544]">{inRidePhase}</p>
                    <p className="mt-2 truncate text-[22px] leading-[26px] font-semibold">{friendlyRideLabel(open)}</p>
                    <PickupEta ride={open} />
                    <p className="mt-2 text-[15px] leading-snug text-[var(--driver-text-2)]">{inRideDetail}</p>
                    <p className="mt-2 text-[15px] text-[var(--driver-text-2)]">{activeRouteName(open, routeOverride)}</p>
                    {offerPay ? (
                      <p className="mt-3 text-[15px]" data-testid="driver-earn">
                        <span className="font-semibold">You earn ${offerPay.driver}</span>
                        <span className="text-[var(--driver-text-2)]"> · 80%</span>
                      </p>
                    ) : null}
                  </div>
                ) : null}

                {!open && board ? (
                  <div data-testid="driver-empty" className="pb-6">
                    <p className="text-[22px] leading-[26px] font-semibold">No rides waiting</p>
                    <div className="mt-4">
                      <DriverSteps index={-1} />
                    </div>
                    <p className="mt-4 text-[15px] leading-[21px] text-[var(--driver-text-2)]">
                      Grok sends the next job here. Accept it, arrive, start the ride, then finish.
                    </p>
                  </div>
                ) : null}

                {!embed ? <CrewRoster /> : null}
              </div>

              {showQueue && open ? (
                <div className="mt-3 shrink-0 border-t border-[var(--driver-line)] pt-3">
                  <button type="button" className="driver-cta" disabled={pending} onClick={() => { setManual(true); void acceptRide(); }} data-testid="accept-ride">
                    Accept
                  </button>
                </div>
              ) : null}

              {showInRide && open ? (
                <div className="mt-3 shrink-0 border-t border-[var(--driver-line)] pt-3">
                  {!arrived ? (
                    <button type="button" className="driver-cta" disabled={pending} onClick={() => { setManual(true); void markArrived(); }} data-testid="arrived">
                      Arrived
                    </button>
                  ) : !tripStarted ? (
                    <button type="button" className="driver-cta" disabled={pending} onClick={() => { setManual(true); void startRide(); }} data-testid="start-ride">
                      Start ride
                    </button>
                  ) : (
                    <button type="button" className="driver-cta" disabled={pending} onClick={() => { setManual(true); void finishRide(); }} data-testid="finish-ride">
                      Finish ride
                    </button>
                  )}
                </div>
              ) : null}

              {showDone && open ? (
                <div className="shrink-0">
                  <div className="mb-4">
                    <DriverSteps index={stepIndex} />
                  </div>
                  <div data-testid="driver-done">
                    <p className="text-[13px] font-medium text-[var(--driver-text-3)]">Finished</p>
                    <p className="mt-2 text-[22px] leading-[26px] font-semibold">Ride complete</p>
                    <p className="mt-2 text-[15px] text-[var(--driver-text-2)]">{friendlyRideLabel(open)}</p>
                    {offerPay ? (
                      <p className="mt-3 text-[15px]">
                        <span className="font-semibold">You earned ${offerPay.driver}</span>
                        <span className="text-[var(--driver-text-2)]"> · 80%</span>
                      </p>
                    ) : null}
                  </div>
                  <div className="mt-3 border-t border-[var(--driver-line)] pt-3">
                    <button
                      type="button"
                      className="driver-cta"
                      onClick={() => {
                        const next = queue.find((ride) => ride.rideId !== openId && ride.status !== "done");
                        setKeptSuggestionId(null);
                        setRouteOverride(null);
                        setArrivedLocal(false);
                        setStartedLocal(false);
                        setRouteUpdated(false);
                        setOpenId(next?.rideId ?? queue.find((ride) => ride.status !== "done")?.rideId ?? null);
                      }}
                    >
                      Next ride
                    </button>
                  </div>
                </div>
              ) : null}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
