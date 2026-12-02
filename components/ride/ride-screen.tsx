"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { BackButton } from "@/components/back-button";
import { SayField } from "@/components/voice/say-field";
import { SpeakerToggle } from "@/components/voice/speaker-toggle";
import { useSpeaker } from "@/components/voice/use-speaker";
import { RideMap } from "@/components/ride-map";
import { Button, ButtonLink } from "@/components/ui/button";
import { campusPlaceByName } from "@/lib/campus-places";
import { getRoute } from "@/lib/catalog";
import { openDrivePreview, playableRouteId } from "@/lib/drive-preview";
import { nowPlaying, offerSong, prefetchWow, songWaiting, startSong, stopSong, subscribeNowPlaying, wowHit } from "@/lib/now-playing";
import { stageAllowsCancel, stageAllowsTalk, stageCopy } from "@/lib/ride-stage";
import { songRequest, stopRequest, type SongHit } from "@/lib/song";
import { wantsCelebration } from "@/lib/celebration";
import type { Ride } from "@/lib/types";

/** True once the car should glide — after the driver taps Start ride. */
export function rideIsMoving(ride: Ride) {
  if (ride.status !== "en_route") return false;
  return Boolean(ride.plan?.tripStarted);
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

export function RideScreen({
  rideId,
  embed = false,
  onBack,
}: {
  rideId: string;
  embed?: boolean;
  onBack?: () => void;
}) {
  const [ride, setRide] = useState<Ride | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [chat, setChat] = useState("");
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [composing, setComposing] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const track = useSyncExternalStore(subscribeNowPlaying, nowPlaying, () => null);
  const waiting = useSyncExternalStore(subscribeNowPlaying, songWaiting, () => null);
  const { on: speakerOn, toggle: toggleSpeaker, speak } = useSpeaker();
  const spoken = useRef("");
  const speakerWasOn = useRef(false);
  const latestGrok = ride?.messages.filter((message) => message.from === "grok").at(-1)?.text ?? "";
  const grokLine = trimGrok(latestGrok || ride?.scenic?.changeLine || "");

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
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    prefetchWow();
  }, []);

  const routeId = ride?.scenic?.routeId || ride?.plan?.routeId || null;
  const route = routeId ? getRoute(routeId) : null;
  const stops = useMemo(() => (ride?.scenic?.stops ?? []).slice(0, 3), [ride?.scenic?.stops]);
  const polyline = ride?.scenic?.polyline ?? route?.coordinates ?? null;
  const moving = ride ? rideIsMoving(ride) : false;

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
      stopSong();
    } catch {
      setChatError("This ride can't be cancelled.");
    } finally {
      setSending(false);
    }
  }

  async function sendChat(text: string) {
    const body = text.trim();
    if (!body || sending) return;
    const wantsSong = songRequest(body);
    const wantsOff = stopRequest(body);
    if (wantsOff) stopSong();
    if (wantsSong && /wow|post malone/i.test(wantsSong.query)) offerSong(wowHit());
    setSending(true);
    try {
      const response = await fetch(`/api/rides/${rideId}/messages`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: body }),
      });
      const json = (await response.json()) as { ride?: Ride; nowPlaying?: SongHit | null; error?: string };
      if (!response.ok || !json.ride) {
        setChatError(json.error ?? "Grok didn't get that. Try again.");
        return;
      }
      setRide(json.ride);
      setChat("");
      setChatError(null);
      if (json.nowPlaying && !/wow|post malone/i.test(`${json.nowPlaying.title} ${json.nowPlaying.artist}`)) {
        offerSong(json.nowPlaying);
      }
    } catch {
      setChatError("Grok didn't get that. Try again.");
    } finally {
      setSending(false);
    }
  }

  function leave() {
    if (onBack) onBack();
  }

  if (error) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-black px-5 text-ink">
        {onBack ? <BackButton onClick={leave} /> : embed ? null : <BackButton href="/" />}
        <p>{error}</p>
        <ButtonLink href="/ride?new=1">Plan a ride</ButtonLink>
      </div>
    );
  }

  if (!ride) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-black px-5 text-[15px] text-muted" aria-busy="true">
        {onBack ? <BackButton onClick={leave} /> : embed ? null : <BackButton href="/" />}
        Loading your ride
      </div>
    );
  }

  const stage = stageCopy(ride, now);
  const talk = stageAllowsTalk(stage.stage);
  const canCancel = stageAllowsCancel(stage.stage);
  const celebrate = wantsCelebration(ride.mood);
  const composerOpen = talk && (composing || canCancel);
  const fromPlace = campusPlaceByName(ride.scenic?.pickupName ?? ride.pickup);
  const toPlace = campusPlaceByName(ride.scenic?.destinationName ?? ride.destination);
  const film = playableRouteId(ride.scenic?.routeId || ride.plan?.routeId);

  return (
    <div className="night-stage rider-voice flex h-dvh flex-col bg-black text-ink">
      {onBack ? <BackButton onClick={leave} /> : embed ? null : <BackButton href="/" />}
      <SpeakerToggle on={speakerOn} onToggle={toggleSpeaker} />
      <div className="relative min-h-0 flex-1 basis-0">
        <div className="absolute inset-0">
          <RideMap
            routeId={routeId}
            polyline={polyline}
            stops={stops}
            className="h-full w-full rounded-none"
            testId="ride-map"
            fitPadBottom={composerOpen ? 320 : 220}
            moving={moving}
            ends={fromPlace && toPlace ? [fromPlace, toPlace] : null}
          />
        </div>
      </div>

      <section
        data-testid="ride-stage"
        data-stage={stage.stage}
        className="z-20 shrink-0 overflow-hidden rounded-t-[28px] bg-[#0b0b0c] px-5 pt-5 pb-[max(16px,env(safe-area-inset-bottom))]"
      >
        <p className="text-[13px] font-semibold tracking-[0.04em] text-muted uppercase">{stage.kicker}</p>
        <h1 data-testid="ride-status" aria-live="polite" className="mt-2 text-[32px] leading-[36px] font-semibold tracking-[-0.03em]">
          {stage.title}
        </h1>
        <p className="mt-2 text-[17px] leading-snug text-[#d1d1d6]">{stage.line}</p>
        {grokLine ? (
          <p className="mt-3 text-[15px] leading-snug text-[#d1d1d6]" data-testid="grok-line">
            {grokLine}
          </p>
        ) : null}
        {track ? (
          <div className="mt-4 flex items-center justify-between gap-3" data-testid="now-playing" data-playing="1">
            <p className="min-w-0 truncate text-[15px] font-medium">
              {track.title} · {track.artist}
            </p>
            <button type="button" className="shrink-0 text-[15px] font-semibold text-muted" onClick={() => stopSong()}>
              Stop
            </button>
          </div>
        ) : celebrate || waiting ? (
          <button
            type="button"
            data-testid="play-song"
            className="mt-4 flex h-12 w-full items-center justify-center rounded-full bg-white text-[17px] font-semibold text-black active:scale-[0.98]"
            onClick={() => startSong(waiting ?? wowHit())}
          >
            Play {(waiting ?? wowHit()).title}
          </button>
        ) : null}
        {film ? (
          <Button type="button" size="lg" className="mt-4 w-full" data-testid="play-drive" onClick={() => openDrivePreview(film)}>
            Play the drive
          </Button>
        ) : null}
        {talk && !composerOpen ? (
          <button
            type="button"
            data-testid="message-grok"
            className="mt-4 flex h-12 w-full items-center justify-center rounded-full bg-white text-[17px] font-semibold text-black active:scale-[0.98]"
            onClick={() => setComposing(true)}
          >
            Message Grok
          </button>
        ) : null}
        {stage.stage === "arrived" ? (
          <ButtonLink href={`/postcard/${ride.rideId}`} size="lg" className="mt-4 w-full" data-testid="see-postcard">
            See postcard
          </ButtonLink>
        ) : null}
        {stage.stage === "cancelled" ? (
          <ButtonLink href="/ride?new=1" size="lg" className="mt-4 w-full">
            Plan another ride
          </ButtonLink>
        ) : null}
        {canCancel && !embed ? (
          confirmCancel ? (
            <div className="mt-3 flex gap-2">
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
                className="inline-flex h-12 shrink-0 items-center px-3 text-[15px] font-semibold text-muted"
                onClick={() => setConfirmCancel(false)}
              >
                Keep it
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="mt-3 h-11 w-full text-[15px] font-semibold text-muted"
              data-testid="cancel-ride-ask"
              onClick={() => setConfirmCancel(true)}
            >
              Cancel ride
            </button>
          )
        ) : null}
        {composerOpen ? (
          <form
            className="mt-3"
            onSubmit={(event) => {
              event.preventDefault();
              void sendChat(chat);
            }}
          >
            <SayField value={chat} onChange={setChat} onSubmit={(text) => void sendChat(text)} />
          </form>
        ) : null}
        {chatError ? <p className="mt-2 text-[13px] text-muted">{chatError}</p> : null}
      </section>
    </div>
  );
}
