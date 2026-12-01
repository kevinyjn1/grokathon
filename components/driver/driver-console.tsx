"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useDriverBoard } from "@/components/driver/use-driver-board";
import { FleetConsole } from "@/components/robotaxi/fleet-console";
import { getRoute } from "@/lib/catalog";
import { openDrivePreview } from "@/lib/drive-preview";
import { getFleetRoute, resolveScenicRouteId } from "@/lib/fleet-sim";
import { friendlyRideLabel, scenicDeltaLabel, shortDriverBrief } from "@/lib/ride-label";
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

export function DriverConsole({ embed = false }: { embed?: boolean }) {
  const { board, open, openId, setOpenId, error, setError, pending, run } = useDriverBoard();
  const [robotaxi, setRobotaxi] = useState(false);
  const [keptSuggestionId, setKeptSuggestionId] = useState<string | null>(null);
  const [routeOverride, setRouteOverride] = useState<string | null>(null);
  const [arrived, setArrived] = useState(false);
  const [routeUpdated, setRouteUpdated] = useState(false);

  const queue = useMemo(
    () => (board?.rides ?? []).filter((ride) => ride.status !== "talking"),
    [board?.rides],
  );

  const openSuggestion = open?.suggestions.find((item) => item.status === "open" && item.id !== keptSuggestionId);
  const thumbs = open ? stopThumbs(open) : [];
  const playId = open ? curatedIdFor(open, routeOverride) : null;

  async function acceptRide() {
    if (!open) return;
    if (open.status === "assigned" && !open.accepted) {
      const accepted = await run("accept");
      if (!accepted) return;
      await run("start", undefined, accepted.rideId);
      setArrived(false);
      setRouteUpdated(false);
    }
  }

  async function markArrived() {
    setArrived(true);
  }

  async function finishRide() {
    await run("complete");
    setArrived(false);
    setRouteUpdated(false);
  }

  const showQueue = Boolean(open && open.status === "assigned" && !open.accepted);
  const showInRide = Boolean(open && (open.status === "en_route" || (open.accepted && open.status === "assigned")));
  const showDone = Boolean(open && open.status === "done");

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
        <div className="mx-auto flex min-h-dvh w-full max-w-[480px] flex-col lg:max-w-none lg:flex-row">
          <div className="relative min-h-[42dvh] flex-1 lg:min-h-dvh">
            {open ? (
              <DriverRouteMap line={polylineFor(open, routeOverride)} className="h-full w-full" />
            ) : (
              <div className="h-full w-full bg-[#0b0b0c]" />
            )}
          </div>

          <div className="relative z-20 w-full shrink-0 lg:max-w-[480px] lg:border-l lg:border-[var(--driver-line)]">
            {!embed ? (
              <div className="flex items-center justify-between gap-3 px-5 pt-5">
                <div>
                  <p className="text-[13px] font-medium text-[var(--driver-text-3)]">The Long Way</p>
                  <p className="text-[16px] font-semibold">Driver</p>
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
            ) : null}

            <section className="sheet sheet-solid sheet-enter max-h-[58dvh] overflow-y-auto px-5 pb-[max(16px,env(safe-area-inset-bottom))] pt-1 lg:max-h-none lg:min-h-[calc(100dvh-72px)] lg:rounded-none lg:border-0">
              <div className="sheet-handle lg:hidden" aria-hidden />

              {error ? (
                <p className="mb-3 rounded-[12px] border border-[var(--driver-danger)] px-4 py-3 text-[14px]" role="alert">
                  {error}
                </p>
              ) : null}

              {queue.length > 1 ? (
                <div className="mb-3 flex gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {queue.map((ride) => (
                    <button
                      key={ride.rideId}
                      type="button"
                      className="driver-pill"
                      aria-pressed={ride.rideId === openId}
                      onClick={() => {
                        setOpenId(ride.rideId);
                        setKeptSuggestionId(null);
                        setRouteOverride(null);
                        setArrived(false);
                        setRouteUpdated(false);
                        setError(null);
                      }}
                    >
                      <span className="truncate">{friendlyRideLabel(ride)}</span>
                    </button>
                  ))}
                </div>
              ) : null}

              {!board ? <p className="text-[14px] text-[var(--driver-text-2)]">Loading…</p> : null}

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
                    {scenicDeltaLabel(open)}
                    {open.scenic?.title || getRoute(open.plan?.routeId)?.name
                      ? ` · ${open.scenic?.title || getRoute(open.plan?.routeId)?.name}`
                      : ""}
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
                      className="driver-text-btn mt-4"
                      data-testid="play-drive"
                      onClick={() => openDrivePreview(playId)}
                    >
                      Play the drive
                    </button>
                  ) : null}
                  <button type="button" className="driver-cta mt-5" disabled={pending} onClick={() => void acceptRide()} data-testid="accept-ride">
                    Accept
                  </button>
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
                    {arrived ? "At pickup" : "En route"} ·{" "}
                    {getRoute(routeOverride || open.plan?.routeId)?.name || open.scenic?.title || "Scenic road"}
                  </p>

                  {!arrived ? (
                    <button type="button" className="driver-cta mt-5" disabled={pending} onClick={() => void markArrived()} data-testid="arrived">
                      Arrived
                    </button>
                  ) : (
                    <button type="button" className="driver-cta mt-5" disabled={pending} onClick={() => void finishRide()} data-testid="finish-ride">
                      Finish ride
                    </button>
                  )}
                </div>
              ) : null}

              {showDone && open ? (
                <div>
                  <p className="text-[22px] font-semibold">Ride finished</p>
                  <p className="mt-2 text-[14px] text-[var(--driver-text-2)]">{friendlyRideLabel(open)}</p>
                  <button
                    type="button"
                    className="driver-cta mt-5"
                    onClick={() => {
                      const next = queue.find((ride) => ride.rideId !== openId && ride.status !== "done");
                      setKeptSuggestionId(null);
                      setRouteOverride(null);
                      setArrived(false);
                      setRouteUpdated(false);
                      setOpenId(next?.rideId ?? queue.find((ride) => ride.status !== "done")?.rideId ?? null);
                    }}
                  >
                    Next ride
                  </button>
                </div>
              ) : null}

              {!open && board ? <p className="text-[16px]">No rides waiting.</p> : null}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
