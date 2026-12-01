"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { RideMap } from "@/components/ride-map";
import { Button, ButtonLink } from "@/components/ui/button";
import { Wordmark } from "@/components/wordmark";
import { getRoute } from "@/lib/catalog";
import { openDrivePreview, warmDrivePreview } from "@/lib/drive-preview";
import { isArrivingPhase, tripElapsedMs, tripEtaMinutes } from "@/lib/ride-eta";
import { friendlyRideLabel } from "@/lib/ride-label";
import type { Ride } from "@/lib/types";
import { cn } from "@/lib/utils";

function shortDest(ride: Ride) {
  const name = ride.scenic?.destinationName ?? ride.destination ?? "Campus";
  if (/pierpont|north campus|duderstadt/i.test(name)) return "North Campus";
  if (/union/i.test(name)) return "Michigan Union";
  if (/ross/i.test(name)) return "Ross";
  if (/stadium|big house/i.test(name)) return "Stadium";
  return name.replace(/\s*\(.*?\)\s*/g, "").trim();
}

/** True once the car should glide — after the driver taps Start ride. */
export function rideIsMoving(ride: Ride) {
  if (ride.status !== "en_route") return false;
  return Boolean(ride.plan?.tripStarted);
}

/** Status headlines — short, no odd sentences. */
export function rideStatusHeadline(ride: Ride, now = Date.now()) {
  const driver = ride.plan?.driverName ?? "Alex";
  const dest = shortDest(ride);
  const routeName =
    getRoute(ride.scenic?.routeId || ride.plan?.routeId)?.name ?? ride.scenic?.title ?? "Scenic road";
  const eta = tripEtaMinutes(ride, now);

  if (ride.status === "done") return "You've arrived";
  if (ride.status === "en_route") {
    if (ride.plan?.pickupArrived && !ride.plan?.tripStarted) return `${driver} is here`;
    if (rideIsMoving(ride)) {
      const elapsed = tripElapsedMs(ride, now);
      if (isArrivingPhase(elapsed)) {
        return `Arriving · ${dest} · ${eta ?? 1} min`;
      }
      return `Riding · ${routeName}`;
    }
  }
  // Assigned bookings already have a driver — do not say "Finding".
  if (!ride.accepted && !ride.plan?.driverName && ride.status !== "assigned") {
    return "Finding your driver";
  }
  return `${driver} is on the way · ${eta ?? 3} min`;
}

function trimGrok(text: string) {
  const cleaned = text
    .replace(/Duderstadt Center\.?/gi, "North Campus")
    .replace(/\bDuderstadt\b/gi, "North Campus")
    .replace(/\s+/g, " ")
    .trim();
  const sentences = cleaned.split(/(?<=[.!?])\s+/).filter(Boolean);
  return sentences.slice(0, 2).join(" ");
}

export function RideScreen({ rideId, embed = false }: { rideId: string; embed?: boolean }) {
  const [ride, setRide] = useState<Ride | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [askOpen, setAskOpen] = useState(false);
  const [chat, setChat] = useState("");
  const [sending, setSending] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let stop = false;
    const pull = async () => {
      try {
        const response = await fetch(`/api/rides/${rideId}`, { cache: "no-store" });
        const body = (await response.json()) as { ride?: Ride; error?: string };
        if (stop) return;
        if (!response.ok || !body.ride) {
          setError(body.error ?? "Ride not found.");
          return;
        }
        setRide(body.ride);
        setError(null);
      } catch {
        if (!stop) setError("Ride not found.");
      }
    };
    void pull();
    const timer = setInterval(() => void pull(), 1200);
    return () => {
      stop = true;
      clearInterval(timer);
    };
  }, [rideId]);

  useEffect(() => {
    if (!askOpen) return;
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [askOpen, ride?.messages.length]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const routeId = ride?.scenic?.routeId || ride?.plan?.routeId || null;
  const route = routeId ? getRoute(routeId) : null;
  const stops = useMemo(() => (ride?.scenic?.stops ?? []).slice(0, 3), [ride?.scenic?.stops]);
  const polyline = ride?.scenic?.polyline ?? route?.coordinates ?? null;
  const moving = ride ? rideIsMoving(ride) : false;

  useEffect(() => {
    if (routeId) warmDrivePreview(routeId);
  }, [routeId]);

  async function sendChat(text: string) {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    try {
      const response = await fetch(`/api/rides/${rideId}/messages`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: body }),
      });
      const json = (await response.json()) as { ride?: Ride; error?: string };
      if (response.ok && json.ride) setRide(json.ride);
      setChat("");
    } finally {
      setSending(false);
    }
  }

  async function requestMood(mood: "nature" | "lights" | "quiet") {
    const response = await fetch(`/api/rides/${rideId}/mood`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ mood }),
    });
    const json = (await response.json()) as { ride?: Ride };
    if (response.ok && json.ride) setRide(json.ride);
  }

  if (error) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-black px-5 text-ink">
        <p>{error}</p>
        <ButtonLink href="/ride?new=1">Plan a ride</ButtonLink>
      </div>
    );
  }

  if (!ride) {
    return <div className="min-h-dvh bg-black" aria-busy="true" />;
  }

  const lastGrokRaw =
    [...ride.messages].reverse().find((message) => message.from === "grok")?.text ?? "Grok is with you.";
  const lastGrok = trimGrok(lastGrokRaw);

  return (
    <div className="night-stage flex h-dvh flex-col bg-black text-ink">
      <div className="relative min-h-0 flex-1 basis-0">
        <div className="absolute inset-0">
          <RideMap
            routeId={routeId}
            polyline={polyline}
            stops={stops}
            className="h-full w-full rounded-none"
            testId="ride-map"
            fitPadBottom={120}
            moving={moving}
          />
        </div>
      </div>

      <section className="sheet sheet-solid sheet-enter z-20 flex max-h-[60dvh] shrink-0 flex-col overflow-hidden px-5 pb-[max(16px,env(safe-area-inset-bottom))] pt-1">
        <div className="sheet-handle" aria-hidden />
        {!embed ? (
          <div className="mb-2 flex items-center justify-between gap-3">
            <Wordmark />
            <span className="inline-flex items-center gap-2 rounded-full bg-raised px-3 py-2 text-[13px] text-muted">
              <span className="status-dot" aria-hidden />
              Live
            </span>
          </div>
        ) : (
          <div className="mb-2 flex items-center justify-between gap-3">
            <p className="text-[13px] font-medium text-muted">{friendlyRideLabel(ride)}</p>
            <span className="inline-flex items-center gap-2 rounded-full bg-raised px-3 py-1.5 text-[12px] text-muted">
              <span className="status-dot" aria-hidden />
              Live
            </span>
          </div>
        )}

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain pr-1">
          <div>
            <p data-testid="ride-status" className="text-[16px] font-semibold">
              {rideStatusHeadline(ride, now)}
            </p>
            <p className="mt-1 text-[13px] text-muted">{route?.name ?? ride.scenic?.title ?? "Scenic road"}</p>
            {ride.scenic?.changeLine ? (
              <p data-testid="ride-reason" className="mt-2 text-[14px] leading-snug text-muted">
                {trimGrok(ride.scenic.changeLine)}
              </p>
            ) : null}
          </div>

          {ride.plan?.soundtrackName ? (
            <div
              data-testid="now-playing"
              className="rounded-[14px] border border-line bg-raised px-4 py-3"
            >
              <p className="text-[12px] font-medium text-muted">Now playing</p>
              <p className="mt-1 text-[15px] font-semibold">{ride.plan.soundtrackName}</p>
            </div>
          ) : null}

          <ul className="space-y-2">
            {stops.map((stop, index) => (
              <li key={stop.id} data-testid="stop-item" className="flex items-start gap-3 text-[15px]">
                <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white text-[12px] font-semibold text-black">
                  {index + 1}
                </span>
                <span className="min-w-0 leading-snug">{stop.name}</span>
              </li>
            ))}
          </ul>

          <div className="rounded-[14px] border border-line bg-raised px-4 py-3">
            <div className="flex items-start justify-between gap-3">
              <p className="min-w-0 text-[14px] leading-snug text-muted">{askOpen ? "Ask Grok" : lastGrok}</p>
              <button
                type="button"
                data-testid="ask-grok"
                className="shrink-0 text-[13px] font-semibold text-ink"
                onClick={() => setAskOpen((value) => !value)}
              >
                {askOpen ? "Hide" : "Ask Grok"}
              </button>
            </div>
            {askOpen ? (
              <div className="mt-3 max-h-36 space-y-2 overflow-y-auto overscroll-contain pr-1">
                {ride.messages.slice(-8).map((message, index) => (
                  <p
                    key={`${message.from}-${index}`}
                    className={cn("text-[14px] leading-snug", message.from === "grok" ? "text-muted" : "text-ink")}
                  >
                    {message.from === "grok" ? trimGrok(message.text) : message.text}
                  </p>
                ))}
                <div ref={endRef} className="thread-end" />
              </div>
            ) : null}
          </div>

          {!ride.plan?.pickupArrived && ride.status !== "done" ? (
            <div className="flex gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <button
                type="button"
                data-testid="ride-mood-nature"
                className="shrink-0 rounded-full border border-line bg-raised px-4 py-2 text-[13px] font-medium"
                onClick={() => void requestMood("nature")}
              >
                More nature
              </button>
              <button
                type="button"
                className="shrink-0 rounded-full border border-line bg-raised px-4 py-2 text-[13px] font-medium"
                onClick={() => void requestMood("lights")}
              >
                More lights
              </button>
              <button
                type="button"
                className="shrink-0 rounded-full border border-line bg-raised px-4 py-2 text-[13px] font-medium"
                onClick={() => void requestMood("quiet")}
              >
                Quiet ride
              </button>
            </div>
          ) : null}

          {askOpen ? (
            <form
              className="flex gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                void sendChat(chat);
              }}
            >
              <input
                data-testid="chat-input"
                value={chat}
                onChange={(event) => setChat(event.target.value)}
                className="h-12 min-w-0 flex-1 rounded-full border border-line bg-raised px-4 text-[15px] outline-none"
                placeholder="Ask Grok"
              />
              <Button data-testid="chat-send" type="submit" variant="secondary" disabled={sending || !chat.trim()}>
                Send
              </Button>
            </form>
          ) : null}
        </div>

        <div className="mt-3 shrink-0 space-y-3 bg-[#0b0b0c] pt-1">
          {ride.status === "done" ? (
            <ButtonLink href={`/postcard/${ride.rideId}`} size="lg" className="w-full" data-testid="postcard-link">
              See postcard
            </ButtonLink>
          ) : (
            <div className="flex gap-3">
              <button
                type="button"
                data-testid="play-drive"
                className="inline-flex h-11 w-full items-center justify-center rounded-full bg-[#1f1f22] px-5 text-[15px] font-semibold text-white"
                onClick={() => {
                  if (routeId) openDrivePreview(routeId);
                }}
              >
                Play the drive
              </button>
              {ride.status === "en_route" || ride.accepted ? (
                <Link
                  href={`/postcard/${ride.rideId}`}
                  data-testid="postcard-link"
                  className="inline-flex h-[52px] shrink-0 items-center rounded-full px-2 text-[13px] font-medium text-muted"
                >
                  Postcard
                </Link>
              ) : null}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
