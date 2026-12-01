"use client";

import dynamic from "next/dynamic";
import { useEffect, useState, type FormEvent } from "react";
import { getDriver, getRoute } from "@/lib/catalog";
import { Button, ButtonLink } from "@/components/ui/button";
import { LegThumbnails } from "@/components/leg-thumbnails";
import { RideMap } from "@/components/ride-map";

const RoutePreview = dynamic(() => import("@/components/route-preview").then((mod) => mod.RoutePreview), { ssr: false });
import { StatusPill } from "@/components/status-pill";
import { Wordmark } from "@/components/wordmark";
import type { Ride } from "@/lib/types";

export function CustomerThread({ rideId }: { rideId: string | null }) {
  const [activeId, setActiveId] = useState<string | null>(rideId);
  const [ride, setRide] = useState<Ride | null>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [missing, setMissing] = useState(false);
  const [preview, setPreview] = useState(false);

  useEffect(() => {
    if (!activeId) return;
    let stop = false;
    const pull = async () => {
      try {
        const response = await fetch(`/api/rides/${activeId}`, { cache: "no-store" });
        const body = (await response.json()) as { ride?: Ride; error?: string };
        if (stop) return;
        if (!response.ok || !body.ride) {
          setMissing(true);
          setError(body.error ?? "That ride isn't here.");
          return;
        }
        setMissing(false);
        setRide((current) => {
          if (current && current.rideId === body.ride!.rideId && current.updatedAt > body.ride!.updatedAt) return current;
          return body.ride!;
        });
      } catch {
        if (!stop) setError("The ride didn't load.");
      }
    };
    void pull();
    const timer = setInterval(() => void pull(), 1000);
    return () => {
      stop = true;
      clearInterval(timer);
    };
  }, [activeId]);

  async function send(event: FormEvent) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || pending) return;
    setPending(true);
    setError(null);
    try {
      const response = await fetch(activeId ? `/api/rides/${activeId}/messages` : "/api/rides", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const body = (await response.json()) as { ride?: Ride; error?: string };
      if (!response.ok || !body.ride) throw new Error(body.error || "Could not send");
      setRide(body.ride);
      setDraft("");
      if (!activeId) {
        setActiveId(body.ride.rideId);
        window.history.replaceState(null, "", `/ride?id=${body.ride.rideId}`);
      }
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : "Could not send");
    } finally {
      setPending(false);
    }
  }

  const talking = !ride || ride.status === "talking";
  const route = getRoute(ride?.plan?.routeId);
  const driver = getDriver(ride?.plan?.driverName);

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
          <ButtonLink href="/drive" variant="secondary">
            Driver
          </ButtonLink>
          {rideId ? (
            <ButtonLink href="/ride?new=1">New ride</ButtonLink>
          ) : (
            <ButtonLink href="/ride" variant="secondary">
              Demo ride
            </ButtonLink>
          )}
        </div>
      </header>
      <main id="content" className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-4 pb-8 md:px-8">
        {rideId && !ride && !missing ? <p className="text-muted">Loading the ride.</p> : null}
        {error ? <p className="text-base text-ink">{error}</p> : null}

        {!ride && !rideId ? (
          <section className="py-8">
            <h1 className="text-headline font-semibold">Where to?</h1>
            <p className="mt-4 max-w-md text-muted">Tell Grok how you feel and where you are going.</p>
          </section>
        ) : null}

        {ride?.plan && route ? (
          <section className="rounded-card border border-line bg-surface p-4 shadow-card md:p-8" aria-live="polite">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h1 className="text-headline font-semibold">{route.name}</h1>
                <p className="mt-2 text-sm text-muted">
                  {route.extraMinutes === 0 ? "Direct" : `About ${route.extraMinutes} min longer`}
                  {ride.destination ? ` · ${ride.destination === "Duderstadt" ? "North Campus" : ride.destination}` : ""}
                </p>
              </div>
              <StatusPill status={ride.status} />
            </div>
            <div className="mt-8">
              <RideMap key={route.routeId} routeId={route.routeId} />
            </div>
            <div className="mt-4">
              <Button className="w-full sm:w-auto" onClick={() => setPreview(true)}>
                Preview your route
              </Button>
            </div>
            <LegThumbnails routeId={route.routeId} />
            <dl className="mt-8 grid grid-cols-2 gap-x-4 gap-y-6">
              <div>
                <dt className="text-sm text-muted">Driver</dt>
                <dd className="mt-2 text-xl font-semibold">{ride.plan.driverName}</dd>
                {driver ? <dd className="mt-2 text-sm text-muted">{driver.car}</dd> : null}
              </div>
              <div>
                <dt className="text-sm text-muted">Pickup</dt>
                <dd className="mt-2 text-xl font-semibold">{ride.plan.pickupTime}</dd>
                {ride.pickup ? <dd className="mt-2 text-sm text-muted">{ride.pickup}</dd> : null}
              </div>
              <div>
                <dt className="text-sm text-muted">Soundtrack</dt>
                <dd className="mt-2 text-xl font-semibold">{ride.plan.soundtrackName ?? "No soundtrack"}</dd>
              </div>
              <div>
                <dt className="text-sm text-muted">Fare</dt>
                <dd className="mt-2 text-xl font-semibold">{ride.fare}</dd>
              </div>
            </dl>
          </section>
        ) : null}

        {ride && ride.status === "filed" && !ride.plan ? (
          <section className="rounded-card border border-line bg-surface p-8">
            <h1 className="text-headline font-semibold">Filed</h1>
            <p className="mt-4 text-muted">Dispatch is assigning a driver.</p>
          </section>
        ) : null}

        {ride && ride.messages.length > 0 ? (
          <section className="flex flex-col gap-4">
            <h2 className="text-sm font-semibold text-muted">Conversation</h2>
            <ol className="flex flex-col gap-4">
              {ride.messages.map((message, index) =>
                message.from === "rider" ? (
                  <li key={`${message.from}-${index}`} className="flex justify-end">
                    <p className="max-w-xl rounded-card bg-raised px-4 py-4">{message.text}</p>
                  </li>
                ) : (
                  <li key={`${message.from}-${index}`} className="max-w-xl">
                    <p className="text-sm font-semibold text-muted">Grok</p>
                    <p className="mt-2">{message.text}</p>
                  </li>
                ),
              )}
            </ol>
          </section>
        ) : null}

        {talking && !missing ? (
          <form onSubmit={send} className="sticky bottom-0 flex gap-4 border-t border-line bg-canvas py-4">
            <label className="sr-only" htmlFor="ride-message">
              Message
            </label>
            <input
              id="ride-message"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="How you feel, and where you're going"
              className="h-12 min-w-0 flex-1 rounded-control border border-line bg-raised px-4 text-base text-ink outline-none placeholder:text-muted"
              autoComplete="off"
            />
            <Button type="submit" disabled={pending || draft.trim().length === 0}>
              {pending ? "Sending" : "Send"}
            </Button>
          </form>
        ) : null}
      </main>
      {preview && route ? <RoutePreview key={route.routeId} routeId={route.routeId} onClose={() => setPreview(false)} /> : null}
    </div>
  );
}
