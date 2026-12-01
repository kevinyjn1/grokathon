"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useMemo, useState } from "react";
import { TakeThisWayCard } from "@/components/driver/take-this-way";
import { destinationLabel, pickupLabel, useDriverBoard } from "@/components/driver/use-driver-board";
import { FleetConsole } from "@/components/robotaxi/fleet-console";
import { getRoute } from "@/lib/catalog";
import {
  getFleetRoute,
  instructionFromSuggestion,
  resolveScenicRouteId,
} from "@/lib/fleet-sim";
import type { Ride } from "@/lib/types";
import "@/components/driver/driver-theme.css";

const DriverRouteMap = dynamic(
  () => import("@/components/driver/driver-route-map").then((mod) => mod.DriverRouteMap),
  {
    ssr: false,
    loading: () => <div className="h-full w-full bg-[var(--driver-surface-2)]" />,
  },
);

function firstNameFromRide(ride: Ride) {
  if (ride.urgent) return "Priority rider";
  if (ride.plan?.driverName === "Maya") return "Kevin";
  return "Rider";
}

function curatedIdFor(ride: Ride, override?: string | null) {
  if (override) return override;
  return resolveScenicRouteId(ride.scenic?.routeId ?? ride.plan?.routeId, ride.scenic?.title ?? ride.plan?.brief);
}

function routeTitle(ride: Ride, override?: string | null) {
  const curated = getFleetRoute(curatedIdFor(ride, override));
  if (curated) return curated.name;
  return getRoute(ride.plan?.routeId)?.name ?? ride.scenic?.title ?? "Scenic way";
}

function polylineFor(ride: Ride, override?: string | null) {
  if (!override && ride.scenic?.polyline && ride.scenic.polyline.length >= 6) return ride.scenic.polyline;
  return getFleetRoute(curatedIdFor(ride, override))?.polyline ?? null;
}

function nextInstruction(ride: Ride, override?: string | null) {
  const open = ride.suggestions.find((item) => item.status === "open");
  if (open) return instructionFromSuggestion(open.text, routeTitle(ride, override));
  const id = curatedIdFor(ride, override);
  if (id === "huron-river-drive") return "Continue on Huron River Dr.";
  if (id === "arb-and-river") return "Continue on Geddes.";
  if (id === "main-street-lights") return "Continue on S Main St.";
  if (id === "washtenaw-hill-burns-park") return "Continue on Hill St.";
  if (id === "geddes-dixboro") return "Continue on Geddes Rd.";
  const leg = getRoute(ride.plan?.routeId)?.legs[0];
  return leg ? `Continue on ${leg}.` : "Stay on this way.";
}

export function DriverConsole() {
  const { board, open, openId, setOpenId, error, setError, pending, run } = useDriverBoard();
  const [robotaxi, setRobotaxi] = useState(false);
  const [keptSuggestionId, setKeptSuggestionId] = useState<string | null>(null);
  const [routeOverride, setRouteOverride] = useState<string | null>(null);

  const queue = useMemo(
    () => (board?.rides ?? []).filter((ride) => ride.status !== "talking"),
    [board?.rides],
  );

  const openSuggestion = open?.suggestions.find(
    (item) => item.status === "open" && item.id !== keptSuggestionId,
  );

  async function onMyWay() {
    if (!open) return;
    if (open.status === "assigned" && !open.accepted) {
      const accepted = await run("accept");
      if (!accepted) return;
      await run("start", undefined, accepted.rideId);
      return;
    }
    if (open.accepted && open.status === "assigned") await run("start");
  }

  async function finishRide() {
    await run("complete");
  }

  function nextRide() {
    const next = queue.find((ride) => ride.rideId !== openId && ride.status !== "done");
    setKeptSuggestionId(null);
    setRouteOverride(null);
    setOpenId(next?.rideId ?? queue.find((ride) => ride.status !== "done")?.rideId ?? null);
  }

  const showComplete = Boolean(open && open.status === "done");
  const showInRide = Boolean(open && (open.status === "en_route" || (open.accepted && open.status === "assigned")));
  const showQueue = Boolean(open && open.status === "assigned" && !open.accepted);

  return (
    <div className="driver-shell flex min-h-dvh flex-col" data-testid="driver-console">
      <header className="flex items-center justify-between gap-3 border-b border-[var(--driver-line)] px-4 py-3">
        <div>
          <p className="text-[11px] font-medium tracking-[0.16em] text-[var(--driver-text-3)]">THE LONG WAY</p>
          <p className="mt-1 text-[17px] font-medium">{robotaxi ? "Tesla Robotaxi" : "Driver"}</p>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/ride" className="driver-text-btn">
            Rider
          </Link>
          <button
            type="button"
            className="driver-ghost !w-auto px-4"
            aria-pressed={robotaxi}
            onClick={() => setRobotaxi((value) => !value)}
            data-testid="robotaxi-toggle"
          >
            {robotaxi ? "Driver mode" : "Switch to Robotaxi"}
          </button>
        </div>
      </header>

      {error ? (
        <p className="mx-4 mt-3 rounded-[12px] border border-[var(--driver-danger)] px-4 py-3 text-[15px]" role="alert">
          {error}
        </p>
      ) : null}

      {robotaxi ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <FleetConsole
            liveSuggestion={
              openSuggestion
                ? { text: openSuggestion.text, rideId: open?.rideId ?? "" }
                : null
            }
            onAcceptedSuggestion={() => {
              if (openSuggestion && open) void run("accept-change", openSuggestion.id, open.rideId);
            }}
          />
        </div>
      ) : (
        <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-4 pb-8 pt-4">
          {!board ? (
            <p className="text-[15px] text-[var(--driver-text-2)]" aria-busy="true">
              Loading the board.
            </p>
          ) : null}

          {board && queue.length === 0 ? <p className="text-[15px] text-[var(--driver-text-2)]">No rides filed.</p> : null}

          {board && queue.length > 0 && open && showQueue ? (
            <section className="flex flex-1 flex-col" data-testid="driver-queue">
              <div className="mb-4 flex gap-2 overflow-x-auto pb-1">
                {queue.map((ride) => (
                  <button
                    key={ride.rideId}
                    type="button"
                    aria-pressed={ride.rideId === openId}
                    onClick={() => {
                      setOpenId(ride.rideId);
                      setKeptSuggestionId(null);
                      setError(null);
                    }}
                    className="min-h-12 shrink-0 rounded-[12px] border px-3 text-[13px]"
                    style={{
                      borderColor: ride.rideId === openId ? "var(--driver-gold)" : "var(--driver-line)",
                      color: ride.urgent ? "var(--driver-danger)" : "var(--driver-text-2)",
                    }}
                  >
                    {ride.urgent ? "Urgent" : ride.rideId}
                  </button>
                ))}
              </div>
              <div className="rounded-[12px] border border-[var(--driver-line)] bg-[var(--driver-surface)] p-5">
                <p className="text-[22px] font-medium leading-[1.25]">{pickupLabel(open)}</p>
                <p className="mt-3 text-[17px] text-[var(--driver-text-2)]">
                  {firstNameFromRide(open)} going to {destinationLabel(open)} · {routeTitle(open)}
                </p>
                <p className="mt-2 text-[15px] text-[var(--driver-text-3)]">
                  {open.extraMinutes ? `+${open.extraMinutes} min` : "Direct"}
                  {open.fare ? ` · ${open.fare}` : ""}
                </p>
                <button
                  type="button"
                  className="driver-cta mt-8"
                  disabled={pending}
                  onClick={() => void onMyWay()}
                  data-testid="on-my-way"
                >
                  On my way
                </button>
                <button
                  type="button"
                  className="driver-text-btn mt-3 w-full"
                  onClick={nextRide}
                  data-testid="not-now"
                >
                  Not now
                </button>
              </div>
            </section>
          ) : null}

          {board && open && showInRide && !showComplete ? (
            <section className="flex flex-1 flex-col" data-testid="driver-in-ride">
              <div className="rounded-[12px] border border-[var(--driver-line)] bg-[var(--driver-surface)] px-4 py-3">
                <p className="text-[22px] font-medium leading-[1.25]">{nextInstruction(open, routeOverride)}</p>
                <p className="mt-2 text-[15px] text-[var(--driver-text-2)]">
                  {routeTitle(open, routeOverride)} · {destinationLabel(open)}
                  {open.scenic?.scenicMinutes != null ? ` · ${open.scenic.scenicMinutes} min` : open.extraMinutes ? ` · +${open.extraMinutes} min` : ""}
                </p>
              </div>
              <div className="relative mt-4 h-[48vh] min-h-[320px] overflow-hidden rounded-[12px] border border-[var(--driver-line)]">
                <DriverRouteMap line={polylineFor(open, routeOverride)} className="absolute inset-0 h-full w-full" />
              </div>
              {openSuggestion ? (
                <div className="mt-4" data-testid="driver-take-card-wrap">
                  <TakeThisWayCard
                    suggestionText={openSuggestion.text}
                    routeName={routeTitle(open, routeOverride)}
                    pending={pending}
                    onTake={() => {
                      const nextRoute = resolveScenicRouteId(null, openSuggestion.text);
                      setRouteOverride(nextRoute);
                      setKeptSuggestionId(openSuggestion.id);
                      void run("accept-change", openSuggestion.id);
                    }}
                    onKeep={() => setKeptSuggestionId(openSuggestion.id)}
                  />
                </div>
              ) : (
                <div className="mt-4 space-y-3">
                  {open.status === "assigned" && open.accepted ? (
                    <button
                      type="button"
                      className="driver-cta"
                      disabled={pending}
                      onClick={() => void run("start")}
                      data-testid="start-ride"
                    >
                      Start ride
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="driver-cta"
                    disabled={pending || open.status !== "en_route"}
                    onClick={() => void finishRide()}
                    data-testid="complete-ride"
                  >
                    Complete ride
                  </button>
                  <button
                    type="button"
                    className="driver-ghost"
                    disabled={pending}
                    onClick={() => void run("shorten")}
                    data-testid="shorten-ride"
                  >
                    Go direct
                  </button>
                </div>
              )}
            </section>
          ) : null}

          {board && open && showComplete ? (
            <section className="flex flex-1 flex-col justify-center" data-testid="driver-complete">
              <div className="rounded-[12px] border border-[var(--driver-line)] bg-[var(--driver-surface)] p-5">
                <p className="text-[32px] font-medium leading-[1.15]">Ride complete</p>
                <p className="mt-4 text-[17px] text-[var(--driver-text-2)]">
                  {open.fare ?? "$14"} · {routeTitle(open)}
                </p>
                <p className="mt-3 text-[15px] text-[var(--driver-text-3)]">
                  {open.story ?? "Quiet ride. Rider asked for the long way."}
                </p>
                <button type="button" className="driver-cta mt-8" onClick={nextRide} data-testid="next-ride">
                  Next ride
                </button>
              </div>
            </section>
          ) : null}
        </main>
      )}
    </div>
  );
}
