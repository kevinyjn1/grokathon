"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { NarrationFeed, useTourSpeech } from "@/components/narration-feed";
import { RideMap } from "@/components/ride-map";
import { getRoute } from "@/lib/routes";
import { STATUS_LABEL, statusClass } from "@/lib/presentation";
import { ago, formatWhen, money } from "@/lib/time";
import type { Ride, RideStatus } from "@/lib/types";

const STEPS: RideStatus[] = ["requested", "confirmed", "en_route", "completed"];

export function StatusPage({ id }: { id: string }) {
  const [ride, setRide] = useState<Ride | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [ratingBusy, setRatingBusy] = useState<number | null>(null);
  const [ratingError, setRatingError] = useState<string | null>(null);
  const speech = useTourSpeech();

  useEffect(() => {
    let stop = false;
    async function load() {
      try {
        const response = await fetch(`/api/rides/${id}`, { cache: "no-store" });
        const payload = (await response.json()) as { ride?: Ride; error?: string };
        if (!response.ok || !payload.ride) throw new Error(payload.error || "missing");
        if (!stop) {
          setRide(payload.ride);
          setError(null);
        }
      } catch (reason) {
        if (!stop) setError(reason instanceof Error && reason.message !== "missing" ? reason.message : "missing");
      } finally {
        if (!stop) setLoading(false);
      }
    }
    load();
    const timer = window.setInterval(load, 2000);
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
  }, [id]);

  async function rate(value: number) {
    setRatingBusy(value);
    setRatingError(null);
    try {
      const response = await fetch(`/api/rides/${id}/review`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ rating: value }),
      });
      const payload = (await response.json()) as { ride?: Ride; error?: string };
      if (!response.ok || !payload.ride) throw new Error(payload.error || "The rating didn't save.");
      setRide(payload.ride);
    } catch (reason) {
      setRatingError(reason instanceof Error ? reason.message : "The rating didn't save.");
    } finally {
      setRatingBusy(null);
    }
  }

  if (loading && !ride) {
    return (
      <Shell>
        <p className="text-[#cbbba6]">Loading your ride…</p>
      </Shell>
    );
  }

  if (!ride || error === "missing") {
    return (
      <Shell>
        <h1 className="font-serif text-4xl text-[#f6efe4]">We can&apos;t find that ride.</h1>
        <p className="mt-2 text-[#cbbba6]">The link may be off by a character. New rides start on the home page.</p>
        <Link href="/" className="mt-6 inline-flex h-11 items-center rounded-lg bg-[#f0a202] px-4 font-medium text-[#1a120c]">
          Back to the routes
        </Link>
      </Shell>
    );
  }

  if (error && error !== "missing" && !ride) {
    return (
      <Shell>
        <p role="alert" className="text-[#ffc7b8]">{error}</p>
        <Button className="mt-4 h-11" type="button" onClick={() => window.location.reload()}>
          Try again
        </Button>
      </Shell>
    );
  }

  const route = getRoute(ride.routeId);
  const stepIndex = STEPS.indexOf(ride.status);

  return (
    <Shell>
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs tracking-[0.18em] text-[#f0a202] uppercase">{ride.id}</p>
        <p className="inline-flex items-center gap-2 text-xs text-[#a89880]">
          <span className="h-1.5 w-1.5 rounded-full bg-[#8eae86]" /> Live
        </p>
      </div>
      <h1 className="font-serif mt-2 text-4xl text-[#f6efe4]">{ride.routeName}</h1>
      <p className="mt-1 text-[#cbbba6]">
        {formatWhen(ride.scheduledAt)} · {ride.partySize} {ride.partySize === 1 ? "rider" : "riders"} · {money(ride.priceCents)}
      </p>

      {ride.status === "cancelled" ? (
        <div className="mt-6 rounded-2xl border border-[#4a3428] bg-[#2a1c16] p-4">
          <p className="font-serif text-2xl text-[#f6efe4]">This ride is cancelled.</p>
          <p className="mt-1 text-sm text-[#cbbba6]">{ride.cancelReason || "You won't be charged."}</p>
        </div>
      ) : (
        <ol className="mt-6 grid grid-cols-4 gap-2">
          {STEPS.map((step, index) => {
            const current = ride.status === "needs_reassignment" ? index === 1 : index === stepIndex;
            const done = ride.status === "needs_reassignment" ? index < 1 : stepIndex > index;
            return (
              <li key={step} className="min-w-0">
                <div className={`h-1 rounded-full ${done || current ? "bg-[#f0a202]" : "bg-[#3a2a20]"}`} />
                <p className={`mt-2 truncate text-[11px] sm:text-xs ${current ? "text-[#ffd78a]" : "text-[#a89880]"}`}>
                  {ride.status === "needs_reassignment" && index === 1 ? "New driver" : STATUS_LABEL[step]}
                </p>
              </li>
            );
          })}
        </ol>
      )}

      <p className={`mt-4 inline-flex rounded-full px-3 py-1 text-sm ${statusClass(ride.status)}`}>
        {STATUS_LABEL[ride.status]}
      </p>

      {ride.status === "needs_reassignment" ? (
        <p className="mt-3 text-sm text-[#ffc7b8]">Your driver had to step off. We&apos;re matching someone else.</p>
      ) : null}

      {ride.driver && ride.status !== "cancelled" && ride.status !== "requested" ? (
        <section className="mt-6 rounded-2xl border border-[#4a3428] bg-[#1c1410] p-4">
          <p className="text-xs tracking-[0.16em] text-[#a89880] uppercase">Your driver</p>
          <p className="font-serif mt-1 text-2xl text-[#f6efe4]">{ride.driver.name}</p>
          <p className="text-[#cbbba6]">
            {ride.driver.color} {ride.driver.car} · {ride.driver.plate}
          </p>
          {ride.pickupTime ? <p className="mt-2 text-sm text-[#ffd78a]">Pickup {formatWhen(ride.pickupTime)}</p> : null}
          <p className="mt-1 text-sm text-[#a89880]">Meet at {ride.pickupAddress}</p>
        </section>
      ) : (
        <section className="mt-6 rounded-2xl border border-dashed border-[#4a3428] p-4 text-sm text-[#cbbba6]">
          Pickup at {ride.pickupAddress}. A driver and a time land here as soon as dispatch confirms.
        </section>
      )}

      {route ? (
        <div className="mt-6">
          <RideMap
            scenic={route.scenic}
            fast={route.fast}
            className="h-[260px] lg:h-[320px]"
            landmarks={(ride.narration ?? []).map((line) => ({
              id: line.waypointId,
              name: line.title,
              lat: line.lat,
              lng: line.lng,
              tip: line.tip,
            }))}
            activeId={ride.narration?.[ride.narrationIndex]?.waypointId}
            hud={
              ride.narration?.[ride.narrationIndex]
                ? { kicker: "Guide", title: ride.narration[ride.narrationIndex].title }
                : { kicker: "Route", title: ride.routeName }
            }
          />
        </div>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <Link href={`/ride/${ride.id}/cabin`} className="inline-flex h-11 items-center rounded-lg bg-[#f0a202] px-4 font-medium text-[#1a120c]">
          Open in-car view
        </Link>
        {ride.playlist ? <p className="text-sm text-[#cbbba6]">{ride.playlist.name}</p> : null}
      </div>

      {ride.playlist ? (
        <section className="mt-4">
          <h2 className="font-serif text-2xl text-[#f6efe4]">{ride.playlist.name}</h2>
          <p className="text-sm text-[#a89880]">{ride.playlist.note}</p>
          <ul className="mt-2 space-y-1 text-sm">
            {ride.playlist.tracks.map((track) => (
              <li key={track.title}>
                <a href={track.href} target="_blank" rel="noreferrer" className="text-[#ffd78a]">{track.title}</a>
                <span className="text-[#a89880]"> · {track.artist}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="mt-6">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-serif text-2xl text-[#f6efe4]">Tour guide</h2>
          <Button type="button" variant="secondary" className="h-10" onClick={speech.stop}>Stop</Button>
        </div>
        {speech.speechError ? <p className="mt-2 text-sm text-[#ffc7b8]">{speech.speechError}</p> : null}
        <div className="mt-3">
          <NarrationFeed
            lines={ride.narration ?? []}
            index={ride.narrationIndex}
            speakingId={speech.speakingId}
            onPlay={(line) => speech.speak(line.waypointId, `${line.text} ${line.tip}`)}
            onSelect={async (index) => {
              const response = await fetch(`/api/rides/${ride.id}/narration`, {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ index }),
              });
              const payload = (await response.json()) as { ride?: Ride };
              if (payload.ride) setRide(payload.ride);
            }}
          />
        </div>
      </section>

      {ride.followUps && ride.followUps.length > 0 && (ride.status === "completed" || ride.status === "en_route") ? (
        <section className="mt-6">
          <h2 className="font-serif text-2xl text-[#f6efe4]">Worth a second trip</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-[#cbbba6]">
            {ride.followUps.map((item) => <li key={item}>{item}</li>)}
          </ul>
        </section>
      ) : null}

      <section className="mt-6">
        <h2 className="font-serif text-2xl text-[#f6efe4]">Notes from Lumen</h2>
        {ride.messages.length === 0 ? (
          <p className="mt-2 text-sm text-[#a89880]">Nothing yet. Confirmation shows up here.</p>
        ) : (
          <ul className="mt-3 space-y-3">
            {ride.messages.map((message) => (
              <li key={message.id} className="rounded-2xl bg-[#1c1410] px-4 py-3">
                <p className="text-xs text-[#a89880]">
                  {message.author === "grok" ? "Lumen · Grok" : message.author === "driver" ? ride.driver?.name ?? "Your driver" : "Lumen"}
                  {" · "}
                  {ago(message.createdAt)}
                </p>
                <p className="mt-1 leading-relaxed text-[#f6efe4]">{message.body}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      {ride.status === "completed" ? (
        <section className="mt-6 rounded-2xl border border-[#4a3428] p-4">
          <h2 className="font-serif text-2xl text-[#f6efe4]">How was the drive?</h2>
          {ride.rating ? (
            <p className="mt-2 text-[#cbbba6]">You gave it a {ride.rating}. Thank you — that goes to your driver.</p>
          ) : (
            <>
              <div className="mt-3 flex gap-2">
                {[1, 2, 3, 4, 5].map((value) => (
                  <Button
                    key={value}
                    type="button"
                    variant="secondary"
                    className="h-11 w-11 text-base"
                    disabled={ratingBusy !== null}
                    onClick={() => rate(value)}
                  >
                    {value}
                  </Button>
                ))}
              </div>
              {ratingError ? <p className="mt-2 text-sm text-[#ffc7b8]">{ratingError}</p> : null}
            </>
          )}
        </section>
      ) : null}
    </Shell>
  );
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-full">
      <header className="border-b border-[#4a3428]/80">
        <div className="mx-auto flex h-14 max-w-2xl items-center justify-between px-4">
          <Link href="/" className="font-serif text-xl text-[#f6efe4]">Lumen</Link>
          <a href="/driver" className="text-sm text-[#cbbba6]">Dispatch</a>
        </div>
      </header>
      <main className="mx-auto max-w-2xl px-4 py-8">{children}</main>
    </div>
  );
}
