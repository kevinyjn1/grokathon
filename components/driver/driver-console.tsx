"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useDriverBoard } from "@/components/driver/use-driver-board";
import { FleetConsole } from "@/components/robotaxi/fleet-console";
import { getDriver, getRoute } from "@/lib/catalog";
import { openDrivePreview, warmDrivePreview } from "@/lib/drive-preview";
import { getFleetRoute, resolveScenicRouteId } from "@/lib/fleet-sim";
import { friendlyRideLabel, routeDisplayName, scenicDeltaLabel, shortDriverBrief } from "@/lib/ride-label";
import type { Ride } from "@/lib/types";
import "@/components/driver/driver-theme.css";

const DriverRouteMap = dynamic(
  () => import("@/components/driver/driver-route-map").then((mod) => mod.DriverRouteMap),
  {
    ssr: false,
    loading: () => <div className="h-full w-full bg-[#0b0b0c]" />,
  },
);

function curatedIdFor(ride: Ride, override?: string | null) {
  if (override) return override;
  return resolveScenicRouteId(ride.scenic?.routeId ?? ride.plan?.routeId, ride.scenic?.title ?? ride.plan?.brief);
}

function polylineFor(ride: Ride, override?: string | null) {
  if (!override && ride.scenic?.polyline && ride.scenic.polyline.length >= 6) return ride.scenic.polyline;
  return getFleetRoute(curatedIdFor(ride, override))?.polyline ?? getRoute(ride.plan?.routeId)?.coordinates ?? null;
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

export function DriverConsole({ embed = false, rideId = null }: { embed?: boolean; rideId?: string | null }) {
  const { board, open, openId, setOpenId, error, setError, pending, run } = useDriverBoard(rideId);
  const [robotaxi, setRobotaxi] = useState(false);
  const [keptSuggestionId, setKeptSuggestionId] = useState<string | null>(null);
  const [routeOverride, setRouteOverride] = useState<string | null>(null);
  const [arrivedLocal, setArrivedLocal] = useState(false);
  const [startedLocal, setStartedLocal] = useState(false);
  const [routeUpdated, setRouteUpdated] = useState(false);

  const queue = useMemo(
    () => (board?.rides ?? []).filter((ride) => ride.status !== "talking"),
    [board?.rides],
  );

  const openSuggestion = open?.suggestions.find((item) => item.status === "open" && item.id !== keptSuggestionId);
  const thumbs = open ? stopThumbs(open) : [];
  const playId = open ? curatedIdFor(open, routeOverride) : null;

  useEffect(() => {
    if (playId) warmDrivePreview(playId);
  }, [playId]);

  const driverProfile = getDriver(open?.plan?.driverName);
  const youAre = driverProfile
    ? `${driverProfile.name} · ${driverProfile.car}`
    : open?.plan?.driverName
      ? open.plan.driverName
      : "Alex · Honda Accord";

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

  const arrived = Boolean(open?.plan?.pickupArrived || arrivedLocal);
  const tripStarted = Boolean(open?.plan?.tripStarted || startedLocal);
  const showQueue = Boolean(open && open.status === "assigned" && !open.accepted);
  const showInRide = Boolean(open && (open.status === "en_route" || (open.accepted && open.status === "assigned")));
  const showDone = Boolean(open && open.status === "done");
  const waiting = queue.filter((ride) => ride.status === "assigned" && !ride.accepted);

  return (
    <div className="driver-shell relative min-h-dvh" data-testid="driver-console">
      {robotaxi ? (
        <div className="flex min-h-dvh flex-col">
          {!embed ? (
            <header className="flex items-center justify-between gap-3 px-5 py-4">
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
        <div className="mx-auto flex h-dvh w-full max-w-[480px] flex-col lg:max-w-none lg:flex-row">
          <div className="relative min-h-0 flex-1 basis-0 lg:min-h-0">
            <div className="absolute inset-0">
              {open ? (
                <DriverRouteMap line={polylineFor(open, routeOverride)} className="h-full w-full" />
              ) : (
                <div className="h-full w-full bg-[#0b0b0c]" />
              )}
            </div>
          </div>

          <div className="relative z-20 flex w-full shrink-0 flex-col lg:max-w-[480px] lg:border-l lg:border-[var(--driver-line)]">
            {!embed ? (
              <div className="flex items-center justify-between gap-3 px-5 pt-5">
                <div>
                  <p className="text-[13px] font-medium text-[var(--driver-text-3)]">The Long Way</p>
                  <p className="text-[16px] font-semibold">Driver</p>
                  <p className="mt-1 text-[13px] text-[var(--driver-text-2)]" data-testid="driver-identity">
                    {youAre}
                  </p>
                </div>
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
            ) : (
              <div className="px-5 pt-4">
                <p className="text-[13px] text-[var(--driver-text-2)]" data-testid="driver-identity">
                  {youAre}
                </p>
              </div>
            )}

            <section className="sheet sheet-solid sheet-enter flex max-h-[58dvh] flex-col overflow-hidden px-5 pb-[max(16px,env(safe-area-inset-bottom))] pt-1 lg:max-h-none lg:min-h-[calc(100dvh-96px)] lg:rounded-none lg:border-0">
              <div className="sheet-handle lg:hidden" aria-hidden />

              {error ? (
                <p className="mb-3 rounded-[12px] border border-[var(--driver-danger)] px-4 py-3 text-[14px]" role="alert">
                  {error}
                </p>
              ) : null}

              {!board ? <p className="text-[14px] text-[var(--driver-text-2)]">Loading…</p> : null}

              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                {showQueue && open ? (
                  <div data-testid="driver-request">
                    {thumbs.length > 0 ? (
                      <div className="mb-3 flex gap-2">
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
                    <p className="truncate text-[22px] leading-[26px] font-semibold">{friendlyRideLabel(open)}</p>
                    <p className="mt-2 text-[14px] text-[var(--driver-text-2)]">
                      {scenicDeltaLabel(open)} · {activeRouteName(open, routeOverride)}
                    </p>
                    <p className="mt-3 text-[16px]">{shortDriverBrief(open.plan?.brief)}</p>
                    <div className="mt-3 flex gap-2 overflow-x-auto">
                      {chipsFor(open).map((chip) => (
                        <span
                          key={chip}
                          className="rounded-full bg-[#1f1f22] px-3 py-1.5 text-[15px] font-medium text-white"
                        >
                          {chip}
                        </span>
                      ))}
                    </div>
                    {playId ? (
                      <button
                        type="button"
                        className="mt-4 inline-flex h-11 w-full items-center justify-center rounded-full bg-[#1f1f22] px-5 text-[15px] font-semibold text-white"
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
                              className="flex w-full items-center justify-between gap-3 rounded-[12px] px-3 py-2 text-left text-[14px] hover:bg-[#1f1f22]"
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
                        <div className="mt-4 flex gap-3">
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

                    <p className="truncate text-[22px] leading-[26px] font-semibold">{friendlyRideLabel(open)}</p>
                    <p className="mt-2 text-[14px] text-[var(--driver-text-2)]">
                      {tripStarted ? "Riding" : arrived ? "At pickup" : "En route"} · {activeRouteName(open, routeOverride)}
                    </p>
                  </div>
                ) : null}

                {showDone && open ? (
                  <div data-testid="driver-done">
                    <p className="text-[22px] font-semibold">Ride complete</p>
                    <p className="mt-2 text-[14px] text-[var(--driver-text-2)]">{friendlyRideLabel(open)}</p>
                  </div>
                ) : null}

                {!open && board ? <p className="text-[16px]">No rides waiting.</p> : null}
              </div>

              {showQueue && open ? (
                <div className="mt-3 shrink-0 border-t border-[var(--driver-line)] pt-3">
                  <button type="button" className="driver-cta" disabled={pending} onClick={() => void acceptRide()} data-testid="accept-ride">
                    Accept
                  </button>
                </div>
              ) : null}

              {showInRide && open ? (
                <div className="mt-3 shrink-0 border-t border-[var(--driver-line)] pt-3">
                  {!arrived ? (
                    <button type="button" className="driver-cta" disabled={pending} onClick={() => void markArrived()} data-testid="arrived">
                      Arrived
                    </button>
                  ) : !tripStarted ? (
                    <button type="button" className="driver-cta" disabled={pending} onClick={() => void startRide()} data-testid="start-ride">
                      Start ride
                    </button>
                  ) : (
                    <button type="button" className="driver-cta" disabled={pending} onClick={() => void finishRide()} data-testid="finish-ride">
                      Finish ride
                    </button>
                  )}
                </div>
              ) : null}

              {showDone && open ? (
                <div className="mt-3 shrink-0 border-t border-[var(--driver-line)] pt-3">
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
              ) : null}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
