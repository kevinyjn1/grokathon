"use client";

import { useEffect, useState } from "react";
import { Elapsed } from "@/components/elapsed";
import { Clock } from "@/components/clock";
import { LegThumbnails } from "@/components/leg-thumbnails";
import { ScenicMap } from "@/components/scenic-map";
import { SiteHeader } from "@/components/site-header";
import { StatusPill } from "@/components/status-pill";
import { Button, TextLink } from "@/components/ui/button";
import { getRoute } from "@/lib/catalog";
import { openDrivePreview, playableRouteId } from "@/lib/drive-preview";
import { drawableRoadLine } from "@/lib/road-line";
import { formatClock } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ActivityItem, Ride } from "@/lib/types";

type Board = { rides: Ride[]; activity: ActivityItem[] };
type Action = "accept" | "arrived" | "start" | "shorten" | "complete";

function placeName(destination: string | null) {
  if (destination === "Duderstadt") return "North Campus";
  return destination ?? "Open ride";
}

export function DriverBoard() {
  const [board, setBoard] = useState<Board | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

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
  const route = getRoute(open?.scenic?.routeId || open?.plan?.routeId);
  const previewLine = drawableRoadLine(open?.scenic?.polyline ?? null);
  const glideRouteId = previewLine ? playableRouteId(open?.scenic?.routeId || route?.routeId) || null : null;
  const scenicTitle = open?.scenic?.title;
  const waiting = Boolean(open && open.status === "filed" && !open.plan);
  const urgent = Boolean(open && open.urgent && open.status !== "done");

  async function run(action: Action | "accept-change", suggestionId?: string) {
    if (!open || pending) return;
    setPending(true);
    setError(null);
    try {
      const response = await fetch(`/api/rides/${open.rideId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, suggestionId }),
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
  const canArrive = Boolean(open && open.accepted && !open.plan?.pickupArrived && open.status !== "done");
  const canStart = Boolean(open && open.accepted && open.plan?.pickupArrived && !open.plan?.tripStarted);
  const canShorten = Boolean(open && route && !direct && (open.status === "assigned" || open.status === "en_route"));
  const canComplete = Boolean(open && open.status === "en_route" && open.plan?.tripStarted);

  return (
    <div className="night-stage min-h-dvh">
      <a
        href="#content"
        className="sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:inline-flex focus:h-12 focus:w-auto focus:items-center focus:overflow-visible focus:bg-gold focus:px-4 focus:text-gold-ink"
      >
        Skip to content
      </a>
      <SiteHeader>
        <p className="text-sm font-semibold text-muted">Driver</p>
        <TextLink href="/ride">Rider</TextLink>
        <TextLink href="/ops">Grok</TextLink>
      </SiteHeader>
      <main id="content" className="night-stage px-4 pb-8 md:px-8">
        {!board ? (
          <div aria-busy="true">
            <p className="sr-only">Loading the board.</p>
            <div className="grid gap-6 lg:grid-cols-[20rem_minmax(0,1fr)_18rem]">
              <div className="skeleton h-32 rounded-card" />
              <div className="skeleton h-80 rounded-card" />
              <div className="skeleton h-40 rounded-card" />
            </div>
          </div>
        ) : null}
        {error ? (
          <p className="mb-4 rounded-card border border-line bg-surface px-4 py-4" role="alert">
            {error}
          </p>
        ) : null}
        {board && board.rides.length === 0 ? <p className="text-muted">No rides filed.</p> : null}
        {board && board.rides.length > 0 ? (
          <div className="grid gap-6 lg:grid-cols-[20rem_minmax(0,1fr)_18rem] lg:items-start">
            <div className="order-2 flex gap-4 overflow-x-auto lg:sticky lg:top-8 lg:order-1 lg:max-h-[calc(100dvh-4rem)] lg:flex-col lg:overflow-y-auto">
              {board.rides.map((ride) => {
                const selected = ride.rideId === openId;
                const rideRoute = getRoute(ride.plan?.routeId);
                const rideUrgent = ride.urgent && ride.status !== "done";
                const rideWaiting = ride.status === "filed" && !ride.plan;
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
                      "min-h-16 min-w-64 shrink-0 rounded-card border-2 bg-surface px-4 py-4 text-left transition-colors duration-[160ms] lg:min-w-0 lg:shrink",
                      rideUrgent ? "border-urgent" : selected ? "border-maize" : "border-line hover:bg-raised",
                    )}
                  >
                    <p className="text-sm font-semibold">
                      {rideUrgent ? <span className="text-urgent">Urgent</span> : <span className="text-muted">{ride.rideId}</span>}
                      {rideUrgent ? <span className="ml-2 text-muted">{ride.rideId}</span> : null}
                    </p>
                    <p className="mt-2 text-title font-semibold">{placeName(ride.destination)}</p>
                    {rideWaiting ? (
                      <p className="mt-2 text-sm font-semibold text-maize">Waiting on Grok dispatch</p>
                    ) : (
                      <p className="mt-2 text-sm text-muted">
                        {rideRoute?.name ?? ride.scenic?.title ?? "No route"} · {ride.plan?.driverName ?? "Unassigned"}
                      </p>
                    )}
                  </button>
                );
              })}
            </div>

            {open ? (
              <article
                className={cn(
                  "order-1 rounded-card border-2 bg-surface p-4 shadow-card md:p-8 lg:order-2",
                  urgent ? "border-urgent" : "border-line",
                )}
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex flex-wrap items-center gap-4">
                    {urgent ? <p className="text-sm font-semibold text-urgent">Urgent</p> : null}
                    <StatusPill status={open.status} />
                    <p className="text-sm text-muted">{open.rideId}</p>
                  </div>
                  <div className="shrink-0">
                    <Clock />
                  </div>
                </div>
                {waiting ? (
                  <>
                    <h1 className="mt-8 text-brief font-medium text-pretty">Waiting on dispatch</h1>
                    <p className="mt-4 text-muted">
                      Filed{open.destination ? ` for ${placeName(open.destination)}` : ""}. <Elapsed since={open.updatedAt} />
                    </p>
                  </>
                ) : (
                  <h1 className="mt-8 max-w-3xl text-brief font-medium text-pretty">{open.plan?.brief ?? "No brief yet."}</h1>
                )}
                <div className="mt-8 flex flex-wrap items-baseline justify-between gap-4">
                  <h2 className="text-title font-semibold">{route?.name ?? scenicTitle ?? "No route"}</h2>
                  <p className="text-title font-semibold">{open.plan?.soundtrackName ?? "No soundtrack"}</p>
                </div>
                {route ? <p className="mt-4 text-muted">{route.legs.join("  ·  ")}</p> : null}
                {route ? (
                  <div className="mt-4">
                    {glideRouteId ? (
                      <Button
                        variant="secondary"
                        data-testid="play-drive"
                        onClick={() => {
                          if (glideRouteId && previewLine) openDrivePreview(glideRouteId, previewLine);
                        }}
                      >
                        Play the drive
                      </Button>
                    ) : null}
                  </div>
                ) : null}
                {open.suggestions.some((item) => item.status === "open") ? (
                  <div className="mt-8 rounded-card border border-line bg-raised p-4">
                    <p className="text-sm font-semibold text-maize">Change of plan</p>
                    {open.suggestions
                      .filter((item) => item.status === "open")
                      .map((item) => (
                        <div key={item.id} className="mt-4">
                          <p>{item.text}</p>
                          <Button className="mt-4" disabled={pending} onClick={() => run("accept-change", item.id)}>
                            Take this way
                          </Button>
                        </div>
                      ))}
                  </div>
                ) : null}
                {open.plan?.driverName ? (
                  <p className="mt-4">
                    <span className="text-muted">Driver </span>
                    <span className="font-semibold">{open.plan.driverName}</span>
                    {open.plan.pickupTime ? <span className="text-muted"> · Pickup {open.plan.pickupTime}</span> : null}
                  </p>
                ) : null}
                {open.plan || open.scenic ? (
                  <div className="mt-8">
                    <ScenicMap
                      routeId={open.scenic?.routeId || open.plan?.routeId}
                      polyline={open.scenic?.polyline ?? route?.coordinates ?? null}
                      stops={open.scenic?.stops ?? []}
                      className="h-64"
                    />
                    {route && !route.road ? <LegThumbnails routeId={route.routeId} /> : null}
                  </div>
                ) : null}
                <div className="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-5">
                  <Button className="w-full" size="lg" variant={canAccept ? "primary" : "secondary"} disabled={!canAccept || pending} onClick={() => run("accept")}>
                    {open.accepted || open.status === "en_route" || open.status === "done" ? "Accepted" : "Accept"}
                  </Button>
                  <Button className="w-full" size="lg" variant={canArrive ? "primary" : "secondary"} disabled={!canArrive || pending} onClick={() => run("arrived")}>
                    Arrived
                  </Button>
                  <Button className="w-full" size="lg" variant={canStart ? "primary" : "secondary"} disabled={!canStart || pending} onClick={() => run("start")}>
                    {open.plan?.tripStarted || open.status === "done" ? "Riding" : "Start"}
                  </Button>
                  <Button className="w-full" size="lg" variant="secondary" disabled={!canShorten || pending} onClick={() => run("shorten")}>
                    {direct ? "Direct" : "Shorten"}
                  </Button>
                  <Button className="w-full" size="lg" variant={canComplete ? "primary" : "secondary"} disabled={!canComplete || pending} onClick={() => run("complete")}>
                    {open.status === "done" ? "Done" : "Complete"}
                  </Button>
                </div>
              </article>
            ) : null}

            <aside className="order-3 lg:sticky lg:top-8 lg:max-h-[calc(100dvh-4rem)] lg:overflow-y-auto">
              <div className="flex items-center justify-between gap-4">
                <h2 className="text-sm font-semibold text-muted">Activity</h2>
                <TextLink href="/ops">Grok activity</TextLink>
              </div>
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
    </div>
  );
}
