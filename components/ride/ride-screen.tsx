"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { BackButton } from "@/components/back-button";
import { SayField } from "@/components/voice/say-field";
import { SpeakerToggle } from "@/components/voice/speaker-toggle";
import { useSpeaker } from "@/components/voice/use-speaker";
import { RideMap } from "@/components/ride-map";
import { Button, ButtonLink } from "@/components/ui/button";
import { Wordmark } from "@/components/wordmark";
import { getRoute } from "@/lib/catalog";
import { openDrivePreview, warmDrivePreview } from "@/lib/drive-preview";
import { assignedPickupLabel, livePickupMinutes } from "@/lib/pickup-eta";
import { arrivingEtaMinutes, isArrivingPhase, tripElapsedMs } from "@/lib/ride-eta";
import { friendlyRideLabel, routeDisplayName } from "@/lib/ride-label";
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
  const routeName = routeDisplayName(ride);
  if (ride.status === "done") return ride.story === "Cancelled" ? "Ride cancelled" : "You've arrived";
  if (!ride.plan?.driverName) return "Finding your driver";
  if (ride.status === "en_route") {
    if (ride.plan?.pickupArrived && !ride.plan?.tripStarted) return `${driver} is here`;
    if (rideIsMoving(ride)) {
      const elapsed = tripElapsedMs(ride, now);
      if (isArrivingPhase(elapsed)) {
        return `Arriving · ${dest} · ${arrivingEtaMinutes(elapsed)} min`;
      }
      return `Riding · ${routeName}`;
    }
  }
  if (!ride.accepted && !ride.plan?.driverName && ride.status !== "assigned") {
    return "Finding your driver";
  }
  const pickupLeft = livePickupMinutes(ride.plan, now);
  return pickupLeft == null ? `${driver} is on the way` : `${driver} is on the way · ${pickupLeft} min`;
}

/** Short phase for the status pill. Headline copy stays in rideStatusHeadline. */
export function ridePhaseLabel(ride: Ride, now = Date.now()) {
  if (ride.status === "done") return "Arrived";
  if (!ride.plan?.driverName) return "Finding";
  if (ride.status === "en_route" && ride.plan.pickupArrived && !ride.plan.tripStarted) return "At pickup";
  if (rideIsMoving(ride)) return isArrivingPhase(tripElapsedMs(ride, now)) ? "Arriving" : "Riding";
  return "On the way";
}

/** Gold marks a driver who is assigned and not finished. Waiting and arrived stay neutral. */
export function rideIsLive(ride: Ride) {
  return Boolean(ride.plan?.driverName) && ride.status !== "done";
}

function rideContextLine(ride: Ride, now = Date.now()) {
  const routeName = routeDisplayName(ride);
  const destName = ride.scenic?.destinationName ?? ride.destination;
  const dest = destName ? shortDest(ride) : null;

  if (ride.status === "done" || !ride.plan?.driverName) return routeName;
  if (ride.status === "en_route" && ride.plan.pickupArrived && !ride.plan.tripStarted) {
    return "At pickup. The car moves when the ride starts.";
  }
  if (rideIsMoving(ride)) {
    if (isArrivingPhase(tripElapsedMs(ride, now))) return routeName;
    return dest ? `Toward ${dest}` : null;
  }
  return routeName;
}

function RidePhasePill({ live, label }: { live: boolean; label: string }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-2 rounded-full bg-raised px-3 py-2 text-[13px] font-semibold text-ink">
      <span
        className={cn(
          "inline-block h-2 w-2 shrink-0 rounded-full",
          live ? "bg-[#f5b544] shadow-[0_0_0_3px_rgba(245,181,68,0.18)]" : "bg-[#6e6e73]",
        )}
        aria-hidden
      />
      {label}
    </span>
  );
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
  const [chat, setChat] = useState("");
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [car, setCar] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const endRef = useRef<HTMLDivElement>(null);
  const { on: speakerOn, toggle: toggleSpeaker, speak } = useSpeaker();
  const spoken = useRef("");
  const speakerWasOn = useRef(false);
  const grokLine = ride?.scenic?.changeLine
    ? trimGrok(ride.scenic.changeLine)
    : trimGrok(ride?.messages.filter((message) => message.from === "grok").at(-1)?.text ?? "");

  useEffect(() => {
    if (!speakerOn) {
      speakerWasOn.current = false;
      return;
    }
    const turnedOn = !speakerWasOn.current;
    speakerWasOn.current = true;
    if (!grokLine) return;
    if (!turnedOn && spoken.current === grokLine) return;
    spoken.current = grokLine;
    speak(grokLine);
  }, [speakerOn, speak, grokLine]);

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
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [ride?.messages.length, sending]);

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

  useEffect(() => {
    const name = ride?.plan?.driverName;
    if (!name) {
      const frame = requestAnimationFrame(() => setCar(null));
      return () => cancelAnimationFrame(frame);
    }
    let stop = false;
    void fetch("/api/drivers", { cache: "no-store" })
      .then((response) => response.json())
      .then((body: { drivers?: { name: string; car: string }[] }) => {
        if (stop) return;
        setCar(body.drivers?.find((driver) => driver.name === name)?.car ?? null);
      })
      .catch(() => {
        if (!stop) setCar(null);
      });
    return () => {
      stop = true;
    };
  }, [ride?.plan?.driverName]);

  async function cancelRide() {
    if (!ride || sending) return;
    setSending(true);
    try {
      const response = await fetch(`/api/rides/${ride.rideId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "cancel" }),
      });
      const json = (await response.json()) as { ride?: Ride; error?: string };
      if (!response.ok || !json.ride) {
        setChatError(json.error ?? "This ride can't be cancelled.");
        return;
      }
      setRide(json.ride);
      setConfirmCancel(false);
    } catch {
      setChatError("This ride can't be cancelled.");
    } finally {
      setSending(false);
    }
  }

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
      if (!response.ok || !json.ride) {
        setChatError(json.error ?? "Grok didn't get that. Try again.");
        return;
      }
      setRide(json.ride);
      setChat("");
      setChatError(null);
    } catch {
      setChatError("Grok didn't get that. Try again.");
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
        {embed ? null : <BackButton href="/" />}
        <p>{error}</p>
        <ButtonLink href="/ride?new=1">Plan a ride</ButtonLink>
      </div>
    );
  }

  if (!ride) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-black px-5 text-[15px] text-muted" aria-busy="true">
        {embed ? null : <BackButton href="/" />}
        Loading your ride
      </div>
    );
  }

  const live = rideIsLive(ride);
  const contextLine = rideContextLine(ride, now);
  const headline = rideStatusHeadline(ride, now);

  return (
    <div className="night-stage rider-voice flex h-dvh flex-col bg-black text-ink">
      {embed ? null : <BackButton href="/" />}
      <SpeakerToggle on={speakerOn} onToggle={toggleSpeaker} />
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
            <RidePhasePill live={live} label={ridePhaseLabel(ride, now)} />
          </div>
        ) : (
          <div className="mb-2 flex items-center justify-between gap-3">
            <p className="min-w-0 truncate text-[13px] font-medium text-muted">{friendlyRideLabel(ride)}</p>
            <RidePhasePill live={live} label={ridePhaseLabel(ride, now)} />
          </div>
        )}
        {assignedPickupLabel(ride.plan, now) ? (
          <p className="mb-2 text-[15px] font-medium" data-testid="pickup-eta">
            {assignedPickupLabel(ride.plan, now)}
          </p>
        ) : null}

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain pr-1">
          <div>
            <p data-testid="ride-status" aria-live="polite" className="text-[22px] leading-[26px] font-semibold tracking-[-0.02em]">
              {headline}
            </p>
            {ride.plan?.driverName && ride.status !== "done" ? (
              <p className="mt-1 text-[15px] leading-snug" data-testid="ride-driver">
                {ride.plan.driverName}
                {car ? ` · ${car}` : ""}
              </p>
            ) : null}
            {contextLine && contextLine !== headline ? (
              <p className="mt-1 text-[15px] leading-snug text-muted">{contextLine}</p>
            ) : null}
            {ride.fare ? (
              <p className="mt-2 text-[15px]" data-testid="ride-fare">
                <span className="text-muted">Fare </span>
                <span className="font-semibold">{ride.fare}</span>
              </p>
            ) : null}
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
              <p className="text-[13px] font-medium text-muted">Now playing</p>
              <p className="mt-1 text-[15px] font-semibold">{ride.plan.soundtrackName}</p>
            </div>
          ) : null}

          {stops.length > 0 ? (
            <div>
              <p className="mb-2 text-[13px] font-medium text-muted">Along this road</p>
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
            </div>
          ) : null}

          <div className="rounded-[14px] border border-line bg-raised px-4 py-3" data-testid="grok-thread">
            <p className="text-[13px] font-medium text-muted">Grok</p>
            <div className="mt-2 max-h-36 space-y-2 overflow-y-auto overscroll-contain pr-1">
              {ride.messages.slice(-8).map((message, index) => (
                <p
                  key={`${message.from}-${index}`}
                  className={cn("text-[15px] leading-snug", message.from === "grok" ? "text-ink" : "text-muted")}
                >
                  {message.from === "grok" ? trimGrok(message.text) : message.text}
                </p>
              ))}
              {sending ? (
                <p className="text-[15px] leading-snug text-muted" data-testid="grok-typing">
                  Grok is answering
                </p>
              ) : null}
              <div ref={endRef} className="thread-end" />
            </div>
          </div>

          {!ride.plan?.pickupArrived && ride.status !== "done" ? (
            <div>
              <p className="mb-2 text-[13px] font-medium text-muted">Ask for a different road</p>
              <div className="flex gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <button
                type="button"
                data-testid="ride-mood-nature"
                className="inline-flex h-11 shrink-0 items-center rounded-full border border-line bg-raised px-4 text-[14px] font-medium"
                onClick={() => void requestMood("nature")}
              >
                More nature
              </button>
              <button
                type="button"
                className="inline-flex h-11 shrink-0 items-center rounded-full border border-line bg-raised px-4 text-[14px] font-medium"
                onClick={() => void requestMood("lights")}
              >
                More lights
              </button>
              <button
                type="button"
                className="inline-flex h-11 shrink-0 items-center rounded-full border border-line bg-raised px-4 text-[14px] font-medium"
                onClick={() => void requestMood("quiet")}
              >
                Quiet ride
              </button>
              </div>
            </div>
          ) : null}

        </div>

        <div className="mt-3 shrink-0 bg-[#0b0b0c] pt-1">
          {ride.status === "done" ? (
            ride.story === "Cancelled" ? (
              <ButtonLink href="/ride?new=1" size="lg" className="w-full">
                Plan another ride
              </ButtonLink>
            ) : (
              <ButtonLink href={`/postcard/${ride.rideId}`} size="lg" className="w-full" data-testid="see-postcard">
                See postcard
              </ButtonLink>
            )
          ) : routeId || ride.status === "en_route" || ride.accepted ? (
            <div className="flex gap-3">
              {routeId ? (
                <Button
                  type="button"
                  size="lg"
                  data-testid="play-drive"
                  className="min-w-0 flex-1"
                  onClick={() => openDrivePreview(routeId)}
                >
                  Play the drive
                </Button>
              ) : null}
              {ride.status === "en_route" || ride.accepted ? (
                <Link
                  href={`/postcard/${ride.rideId}`}
                  data-testid="postcard-link"
                  className="inline-flex h-[52px] shrink-0 items-center rounded-full px-3 text-[14px] font-semibold text-muted"
                >
                  Postcard
                </Link>
              ) : null}
            </div>
          ) : null}
          {!embed && ride.status !== "done" && !ride.plan?.tripStarted ? (
            confirmCancel ? (
              <div className="mt-2 flex gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  className="min-w-0 flex-1"
                  disabled={sending}
                  data-testid="cancel-ride"
                  onClick={() => void cancelRide()}
                >
                  Cancel ride
                </Button>
                <button
                  type="button"
                  className="inline-flex h-12 shrink-0 items-center px-3 text-[14px] font-semibold text-muted"
                  onClick={() => setConfirmCancel(false)}
                >
                  Keep it
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="mt-2 h-11 w-full text-[14px] font-semibold text-muted"
                data-testid="cancel-ride-ask"
                onClick={() => setConfirmCancel(true)}
              >
                Cancel ride
              </button>
            )
          ) : null}
          {ride.status !== "done" ? (
            <form
              className="mt-3 shrink-0"
              onSubmit={(event) => {
                event.preventDefault();
                void sendChat(chat);
              }}
            >
              <SayField value={chat} onChange={setChat} onSubmit={(text) => void sendChat(text)} />
            </form>
          ) : null}
          {chatError ? <p className="mt-2 text-[13px] text-muted">{chatError}</p> : null}
        </div>
      </section>
    </div>
  );
}
