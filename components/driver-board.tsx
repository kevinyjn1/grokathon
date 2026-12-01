"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { getRoute } from "@/lib/catalog";
import { Button, ButtonLink } from "@/components/ui/button";
import { Clock } from "@/components/clock";
import { LegThumbnails } from "@/components/leg-thumbnails";
import { RideMap } from "@/components/ride-map";

const RoutePreview = dynamic(() => import("@/components/route-preview").then((mod) => mod.RoutePreview), { ssr: false });
import { StatusPill } from "@/components/status-pill";
import { Wordmark } from "@/components/wordmark";
import { formatClock } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ActivityItem, Ride } from "@/lib/types";

type Board = { rides: Ride[]; activity: ActivityItem[] };
type Action = "accept" | "start" | "shorten" | "complete";

export function DriverBoard() {
  const [board, setBoard] = useState<Board | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [preview, setPreview] = useState(false);

  useEffect(() => {
    let stop = false;
    const pull = async () => {
      try {
        const response = await fetch("/api/rides", { cache: "no-store" });
        if (!response.ok) return;
        const body = (await response.json()) as Board;
        if (stop) return;
        setBoard((current) => {
          if (!current) return body;
          const rides = body.rides.map((ride) => {
            const previous = current.rides.find((item) => item.rideId === ride.rideId);
            if (previous && previous.updatedAt > ride.updatedAt) return previous;
            return ride;
          });
          return { rides, activity: body.activity };
        });
        setOpenId((current) => {
          if (current && body.rides.some((ride) => ride.rideId === current)) return current;
          return body.rides[0]?.rideId ?? null;
        });
      } catch {
        if (!stop) setError("The board didn't load.");
      }
    };
    void pull();
    const timer = setInterval(() => void pull(), 1000);
    return () => {
      stop = true;
      clearInterval(timer);
    };
  }, []);

  const open = board?.rides.find((ride) => ride.rideId === openId) ?? null;
  const route = getRoute(open?.plan?.routeId);

  async function run(action: Action) {
    if (!open || pending) return;
    setPending(true);
    setError(null);
    try {
      const response = await fetch(`/api/rides/${open.rideId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const body = (await response.json()) as { ride?: Ride; error?: string };
      if (!response.ok || !body.ride) throw new Error(body.error || "That didn't update");
      const next = body.ride;
      setBoard((current) =>
        current
          ? { ...current, rides: current.rides.map((ride) => (ride.rideId === next.rideId ? next : ride)) }
          : current,
      );
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "That didn't update");
    } finally {
      setPending(false);
    }
  }

  const direct = route?.direct === true;
  const canAccept = Boolean(open && open.status === "assigned" && !open.accepted);
  const canStart = Boolean(open && open.accepted && open.status === "assigned");
  const canShorten = Boolean(open && route && !direct && (open.status === "assigned" || open.status === "en_route"));
  const canComplete = Boolean(open && open.status === "en_route");

  return (
    <div className="min-h-dvh">
      <a
        href="#content"
        className="sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:inline-flex focus:h-12 focus:w-auto focus:items-center focus:overflow-visible focus:bg-maize focus:px-4 focus:text-maize-ink"
      >
        Skip to content
      </a>
      <header className="flex items-center justify-between gap-4 px-4 py-4 md:px-8">
        <Wordmark />
        <div className="flex items-center gap-4">
          <p className="text-sm font-semibold text-muted">Driver</p>
          <ButtonLink href="/ride" variant="secondary">
            Rider
          </ButtonLink>
        </div>
      </header>
      <main id="content" className="px-4 pb-8 md:px-8">
        {!board ? <p className="text-muted">Loading the board.</p> : null}
        {error ? <p className="mb-4 text-base text-ink">{error}</p> : null}
        {board && board.rides.length === 0 ? <p className="text-muted">No rides filed.</p> : null}
        {board && board.rides.length > 0 ? (
          <div className="grid gap-6 lg:grid-cols-[20rem_minmax(0,1fr)_18rem] lg:items-start">
            <div className="flex gap-4 overflow-x-auto lg:sticky lg:top-8 lg:max-h-[calc(100dvh-4rem)] lg:flex-col lg:overflow-y-auto">
              {board.rides.map((ride) => {
                const selected = ride.rideId === openId;
                const rideRoute = getRoute(ride.plan?.routeId);
                return (
                  <button
                    key={ride.rideId}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      setOpenId(ride.rideId);
                      setError(null);
                    }}
                    className={cn(
                      "min-w-64 shrink-0 rounded-card border bg-surface px-4 py-4 text-left transition-colors duration-[160ms] lg:min-w-0 lg:shrink",
                      selected ? "border-maize" : "border-line hover:bg-raised",
                    )}
                  >
                    <p className="text-sm font-semibold">
                      {ride.urgent && ride.status !== "done" ? (
                        <span className="text-maize">Urgent</span>
                      ) : (
                        <span className="text-muted">{ride.rideId}</span>
                      )}
                      {ride.urgent && ride.status !== "done" ? (
                        <span className="ml-2 text-muted">{ride.rideId}</span>
                      ) : null}
                    </p>
                    <p className="mt-2 text-xl font-semibold">
                      {ride.destination === "Duderstadt" ? "North Campus" : (ride.destination ?? "Open ride")}
                    </p>
                    <p className="mt-2 text-sm text-muted">
                      {rideRoute?.name ?? "No route"} · {ride.plan?.driverName ?? "Unassigned"}
                    </p>
                  </button>
                );
              })}
            </div>

            {open ? (
              <article className="rounded-card border border-line bg-surface p-4 shadow-card md:p-8">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex flex-wrap items-center gap-4">
                    {open.urgent && open.status !== "done" ? (
                      <p className="text-sm font-semibold text-maize">Urgent</p>
                    ) : null}
                    <StatusPill status={open.status} />
                    <p className="text-sm text-muted">{open.rideId}</p>
                  </div>
                  <div className="shrink-0">
                    <Clock />
                  </div>
                </div>
                <h1 className="mt-8 max-w-3xl text-brief font-semibold text-pretty">{open.plan?.brief ?? "No brief yet."}</h1>
                <div className="mt-8 flex flex-wrap items-baseline justify-between gap-4">
                  <h2 className="text-xl font-semibold">{route?.name ?? "No route"}</h2>
                  <p className="text-xl font-semibold">{open.plan?.soundtrackName ?? "No soundtrack"}</p>
                </div>
                {route ? <p className="mt-4 text-base text-muted">{route.legs.join("  ·  ")}</p> : null}
                {route ? (
                  <div className="mt-4">
                    <Button variant="secondary" onClick={() => setPreview(true)}>
                      Preview
                    </Button>
                  </div>
                ) : null}
                {open.plan?.driverName ? (
                  <p className="mt-4 text-base">
                    <span className="text-muted">Driver </span>
                    <span className="font-semibold">{open.plan.driverName}</span>
                    {open.plan.pickupTime ? <span className="text-muted"> · Pickup {open.plan.pickupTime}</span> : null}
                  </p>
                ) : null}
                {open.plan ? (
                  <div className="mt-8">
                    <RideMap key={open.plan.routeId} routeId={open.plan.routeId} />
                    <LegThumbnails routeId={open.plan.routeId} />
                  </div>
                ) : null}
                <div className="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
                  <Button size="lg" variant={canAccept ? "primary" : "secondary"} disabled={!canAccept || pending} onClick={() => run("accept")}>
                    {open.accepted || open.status === "en_route" || open.status === "done" ? "Accepted" : "Accept"}
                  </Button>
                  <Button size="lg" variant={canStart ? "primary" : "secondary"} disabled={!canStart || pending} onClick={() => run("start")}>
                    {open.status === "en_route" || open.status === "done" ? "On the way" : "Start"}
                  </Button>
                  <Button size="lg" variant="secondary" disabled={!canShorten || pending} onClick={() => run("shorten")}>
                    {direct ? "Direct" : "Shorten"}
                  </Button>
                  <Button size="lg" variant={canComplete ? "primary" : "secondary"} disabled={!canComplete || pending} onClick={() => run("complete")}>
                    {open.status === "done" ? "Done" : "Complete"}
                  </Button>
                </div>
              </article>
            ) : null}

            <aside className="lg:sticky lg:top-8 lg:max-h-[calc(100dvh-4rem)] lg:overflow-y-auto">
              <h2 className="text-sm font-semibold text-muted">Activity</h2>
              <ol className="mt-4 flex flex-col gap-4">
                {board.activity.map((item) => (
                  <li key={item.id}>
                    <p className="text-sm text-ink">{item.title}</p>
                    <p className="mt-2 text-sm text-muted">{formatClock(item.createdAt)}</p>
                  </li>
                ))}
              </ol>
            </aside>
          </div>
        ) : null}
      </main>
      {preview && route ? <RoutePreview key={route.routeId} routeId={route.routeId} onClose={() => setPreview(false)} /> : null}
    </div>
  );
}
