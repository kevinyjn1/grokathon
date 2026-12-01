"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { AlbumArt, DriverAvatar } from "@/components/album-art";
import { Elapsed } from "@/components/elapsed";
import { LegThumbnails } from "@/components/leg-thumbnails";
import { ChimeToggle, ScenicMap } from "@/components/scenic-map";
import { SiteHeader } from "@/components/site-header";
import { StatusTimeline } from "@/components/status-timeline";
import { StopCard } from "@/components/stop-card";
import { Button, ButtonLink, TextLink } from "@/components/ui/button";
import { getDriver, getRoute } from "@/lib/catalog";
import type { Ride, ScenicPrompt } from "@/lib/types";

const RouteGlide = dynamic(() => import("@/components/glide/route-glide").then((mod) => mod.RouteGlide), { ssr: false });

const STARTERS = [
  { label: "Sad, North Campus", text: "I'm sad, I need to go to North Campus" },
  { label: "Tired, Bursley", text: "I'm tired, heading to Bursley" },
  { label: "The Union", text: "Take me to the Michigan Union" },
  { label: "I don't feel safe", text: "I don't feel safe" },
];

function withRiderLine(current: Ride | null, text: string): Ride {
  const now = new Date().toISOString();
  if (!current || current.rideId === "pending") {
    return {
      rideId: "pending",
      status: "talking",
      pickup: null,
      destination: null,
      mood: null,
      talk: null,
      extraMinutes: null,
      rideType: null,
      urgent: false,
      fare: null,
      accepted: false,
      messages: [{ from: "rider", text }],
      plan: null,
      scenic: null,
      suggestions: [],
      story: null,
      riderId: null,
      updatedAt: now,
    };
  }
  return { ...current, messages: [...current.messages, { from: "rider", text }], updatedAt: now };
}

function riderKey() {
  const key = "long-way-rider";
  const existing = window.localStorage.getItem(key);
  if (existing) return existing;
  const created = crypto.randomUUID();
  window.localStorage.setItem(key, created);
  return created;
}

function fallbackSuggestions(ride: Ride | null): ScenicPrompt[] {
  const lastGrok = [...(ride?.messages ?? [])].reverse().find((message) => message.from === "grok");
  if (!lastGrok) return ride && ride.messages.length > 0 ? [] : STARTERS;
  if (lastGrok.text.includes("extra minutes")) {
    return [
      { label: "0 min", text: "0" },
      { label: "8 min", text: "8" },
      { label: "15 min", text: "15" },
    ];
  }
  if (lastGrok.text.includes("silence")) {
    return [
      { label: "Silence", text: "silence" },
      { label: "If I start", text: "only if I start" },
      { label: "A chat", text: "a chat" },
    ];
  }
  if (lastGrok.text.startsWith("Where")) {
    return [
      { label: "North Campus", text: "North Campus" },
      { label: "Bursley", text: "Bursley" },
      { label: "Michigan Union", text: "Michigan Union" },
    ];
  }
  return [];
}

export function CustomerThread({ rideId }: { rideId: string | null }) {
  const [activeId, setActiveId] = useState<string | null>(rideId);
  const [ride, setRide] = useState<Ride | null>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [missing, setMissing] = useState(false);
  const [preview, setPreview] = useState(false);
  const [greeting, setGreeting] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const inputRef = useRef<HTMLInputElement>(null);
  const previewRef = useRef<HTMLButtonElement>(null);
  const threadEnd = useRef<HTMLDivElement>(null);
  const focusInput = useRef(false);
  const seenMessages = useRef(0);

  useEffect(() => {
    if (rideId) return;
    const id = riderKey();
    void fetch("/api/rider", { headers: { "x-rider-id": id }, cache: "no-store" })
      .then((response) => response.json())
      .then((body: { greeting?: string | null }) => setGreeting(body.greeting ?? null))
      .catch(() => setGreeting(null));
  }, [rideId]);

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
        setError(null);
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

  async function submit(raw: string) {
    const text = raw.trim();
    if (!text || pending) return;
    const previous = ride;
    const previousDraft = draft;
    setRide(withRiderLine(ride, text));
    setDraft("");
    setPending(true);
    setError(null);
    focusInput.current = true;
    try {
      const response = await fetch(activeId ? `/api/rides/${activeId}/messages` : "/api/rides", {
        method: "POST",
        headers: { "content-type": "application/json", "x-rider-id": riderKey() },
        body: JSON.stringify({ text }),
      });
      const body = (await response.json()) as { ride?: Ride; error?: string };
      if (!response.ok || !body.ride) throw new Error(body.error || "Could not send");
      setRide(body.ride);
      if (!activeId) {
        setActiveId(body.ride.rideId);
        window.history.replaceState(null, "", `/ride?id=${body.ride.rideId}`);
      }
    } catch (sendError) {
      setRide(previous);
      setDraft(previousDraft);
      setError(sendError instanceof Error ? sendError.message : "Could not send");
    } finally {
      setPending(false);
    }
  }

  function send(event: FormEvent) {
    event.preventDefault();
    void submit(draft);
  }

  const talking = !ride || ride.status === "talking";
  const canCompose = Boolean(!missing && (!ride || talking || (!ride.urgent && ride.status !== "done" && (ride.scenic?.prompts.length ?? 0) > 0)));
  const waiting = Boolean(ride && ride.status === "talking" && ride.messages.at(-1)?.from === "rider");
  const showWait = Boolean(waiting && ride && Date.parse(ride.updatedAt) + 200 <= now);

  useEffect(() => {
    if (!waiting) return;
    const timer = window.setTimeout(() => setNow(Date.now()), 200);
    return () => window.clearTimeout(timer);
  }, [waiting, ride?.updatedAt]);

  useEffect(() => {
    const count = ride?.messages.length ?? 0;
    if (count > seenMessages.current && seenMessages.current > 0) {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      threadEnd.current?.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
    }
    seenMessages.current = count;
  }, [ride?.messages.length]);

  useEffect(() => {
    if (!focusInput.current || pending || waiting) return;
    inputRef.current?.focus();
    focusInput.current = false;
  }, [pending, waiting, ride?.messages.length]);
  const waitingDispatch = Boolean(ride && ride.status === "filed" && !ride.plan);
  const route = getRoute(ride?.plan?.routeId);
  const glideRouteId = ride?.scenic?.routeId ?? null;
  const driver = getDriver(ride?.plan?.driverName);
  const serverChips = ride?.scenic?.prompts ?? [];
  const chips = waiting ? [] : serverChips.length > 0 ? serverChips : fallbackSuggestions(ride);
  const shownChips = greeting && !ride ? [{ label: "Same again", text: "same again" }, ...chips] : chips;
  const place = ride?.scenic?.destinationName || (ride?.destination === "Duderstadt" ? "North Campus" : ride?.destination);
  const heading = route?.name || ride?.scenic?.title || "Your way";
  const timing =
    ride?.scenic?.deltaMinutes != null
      ? `About ${ride.scenic.deltaMinutes} min longer than direct`
      : route
        ? route.extraMinutes === 0
          ? "Direct"
          : `About ${route.extraMinutes} min longer`
        : "Stops pinned. The line waits for a real road.";

  return (
    <div className="min-h-dvh">
      <a
        href="#content"
        className="sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:inline-flex focus:h-12 focus:w-auto focus:items-center focus:overflow-visible focus:bg-gold focus:px-4 focus:text-gold-ink"
      >
        Skip to content
      </a>
      <SiteHeader>
        <TextLink href="/drive">Drive</TextLink>
        <TextLink href="/ops">Grok</TextLink>
        {rideId || (activeId && activeId !== "pending") ? (
          <ButtonLink href="/ride?new=1">New ride</ButtonLink>
        ) : (
          <ButtonLink href="/ride">Demo ride</ButtonLink>
        )}
      </SiteHeader>
      <main id="content" className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 pb-8 md:px-8">
        {rideId && !ride && !missing ? (
          <div aria-busy="true" aria-live="polite">
            <p className="sr-only">Loading the ride.</p>
            <div className="skeleton h-8 rounded-card" />
            <div className="skeleton mt-8 h-80 rounded-card" />
            <div className="mt-8 grid gap-4 md:grid-cols-2">
              <div className="skeleton h-24 rounded-card" />
              <div className="skeleton h-24 rounded-card" />
            </div>
          </div>
        ) : null}
        {error ? (
          <p className="rounded-card border border-line bg-surface px-4 py-4 text-ink" role="alert">
            {error}
          </p>
        ) : null}
        {missing ? (
          <ButtonLink href="/ride?new=1" variant="secondary">
            Book a ride
          </ButtonLink>
        ) : null}

        {ride ? <StatusTimeline status={ride.status} /> : null}

        {!ride && !rideId ? (
          <section className="py-8">
            <p className="text-sm font-semibold text-maize">Grok</p>
            <h1 className="mt-4 font-display text-headline italic md:text-display">Where to?</h1>
            {greeting ? <p className="mt-4 max-w-md text-ink">{greeting}</p> : null}
            <p className="mt-4 max-w-md text-muted">Tell Grok how you feel and where you are going.</p>
          </section>
        ) : null}

        {ride?.plan && (route || ride.scenic) ? (
          <section className="route-in rounded-card border border-line bg-surface p-4 shadow-card md:p-8" aria-live="polite">
            <h1 className="font-display text-headline md:text-display">{heading}</h1>
            {ride.messages.filter((message) => message.from === "grok").at(-1)?.text ? (
              <p className="mt-4 max-w-xl text-pretty">{ride.messages.filter((message) => message.from === "grok").at(-1)?.text}</p>
            ) : null}
            <p className="mt-4 text-muted">
              {timing}
              {place ? ` · ${place}` : ""}
            </p>
            {ride.scenic?.changeLine && ride.scenic.changeLine !== ride.messages.filter((message) => message.from === "grok").at(-1)?.text ? (
              <p className="mt-4">{ride.scenic.changeLine}</p>
            ) : null}
            <div className="mt-8">
              <ScenicMap
                routeId={route?.routeId}
                polyline={ride.scenic?.polyline}
                stops={ride.scenic?.stops ?? []}
                className="h-64 md:h-96"
              />
            </div>
            {ride.scenic?.stops.length ? (
              <div className="mt-4">
                <ChimeToggle />
              </div>
            ) : null}
            {glideRouteId ? (
              <Button ref={previewRef} className="mt-4 w-full" size="lg" onClick={() => setPreview(true)}>
                Play the drive
              </Button>
            ) : null}
            <div className="mt-8 grid gap-4 md:grid-cols-2">
              <div className="flex items-center gap-4 rounded-card border border-line bg-raised p-4">
                <AlbumArt soundtrackId={ride.plan.soundtrackId} name={ride.plan.soundtrackName} />
                <div>
                  <p className="text-sm text-muted">Soundtrack</p>
                  <p className="mt-2 text-title font-semibold">{ride.plan.soundtrackName ?? "No soundtrack"}</p>
                </div>
              </div>
              <div className="flex items-center gap-4 rounded-card border border-line bg-raised p-4">
                <DriverAvatar name={ride.plan.driverName ?? "Driver"} />
                <div>
                  <p className="text-sm text-muted">Driver</p>
                  <p className="mt-2 text-title font-semibold">{ride.plan.driverName}</p>
                  {driver ? <p className="mt-2 text-sm text-muted">{driver.car}</p> : null}
                </div>
              </div>
            </div>
            <dl className="mt-8 grid grid-cols-2 gap-4">
              <div>
                <dt className="text-sm text-muted">Pickup</dt>
                <dd className="mt-2 text-title font-semibold">{ride.plan.pickupTime}</dd>
                {ride.pickup ? <dd className="mt-2 text-sm text-muted">{ride.pickup}</dd> : null}
              </div>
              <div>
                <dt className="text-sm text-muted">Fare</dt>
                <dd className="mt-2 text-title font-semibold">{ride.fare}</dd>
              </div>
            </dl>
            {ride.scenic?.stops.length ? (
              <ul className="mt-8 grid grid-cols-2 gap-4 md:grid-cols-3">
                {ride.scenic.stops.map((stop) => (
                  <StopCard key={stop.id} stop={stop} />
                ))}
              </ul>
            ) : route ? (
              <LegThumbnails routeId={route.routeId} />
            ) : null}
            {ride.status === "done" ? (
              <ButtonLink href={`/postcard/${ride.rideId}`} variant="secondary" className="mt-8">
                Ride postcard
              </ButtonLink>
            ) : null}
          </section>
        ) : null}

        {waitingDispatch && ride ? (
          <section className="rounded-card border border-line bg-surface p-4 md:p-8">
            <h1 className="font-display text-headline">Waiting on Grok dispatch</h1>
            <p className="mt-4 text-muted">
              The job is filed. Grok is choosing the road. <Elapsed since={ride.updatedAt} />
            </p>
          </section>
        ) : null}

        {ride && ride.messages.length > 0 ? (
          <section className="flex flex-col gap-4">
            <h2 className="text-sm font-semibold text-muted">With Grok</h2>
            <ol className="flex flex-col gap-4">
              {ride.messages.map((message, index) =>
                message.from === "rider" ? (
                  <li key={`${message.from}-${index}`} className="rise flex justify-end">
                    <p className="max-w-xl rounded-card bg-raised px-4 py-4">{message.text}</p>
                  </li>
                ) : (
                  <li key={`${message.from}-${index}`} className="rise max-w-xl">
                    <p className="text-sm font-semibold text-maize">Grok</p>
                    <p className="mt-2 rounded-card border border-line bg-surface px-4 py-4">{message.text}</p>
                  </li>
                ),
              )}
            </ol>
            {showWait ? (
              <div className="rise flex min-h-12 items-center gap-4" aria-live="polite">
                <span className="size-2 rounded-full bg-maize" aria-hidden />
                <p>Grok is thinking…</p>
                <Elapsed since={ride.updatedAt} />
              </div>
            ) : null}
            <div ref={threadEnd} className="thread-end" />
          </section>
        ) : null}

        {canCompose ? (
          <form onSubmit={send} className="sticky bottom-0 border-t border-line bg-canvas py-4">
            {shownChips.length > 0 ? (
              <div className="mb-4 flex flex-wrap gap-2">
                {shownChips.map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    disabled={pending}
                    onClick={() => void submit(chip.text)}
                    className="inline-flex min-h-12 items-center rounded-control border border-line bg-raised px-4 text-base text-ink hover:bg-raised-hover disabled:text-muted"
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            ) : null}
            <div className="flex gap-4">
              <label className="sr-only" htmlFor="ride-message">
                Message
              </label>
              <input
                ref={inputRef}
                id="ride-message"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder="How you feel, and where you're going"
                disabled={pending || waiting}
                className="h-12 min-w-0 flex-1 rounded-control border border-line bg-raised px-4 text-base text-ink outline-none placeholder:text-muted disabled:text-muted"
                autoComplete="off"
              />
              <Button type="submit" disabled={pending || waiting || draft.trim().length === 0}>
                {pending ? "Sending" : "Send"}
              </Button>
            </div>
          </form>
        ) : null}
      </main>
      {preview && glideRouteId ? (
        <RouteGlide
          key={glideRouteId}
          routeId={glideRouteId}
          onClose={() => {
            setPreview(false);
            previewRef.current?.focus();
          }}
        />
      ) : null}
    </div>
  );
}
