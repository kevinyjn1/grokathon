"use client";

import { useEffect, useState } from "react";
import { Elapsed } from "@/components/elapsed";
import { SiteHeader } from "@/components/site-header";
import { ButtonLink, TextLink } from "@/components/ui/button";
import { formatClock, formatLatency } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { OpsEvent, OpsWaiting } from "@/lib/types";

type Snapshot = { events: OpsEvent[]; waiting: OpsWaiting[] };
type Filter = "all" | "Intake" | "Dispatch" | "Driver";

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "Intake", label: "Intake" },
  { id: "Dispatch", label: "Dispatch" },
  { id: "Driver", label: "Driver" },
];

export function OpsTimeline() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");

  useEffect(() => {
    let stop = false;
    const pull = async () => {
      try {
        const response = await fetch("/api/ops", { cache: "no-store" });
        const body = (await response.json()) as Snapshot & { error?: string };
        if (stop) return;
        if (!response.ok) {
          setError(body.error ?? "The log didn't load.");
          return;
        }
        setError(null);
        setSnapshot({ events: body.events ?? [], waiting: body.waiting ?? [] });
      } catch {
        if (!stop) setError("The log didn't load.");
      }
    };
    void pull();
    const timer = setInterval(() => void pull(), 1000);
    return () => {
      stop = true;
      clearInterval(timer);
    };
  }, []);

  const events = (snapshot?.events ?? []).filter((event) => filter === "all" || event.workflow === filter);

  return (
    <div className="min-h-dvh">
      <a
        href="#content"
        className="sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:inline-flex focus:h-12 focus:items-center focus:overflow-visible focus:bg-gold focus:px-4 focus:text-gold-ink"
      >
        Skip to content
      </a>
      <SiteHeader>
        <TextLink href="/ride?new=1">Book</TextLink>
        <ButtonLink href="/drive" variant="secondary">
          Driver board
        </ButtonLink>
      </SiteHeader>
      <main id="content" className="mx-auto w-full max-w-3xl px-4 pb-16 md:px-8">
        <p className="text-sm font-semibold text-maize">Grok activity</p>
        <h1 className="mt-4 font-display text-headline md:text-display">The office log</h1>
        <p className="mt-4 max-w-xl text-muted">Every webhook out, and the callback that followed. Newest first.</p>

        {!snapshot && !error ? (
          <div className="mt-8" aria-busy="true">
            <p className="sr-only">Loading the log.</p>
            <div className="skeleton h-24 rounded-card" />
            <div className="skeleton mt-4 h-24 rounded-card" />
          </div>
        ) : null}
        {error ? (
          <p className="mt-8 rounded-card border border-line bg-surface px-4 py-4" role="alert">
            {error}
          </p>
        ) : null}

        {snapshot?.waiting.map((ride) => (
          <article key={ride.rideId} className="mt-8 rounded-card border border-line bg-surface p-4 md:p-8">
            <h2 className="font-display text-headline">Waiting on Grok dispatch</h2>
            <p className="mt-4">
              {ride.rideId}
              {ride.destination ? ` · ${ride.destination === "Duderstadt" ? "North Campus" : ride.destination}` : ""}
            </p>
            <p className="mt-2">
              <Elapsed since={ride.since} />
            </p>
            <div className="mt-4">
              <TextLink href={`/ride?id=${ride.rideId}`}>Open the ride</TextLink>
            </div>
          </article>
        ))}

        <div className="mt-8 flex flex-wrap gap-2" role="group" aria-label="Filter the log">
          {FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={filter === item.id}
              onClick={() => setFilter(item.id)}
              className={cn(
                "inline-flex min-h-12 items-center rounded-control border px-4 text-sm font-semibold",
                filter === item.id ? "border-maize bg-gold text-gold-ink" : "border-line bg-raised text-ink hover:bg-raised-hover",
              )}
            >
              {item.label}
            </button>
          ))}
        </div>

        {snapshot && events.length === 0 ? <p className="mt-8 text-muted">No Grok activity yet.</p> : null}

        <ol className="mt-8 border-l border-line">
          {events.map((event) => (
            <li key={event.id} className="relative pb-8 pl-6">
              <span className="absolute top-2 -left-1 size-2 rounded-full bg-maize" aria-hidden />
              <div className="rounded-card border border-line bg-surface p-4">
                <div className="flex items-start justify-between gap-4">
                  <p className="text-sm font-semibold text-maize">{event.workflow}</p>
                  <p className="text-sm text-muted tabular-nums">{formatClock(event.createdAt)}</p>
                </div>
                <p className="mt-4">{event.summary}</p>
                {event.summary !== event.title ? <p className="mt-2 text-sm text-muted">{event.title}</p> : null}
                {event.direction === "out" ? (
                  <p className="mt-4 text-sm text-muted">
                    {event.statusCode == null ? "Not sent" : `Delivered ${event.statusCode}`}
                    {" · Signed "}
                    {event.signed ? "yes" : "no"}
                  </p>
                ) : (
                  <p className="mt-4 text-sm text-muted">{event.direction === "in" ? "Callback in" : "On the board"}</p>
                )}
                {event.callback ? (
                  <p className="mt-2 text-sm">
                    Followed by {event.callback.title} · {formatLatency(event.callback.latencyMs)}
                  </p>
                ) : event.direction === "out" ? (
                  <p className="mt-2 text-sm text-muted">No callback yet</p>
                ) : null}
                {event.rideId ? (
                  <div className="mt-4">
                    <TextLink href={`/ride?id=${event.rideId}`}>{event.rideId}</TextLink>
                  </div>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
      </main>
    </div>
  );
}
