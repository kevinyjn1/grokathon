"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { AlbumArt, DriverAvatar } from "@/components/album-art";
import { Elapsed } from "@/components/elapsed";
import { ChimeToggle, ScenicMap } from "@/components/scenic-map";
import { SiteHeader } from "@/components/site-header";
import { StatusTimeline } from "@/components/status-timeline";
import { Button, ButtonLink, TextLink } from "@/components/ui/button";
import { getRoute, listScenicRoutes } from "@/lib/catalog";
import type { Ride, ScenicPrompt } from "@/lib/types";

const RoutePreview = dynamic(() => import("@/components/route-preview").then((mod) => mod.RoutePreview), { ssr: false });

const STARTERS = [
  { label: "North Campus", text: "I'm headed to North Campus" },
  { label: "Ross", text: "Ross School of Business" },
  { label: "By the river", text: "somewhere quiet" },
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
  if (lastGrok.text.startsWith("Where") || lastGrok.text.includes("drop you")) {
    return [
      { label: "North Campus", text: "North Campus" },
      { label: "Ross", text: "Ross School of Business" },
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
  const [started, setStarted] = useState(false);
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
  const inRide = Boolean(ride && ride.status !== "talking" && ride.status !== "done" && (started || ride.accepted));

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
  const routeId = ride?.scenic?.routeId || ride?.plan?.routeId;
  const route = getRoute(routeId);
  const driver = getDriverName(ride);
  const serverChips = ride?.scenic?.prompts ?? [];
  const chips = waiting ? [] : serverChips.length > 0 ? serverChips : fallbackSuggestions(ride);
  const shownChips = greeting && !ride ? [{ label: "Same again", text: "same again" }, ...chips.slice(0, 3)] : chips.slice(0, 4);
  const place = ride?.scenic?.destinationName || (ride?.destination === "Duderstadt" ? "North Campus" : ride?.destination);
  const heading = ride?.scenic?.title || route?.name || "Your way";
  const timing =
    ride?.scenic?.deltaMinutes != null
      ? `${ride.scenic.scenicMinutes ?? "—"} min · ${ride.scenic.deltaMinutes} more than direct`
      : route
        ? route.extraMinutes === 0
          ? "Direct"
          : `${route.extraMinutes} more than direct`
        : "Stops pinned. The line waits for a real road.";
  const lastGrok = ride?.messages.filter((message) => message.from === "grok").at(-1)?.text;
  const mapPolyline = ride?.scenic?.polyline ?? route?.coordinates ?? null;
  const previewRouteId = route?.road ? route.routeId : listScenicRoutes()[0]?.routeId ?? null;
  const homeMapRoute = listScenicRoutes().find((item) => item.routeId === "arb-and-river") ?? listScenicRoutes()[0];

  return (
    <div className="night-stage min-h-dvh">
      <a
        href="#content"
        className="sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:inline-flex focus:h-12 focus:w-auto focus:items-center focus:overflow-visible focus:bg-gold focus:px-4 focus:text-gold-ink"
      >
        Skip to content
      </a>
      <SiteHeader>
        <TextLink href="/drive">Drive</TextLink>
        {rideId || (activeId && activeId !== "pending") ? (
          <ButtonLink href="/ride?new=1">New ride</ButtonLink>
        ) : (
          <ButtonLink href="/ride">Demo ride</ButtonLink>
        )}
      </SiteHeader>
      <main id="content" className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 pb-8 md:px-8">
        {rideId && !ride && !missing ? (
          <div aria-busy="true" aria-live="polite">
            <p className="sr-only">Loading the ride.</p>
            <div className="skeleton h-8 rounded-card" />
            <div className="skeleton mt-8 h-80 rounded-card" />
          </div>
        ) : null}
        {error ? (
          <p className="rounded-card border border-line bg-surface px-4 py-4 text-ink" role="alert">
            {error}
          </p>
        ) : null}
        {missing ? (
          <ButtonLink href="/ride?new=1" variant="secondary">
            Plan a ride
          </ButtonLink>
        ) : null}

        {ride ? <StatusTimeline status={ride.status} /> : null}

        {!ride && !rideId ? (
          <section className="overflow-hidden rounded-card border border-line bg-surface">
            <ScenicMap
              routeId={homeMapRoute?.routeId}
              polyline={homeMapRoute?.coordinates ?? null}
              stops={[]}
              className="h-56 md:h-72"
            />
            <div className="space-y-4 p-4 md:p-6">
              <h1 className="text-headline font-medium">{greeting ? "Welcome back" : "Where to?"}</h1>
              {greeting ? <p className="max-w-md text-ink">{greeting}</p> : <p className="max-w-md text-muted">Name a place. Grok picks a scenic road.</p>}
            </div>
          </section>
        ) : null}

        {ride?.scenic || (ride?.plan && route) ? (
          <section className="rounded-card border border-line bg-surface p-4 md:p-6" aria-live="polite">
            {inRide ? (
              <p className="text-headline font-medium">
                {heading}
                {place ? ` · ${timing.includes("min") ? timing.split("·")[0]?.trim() : ""} to ${place}` : ""}
              </p>
            ) : (
              <>
                <h1 className="text-headline font-medium">{heading}</h1>
                <p className="mt-2 text-[13px] text-muted">{timing}{place ? ` · ${place}` : ""}</p>
              </>
            )}
            {lastGrok ? <p className="mt-4 max-w-xl text-pretty text-[17px] leading-[1.4]">{lastGrok}</p> : null}
            {ride.scenic?.changeLine && ride.scenic.changeLine !== lastGrok ? <p className="mt-3 text-[17px]">{ride.scenic.changeLine}</p> : null}
            <div className="mt-6">
              <ScenicMap routeId={route?.routeId} polyline={mapPolyline} stops={ride.scenic?.stops ?? []} className="h-72 md:h-96" />
            </div>
            {ride.scenic?.stops.length ? (
              <div className="mt-3">
                <ChimeToggle />
              </div>
            ) : null}
            {!inRide && ride.plan ? (
              <div className="mt-6 flex flex-col gap-3">
                <Button className="w-full" size="lg" onClick={() => setStarted(true)} disabled={started}>
                  {started || ride.accepted ? "Ride started" : "Start this ride"}
                </Button>
                {previewRouteId ? (
                  <Button ref={previewRef} variant="secondary" className="w-full" size="lg" onClick={() => setPreview(true)}>
                    Play the drive
                  </Button>
                ) : (
                  <Button variant="secondary" className="w-full" size="lg" disabled>
                    Play the drive
                  </Button>
                )}
                <p className="text-[13px] text-muted">Street glide ships with T1. This opens the approved road preview.</p>
              </div>
            ) : null}
            {ride.plan && !inRide ? (
              <div className="mt-6 grid gap-3 md:grid-cols-2">
                <div className="flex items-center gap-4 rounded-card border border-line bg-raised p-4">
                  <AlbumArt soundtrackId={ride.plan.soundtrackId} name={ride.plan.soundtrackName} />
                  <div>
                    <p className="text-[13px] text-muted">Soundtrack</p>
                    <p className="mt-1 font-medium">{ride.plan.soundtrackName ?? "No soundtrack"}</p>
                  </div>
                </div>
                <div className="flex items-center gap-4 rounded-card border border-line bg-raised p-4">
                  <DriverAvatar name={ride.plan.driverName ?? "Driver"} />
                  <div>
                    <p className="text-[13px] text-muted">Driver</p>
                    <p className="mt-1 font-medium">{ride.plan.driverName}</p>
                    {driver ? <p className="mt-1 text-[13px] text-muted">{driver}</p> : null}
                  </div>
                </div>
              </div>
            ) : null}
            {ride.status === "done" ? (
              <ButtonLink href={`/postcard/${ride.rideId}`} className="mt-6">
                View postcard
              </ButtonLink>
            ) : null}
          </section>
        ) : null}

        {waitingDispatch && ride ? (
          <section className="rounded-card border border-line bg-surface p-4 md:p-6">
            <h1 className="text-headline font-medium">Waiting on dispatch</h1>
            <p className="mt-3 text-muted">
              The job is filed. Grok is choosing the road. <Elapsed since={ride.updatedAt} />
            </p>
          </section>
        ) : null}

        {ride && ride.messages.length > 0 && !inRide ? (
          <section className="flex flex-col gap-3">
            <h2 className="text-[11px] font-medium tracking-wide text-muted uppercase">With Grok</h2>
            <ol className="flex flex-col gap-3">
              {ride.messages.map((message, index) =>
                message.from === "rider" ? (
                  <li key={`${message.from}-${index}`} className="rise flex justify-end">
                    <p className="max-w-xl rounded-card bg-raised px-4 py-3 text-[17px]">{message.text}</p>
                  </li>
                ) : (
                  <li key={`${message.from}-${index}`} className="rise max-w-xl">
                    <p className="text-[11px] font-medium text-maize">Grok</p>
                    <p className="mt-1 rounded-card border border-line bg-surface px-4 py-3 text-[17px]">{message.text}</p>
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
          <form onSubmit={send} className="sticky bottom-0 border-t border-line bg-canvas/95 py-4 backdrop-blur-sm">
            {shownChips.length > 0 ? (
              <div className="mb-3 flex flex-wrap gap-2">
                {shownChips.map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    disabled={pending}
                    onClick={() => void submit(chip.text)}
                    className="inline-flex min-h-12 items-center rounded-control border border-line bg-transparent px-4 text-[15px] font-medium text-ink hover:bg-raised disabled:text-muted"
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            ) : null}
            <div className="flex gap-3">
              <label className="sr-only" htmlFor="ride-message">
                Message
              </label>
              <input
                ref={inputRef}
                id="ride-message"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder={ride ? "Want a change?" : "Union, Ross, North Campus…"}
                disabled={pending || waiting}
                className="h-12 min-w-0 flex-1 rounded-control border border-line bg-raised px-4 text-[17px] text-ink outline-none placeholder:text-muted disabled:text-muted"
                autoComplete="off"
              />
              <Button type="submit" disabled={pending || waiting || draft.trim().length === 0}>
                {pending ? "Sending" : ride ? "Send" : "Plan a ride"}
              </Button>
            </div>
          </form>
        ) : null}
      </main>
      {preview && previewRouteId ? (
        <RoutePreview
          key={previewRouteId}
          routeId={previewRouteId}
          onClose={() => {
            setPreview(false);
            previewRef.current?.focus();
          }}
        />
      ) : null}
    </div>
  );
}

function getDriverName(ride: Ride | null) {
  const name = ride?.plan?.driverName;
  if (!name) return null;
  if (name === "Maya") return "Volvo XC60";
  if (name === "Jordan") return "Subaru Outback";
  if (name === "Alex") return "Honda Accord";
  return null;
}
