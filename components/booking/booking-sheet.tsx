"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { useRouter } from "next/navigation";
import { BackButton } from "@/components/back-button";
import { GrokWait } from "@/components/grok-wait";
import { SayField } from "@/components/voice/say-field";
import { SpeakerToggle } from "@/components/voice/speaker-toggle";
import { useSpeaker } from "@/components/voice/use-speaker";
import { RideMap } from "@/components/ride-map";
import { useRoadLine } from "@/components/use-road-line";
import { Button } from "@/components/ui/button";
import { CAMPUS_PLACES, filterCampusPlaces, nearestCampusPlace, type CampusPlace } from "@/lib/campus-places";
import { getRoute } from "@/lib/catalog";
import { openDrivePreview, playableRouteId, warmDrivePreview } from "@/lib/drive-preview";
import { fareParts } from "@/lib/interpret";
import { pickupEtaLabel } from "@/lib/pickup-eta";
import type { RouteOption } from "@/lib/route-option-types";
import { parseFeeling, parseSpareMinutes, type Feeling, type SpareLevel } from "@/lib/spare";
import { SLOW_PICK } from "@/lib/fallback-copy";
import { drawableRoadLine } from "@/lib/road-line";
import { agreedMinutes } from "@/lib/trip-minutes";
import type { Ride } from "@/lib/types";
import { cn } from "@/lib/utils";

type Step = 1 | 2 | 3 | 4;

const DRAFT_KEY = "lw-booking-draft-v2";
const DEFAULT_FROM = CAMPUS_PLACES.find((place) => place.id === "union")!;

const SPARE_CHIPS: { id: SpareLevel; label: string }[] = [
  { id: 0, label: "None" },
  { id: 10, label: "10 minutes" },
  { id: 15, label: "15 minutes" },
  { id: 20, label: "20 minutes" },
  { id: 30, label: "30 minutes" },
];

const FEELINGS: { id: Feeling; label: string }[] = [
  { id: "sad", label: "A little low" },
  { id: "tired", label: "Tired" },
  { id: "anxious", label: "Overwhelmed" },
  { id: "celebrating", label: "Celebrating" },
];

type Draft = {
  step: Step;
  fromId: string | null;
  pickingFrom: boolean;
  toId: string | null;
  toQuery: string;
  spare: SpareLevel | null;
  feeling: Feeling | null;
  said: string;
};

const EMPTY_DRAFT: Draft = {
  step: 1,
  fromId: null,
  pickingFrom: false,
  toId: null,
  toQuery: "",
  spare: null,
  feeling: null,
  said: "",
};

function readDraft(): Draft {
  if (typeof window === "undefined") return EMPTY_DRAFT;
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    if (!raw) return EMPTY_DRAFT;
    const parsed = JSON.parse(raw) as Partial<Draft>;
    const step = parsed.step;
    const spare = parsed.spare;
    return {
      ...EMPTY_DRAFT,
      ...parsed,
      step: step === 2 || step === 3 || step === 4 ? step : 1,
      fromId: CAMPUS_PLACES.some((place) => place.id === parsed.fromId) ? (parsed.fromId as string) : null,
      pickingFrom: parsed.pickingFrom === true,
      toId: typeof parsed.toId === "string" ? parsed.toId : null,
      spare: spare === 0 || spare === 10 || spare === 15 || spare === 20 || spare === 30 ? spare : null,
      feeling: FEELINGS.some((item) => item.id === parsed.feeling) ? (parsed.feeling as Feeling) : null,
      said: typeof parsed.said === "string" ? parsed.said : "",
    };
  } catch {
    return EMPTY_DRAFT;
  }
}

function roadName(option: RouteOption) {
  return getRoute(option.routeId)?.name || option.title;
}

function optionFromRide(ride: Ride): RouteOption {
  const scenic = ride.scenic!;
  const stop = scenic.stops[0];
  return {
    id: scenic.routeId || scenic.title,
    kind: scenic.routeId === "direct" ? "fastest" : "scenic",
    title: scenic.title,
    subtitle: scenic.title,
    durationMinutes: scenic.scenicMinutes ?? 0,
    distanceMeters: null,
    extraMinutes: scenic.deltaMinutes ?? 0,
    polyline: scenic.polyline ?? [],
    routeId: scenic.routeId,
    reason: scenic.changeLine ?? "",
    photoLat: stop?.lat ?? 0,
    photoLng: stop?.lng ?? 0,
    photoHeading: 40,
    tags: scenic.tags,
  };
}

const choiceClass =
  "flex h-11 w-full items-center rounded-[12px] border border-line bg-raised px-4 text-left text-[17px] font-medium text-ink active:scale-[0.96] motion-reduce:active:scale-100";

export function BookingSheet({
  embed = false,
  tour = false,
  onBooked,
}: {
  embed?: boolean;
  tour?: boolean;
  onBooked?: (rideId: string) => void;
}) {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [say, setSay] = useState("");
  const [options, setOptions] = useState<RouteOption[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [heldRideId, setHeldRideId] = useState<string | null>(null);
  const [roadMark, setRoadMark] = useState<"grok" | "fallback" | null>(null);
  const [pickupMinutes, setPickupMinutes] = useState<number | null>(null);
  const [pickupReady, setPickupReady] = useState(false);
  const [directMinutes, setDirectMinutes] = useState<number | null>(null);
  const [directPair, setDirectPair] = useState("");
  const [directLate, setDirectLate] = useState(false);
  const [directTry, setDirectTry] = useState(0);
  const directCache = useRef(new Map<string, number>());
  const { on: speakerOn, toggle: toggleSpeaker, speak } = useSpeaker();
  const spoken = useRef("");
  const speakerWasOn = useRef(false);
  const [tourStep, setTourStep] = useState(0);
  const [locating, setLocating] = useState(false);
  const [picker, setPicker] = useState<"from" | "to" | null>(null);
  const [placeQuery, setPlaceQuery] = useState("");
  const [waitStarted, setWaitStarted] = useState<number | null>(null);
  const [answeredSeconds, setAnsweredSeconds] = useState<number | null>(null);
  const roadCache = useRef(
    new Map<string, { options: RouteOption[]; selectedId: string; roadMark: "grok" | "fallback" | null; heldRideId: string; seconds: number }>(),
  );
  const askGen = useRef(0);
  const askKey = useRef("");
  const askStarted = useRef(0);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const params = new URLSearchParams(window.location.search);
      if (params.get("embed") === "1") {
        sessionStorage.removeItem(DRAFT_KEY);
        setDraft(EMPTY_DRAFT);
        setReady(true);
        return;
      }
      const saved = readDraft();
      setDraft(saved.step === 4 ? { ...saved, step: 3 } : saved);
      setReady(true);
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (!ready) return;
    if (new URLSearchParams(window.location.search).get("embed") === "1") return;
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  }, [draft, ready]);

  useEffect(() => {
    if (!tour || !ready || tourStep > 2) return;
    const place = CAMPUS_PLACES.find((item) => item.id === "pierpont");
    const timer = window.setTimeout(() => {
      if (tourStep === 0 && place) {
        setDraft((current) => ({
          ...current,
          toId: place.id,
          toQuery: place.name,
          step: 2,
          pickingFrom: false,
          spare: null,
          feeling: null,
        }));
        setTourStep(1);
        return;
      }
      if (tourStep === 1) {
        setDraft((current) => ({ ...current, spare: 20, step: 3 }));
        setTourStep(2);
        return;
      }
      setTourStep(3);
      void openReveal({ spare: 20, feeling: "tired", said: "I am tired" });
    }, 900);
    return () => window.clearTimeout(timer);
    // The tour advances one step per tick. openReveal reads the latest destination on the last tick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tour, ready, tourStep]);

  useEffect(() => {
    if (embed) return;
    const viewport = window.visualViewport;
    if (!viewport) return;
    const root = document.documentElement;
    let frame = 0;
    const sync = () => {
      const height = Math.round(viewport.height);
      const offset = Math.round(viewport.offsetTop);
      root.style.setProperty("--vvh", `${height}px`);
      root.style.setProperty("--vv-top", `${offset}px`);
      if (offset > 0 || window.innerHeight - height > 80) window.scrollTo(0, 0);
    };
    const onChange = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(sync);
    };
    sync();
    viewport.addEventListener("resize", onChange);
    viewport.addEventListener("scroll", onChange);
    return () => {
      window.cancelAnimationFrame(frame);
      viewport.removeEventListener("resize", onChange);
      viewport.removeEventListener("scroll", onChange);
      root.style.removeProperty("--vvh");
      root.style.removeProperty("--vv-top");
    };
  }, [embed]);

  const from = useMemo(
    () => CAMPUS_PLACES.find((place) => place.id === (draft.fromId || DEFAULT_FROM.id)) ?? DEFAULT_FROM,
    [draft.fromId],
  );
  const to = useMemo(
    () => (draft.toId ? CAMPUS_PLACES.find((place) => place.id === draft.toId) ?? null : null),
    [draft.toId],
  );
  const directKey = to?.id ? `${from.id}|${to.id}` : "";
  if (directKey !== directPair) {
    setDirectPair(directKey);
    setDirectLate(false);
    setDirectMinutes(directKey ? (directCache.current.get(directKey) ?? null) : null);
  }

  useEffect(() => {
    let stop = false;
    const frame = window.requestAnimationFrame(() => {
      if (!stop) setPickupReady(false);
    });
    void fetch(`/api/pickup-eta?pickupId=${from.id}`, { cache: "no-store" })
      .then((response) => response.json())
      .then((body: { minutes?: number | null }) => {
        if (stop) return;
        setPickupMinutes(typeof body.minutes === "number" ? body.minutes : null);
        setPickupReady(true);
      })
      .catch(() => {
        if (stop) return;
        setPickupMinutes(null);
        setPickupReady(true);
      });
    return () => {
      stop = true;
      window.cancelAnimationFrame(frame);
    };
  }, [from.id]);

  useEffect(() => {
    if (!to?.id) return;
    const key = `${from.id}|${to.id}`;
    if (directCache.current.has(key)) return;
    let stop = false;
    const timer = window.setTimeout(() => {
      if (!stop) setDirectLate(true);
    }, 5000);
    void fetch(`/api/direct-minutes?pickupId=${from.id}&destinationId=${to.id}`, { cache: "no-store" })
      .then((response) => response.json())
      .then((body: { minutes?: number }) => {
        if (stop) return;
        if (typeof body.minutes !== "number") {
          setDirectLate(true);
          return;
        }
        directCache.current.set(key, body.minutes);
        setDirectMinutes(body.minutes);
        setDirectLate(false);
      })
      .catch(() => {
        if (!stop) setDirectLate(true);
      });
    return () => {
      stop = true;
      window.clearTimeout(timer);
    };
  }, [from.id, to?.id, directTry]);

  const recommended = options.find((option) => option.id === selectedId) ?? options[0] ?? null;

  useEffect(() => {
    const line = drawableRoadLine(recommended?.polyline ?? null);
    if (recommended?.routeId && line) warmDrivePreview(recommended.routeId, line);
  }, [recommended?.routeId, recommended?.polyline]);

  useEffect(() => {
    if (!heldRideId || !picking) return;
    let stop = false;
    const pull = async () => {
      try {
        const response = await fetch(`/api/rides/${heldRideId}`, { cache: "no-store" });
        const body = (await response.json()) as { ride?: Ride | null };
        const ride = body.ride;
        if (stop || !ride?.scenic?.routeId || !ride.scenic.polyline) return;
        const option = optionFromRide(ride);
        const mark = ride.decision?.road?.source ?? "grok";
        const seconds = Math.max(1, Math.round((Date.now() - askStarted.current) / 1000));
        setOptions([option]);
        setSelectedId(option.id);
        setRoadMark(mark);
        setAnsweredSeconds(seconds);
        setPicking(false);
        if (askKey.current) {
          roadCache.current.set(askKey.current, {
            options: [option],
            selectedId: option.id,
            roadMark: mark,
            heldRideId,
            seconds,
          });
        }
      } catch {
        if (!stop) setError("Could not load the road.");
      }
    };
    void pull();
    const timer = window.setInterval(() => void pull(), 700);
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
  }, [heldRideId, picking]);

  function patch(next: Partial<Draft>) {
    setDraft((current) => ({ ...current, ...next }));
  }

  function answerKey(next: { spare: SpareLevel; feeling: Feeling | null; said: string | null }) {
    return [from.id, to?.id ?? "", next.spare, next.feeling ?? "", (next.said ?? "").trim()].join("|");
  }

  function onBack() {
    if (picker) {
      setPicker(null);
      patch({ pickingFrom: false });
      return;
    }
    if (draft.step === 1) {
      if (embed) return;
      if (window.history.length > 1) router.back();
      else router.push("/");
      return;
    }
    if (draft.step === 4 && picking) {
      askGen.current += 1;
      setPicking(false);
      setHeldRideId(null);
      setWaitStarted(null);
      patch({ step: 3 });
      return;
    }
    if (draft.step === 4) setPicking(false);
    patch({ step: (draft.step - 1) as Step });
  }

  function locatePickup() {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setError("This phone can't share its location.");
      return;
    }
    setLocating(true);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false);
        const nearest = nearestCampusPlace(position.coords.latitude, position.coords.longitude);
        if (!nearest) {
          setError("No stop near you. Pick one from the list.");
          return;
        }
        setPicker(null);
        patch({
          fromId: nearest.id,
          pickingFrom: false,
          toId: draft.toId === nearest.id ? null : draft.toId,
          toQuery: draft.toId === nearest.id ? "" : draft.toQuery,
        });
      },
      () => {
        setLocating(false);
        setError("Location is off. Turn it on, or pick a stop.");
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 15000 },
    );
  }

  function choosePlace(place: CampusPlace) {
    setError(null);
    setPicker(null);
    if (picker === "from" || draft.pickingFrom) {
      patch({
        fromId: place.id,
        pickingFrom: false,
        toId: draft.toId === place.id ? null : draft.toId,
        toQuery: draft.toId === place.id ? "" : draft.toQuery,
      });
      return;
    }
    const same = draft.toId === place.id;
    patch({
      toId: place.id,
      toQuery: place.name,
      step: 2,
      pickingFrom: false,
      spare: same ? draft.spare : null,
      feeling: same ? draft.feeling : null,
    });
  }

  async function openReveal(next: { spare: SpareLevel; feeling: Feeling | null; said: string | null }) {
    const key = answerKey(next);
    const cached = roadCache.current.get(key);
    setPicker(null);
    setError(null);
    patch({ spare: next.spare, feeling: next.feeling, said: next.said ?? "", step: 4, pickingFrom: false });
    if (cached) {
      setOptions(cached.options);
      setSelectedId(cached.selectedId);
      setRoadMark(cached.roadMark);
      setHeldRideId(cached.heldRideId);
      setAnsweredSeconds(cached.seconds);
      setPicking(false);
      return;
    }
    askGen.current += 1;
    const gen = askGen.current;
    askKey.current = key;
    askStarted.current = Date.now();
    setWaitStarted(askStarted.current);
    setAnsweredSeconds(null);
    setOptions([]);
    setSelectedId(null);
    setRoadMark(null);
    setHeldRideId(null);
    setPicking(true);
    if (!to) {
      setPicking(false);
      setError("Choose a destination first.");
      return;
    }
    try {
      const response = await fetch("/api/rides/intake", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          pickupId: from.id,
          destinationId: to.id,
          mood: next.feeling,
          spareMinutes: next.spare,
          said: next.said,
        }),
      });
      const body = (await response.json()) as { ride?: { rideId: string }; error?: string };
      if (gen !== askGen.current) return;
      if (!response.ok || !body.ride) {
        setError(body.error ?? "Could not ask Grok.");
        setPicking(false);
        return;
      }
      setHeldRideId(body.ride.rideId);
    } catch {
      if (gen !== askGen.current) return;
      setError("Could not ask Grok.");
      setPicking(false);
    }
  }

  async function sendToRide(rideId: string, text: string) {
    setError(null);
    try {
      const response = await fetch(`/api/rides/${rideId}/messages`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const body = (await response.json()) as { error?: string };
      if (!response.ok) setError(body.error ?? "Grok didn't get that.");
    } catch {
      setError("Grok didn't get that.");
    }
  }

  async function onSay(text: string) {
    const trimmed = text.trim();
    if (!trimmed) return;
    setSay("");
    if (!to) {
      const matches = filterCampusPlaces(trimmed, 4).filter((place) => place.id !== from.id);
      if (matches.length === 1) choosePlace(matches[0]);
      else setError("Choose a destination first.");
      return;
    }
    const spare = parseSpareMinutes(trimmed);
    const feeling = parseFeeling(trimmed);
    if (spare != null && feeling) {
      await openReveal({ spare, feeling, said: trimmed });
      return;
    }
    if (draft.step < 3 && spare != null) {
      patch({ spare, said: trimmed, feeling: null, step: 3 });
      return;
    }
    if (draft.spare != null && (draft.step === 3 || spare == null)) {
      await openReveal({
        spare: spare ?? draft.spare,
        feeling: feeling ?? (draft.step === 3 ? null : draft.feeling),
        said: trimmed,
      });
      return;
    }
    if (heldRideId) {
      await sendToRide(heldRideId, trimmed);
      return;
    }
    setError("Pick how much time you can spare.");
  }

  async function takeStraight() {
    if (!heldRideId || picking) return;
    setError(null);
    try {
      const response = await fetch(`/api/rides/${heldRideId}/straight`, { method: "POST" });
      const body = (await response.json()) as { ride?: Ride; error?: string };
      if (!response.ok || !body.ride?.scenic) {
        setError(body.error ?? "Could not take the direct ride.");
        return;
      }
      const option = optionFromRide(body.ride);
      setOptions([option]);
      setSelectedId(option.id);
    } catch {
      setError("Could not take the direct ride.");
    }
  }

  async function confirm() {
    if (!heldRideId) return;
    setConfirming(true);
    setError(null);
    try {
      const response = await fetch(`/api/rides/${heldRideId}/confirm`, { method: "POST" });
      const body = (await response.json()) as { ride?: { rideId: string }; error?: string };
      if (!response.ok || !body.ride) {
        setError(body.error ?? "Could not book ride.");
        setConfirming(false);
        return;
      }
      sessionStorage.removeItem(DRAFT_KEY);
      if (onBooked) {
        onBooked(body.ride.rideId);
        setConfirming(false);
        return;
      }
      router.push(`/ride?id=${body.ride.rideId}${embed ? "&embed=1" : ""}`);
    } catch {
      setError("Could not book ride.");
      setConfirming(false);
    }
  }

  const grokLine =
    draft.step === 2 && directMinutes != null
      ? `Straight there is ${directMinutes} minutes. How much time can you spare for a nicer drive?`
      : draft.step === 3
        ? "How are you feeling?"
        : draft.step === 4 && !picking && recommended?.reason
          ? recommended.reason
          : "";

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

  const showRoute = draft.step === 4 && !picking && Boolean(recommended);
  const agreed = recommended
    ? agreedMinutes(
        Math.max(1, recommended.durationMinutes - recommended.extraMinutes),
        recommended.routeId === "direct" ? 0 : recommended.extraMinutes,
      )
    : null;
  const straightMinutes = agreed?.direct ?? directMinutes;
  const pad = picker ? 700 : 400;
  const showDirect = Boolean(to) && draft.step >= 2;
  const directLine = useRoadLine(null, showDirect ? from : null, showDirect ? to : null);
  const suggestions = CAMPUS_PLACES.filter((place) => place.id !== from.id).slice(0, 4);
  const query = placeQuery.trim().toLowerCase();
  const pickerPlaces = CAMPUS_PLACES.filter((place) => {
    if (picker === "to" && place.id === from.id) return false;
    if (picker === "from" && to && place.id === to.id) return false;
    if (!query) return true;
    return place.name.toLowerCase().includes(query) || place.id.includes(query);
  });

  useEffect(() => {
    if (!picker) return;
    const frame = window.requestAnimationFrame(() => searchRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [picker]);

  function onHandlePointerDown(event: ReactPointerEvent<HTMLButtonElement>) {
    if (draft.step !== 1) return;
    const startY = event.clientY;
    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);
    let moved = 0;
    const move = (ev: PointerEvent) => {
      moved = startY - ev.clientY;
      if (moved > 28) {
        setPlaceQuery("");
        setPicker((current) => current ?? "to");
      }
      if (moved < -28) {
        setPlaceQuery("");
        setPicker(null);
      }
    };
    const up = () => {
      if (Math.abs(moved) < 8) {
        setPlaceQuery("");
        setPicker((current) => (current ? null : "to"));
      }
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", up);
    };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", up);
  }
  const mapStops = [from, to].filter((place): place is CampusPlace => Boolean(place)).map(
    (place) => ({
      id: place.id,
      name: place.name,
      short: place.id === from.id ? "From" : "To",
      lat: place.lat,
      lng: place.lng,
      tags: [] as string[],
      blurb: "",
      photo: { kind: "gradient" as const, from: "#161618", to: "#1f1f22" },
    }),
  );

  return (
    <div
      className={cn(
        "night-stage rider-voice overflow-hidden bg-[#161618] text-ink",
        embed ? "relative h-full" : "fixed inset-x-0",
      )}
      style={embed ? undefined : { top: "var(--vv-top, 0px)", height: "var(--vvh, 100dvh)" }}
    >
      <SpeakerToggle on={speakerOn} onToggle={toggleSpeaker} />
      {picker ? (
        <button
          type="button"
          data-testid="map-collapse"
          aria-label="Close the list"
          className="absolute inset-x-0 top-0 z-30 h-[88px]"
          onClick={() => {
            setPlaceQuery("");
            setPicker(null);
          }}
        />
      ) : null}
      <div className="absolute inset-0">
        <div className="skeleton absolute inset-0" aria-hidden />
        <RideMap
          routeId={showRoute && recommended?.routeId !== "direct" ? recommended?.routeId : null}
          polyline={showRoute ? recommended?.polyline ?? null : showDirect ? directLine : null}
          className="relative z-[1] h-full w-full rounded-none bg-transparent"
          testId="ride-map"
          fitPadBottom={pad}
          moving={false}
          pinEnds
          stops={showDirect ? mapStops : mapStops.filter((stop) => stop.id === from.id)}
          ends={showDirect ? [from, to!] : null}
          alts={showRoute && directLine ? [{ id: "direct", line: directLine }] : []}
        />
      </div>

      <section
        className="sheet sheet-solid sheet-rest absolute inset-x-0 bottom-0 z-20 flex flex-col overflow-hidden px-4 pb-[max(12px,env(safe-area-inset-bottom))]"
        data-expanded={picker && draft.step === 1 ? "1" : "0"}
        data-testid="booking-sheet"
        data-step={draft.step}
      >
        <button
          type="button"
          data-testid="sheet-handle"
          aria-expanded={Boolean(picker)}
          aria-label={picker ? "Collapse the list" : "Expand the list"}
          className="flex h-7 w-full shrink-0 items-center justify-center"
          onPointerDown={onHandlePointerDown}
        >
          <span className="sheet-handle !m-0" />
        </button>
        {!(embed && draft.step === 1) ? (
          <div className="mb-2 flex h-12 shrink-0 items-center">
            <BackButton anchor="sheet" onClick={onBack} />
          </div>
        ) : null}
        {!ready ? (
          <div className="space-y-2" aria-busy="true" aria-label="Loading booking">
            <div className="skeleton h-7 w-40 rounded-[8px]" />
            <div className="skeleton h-11 w-full rounded-[12px]" />
            <div className="skeleton h-11 w-full rounded-[12px]" />
          </div>
        ) : (
          <div key={draft.step} className="step-fade min-h-0 flex-1 overflow-y-auto overscroll-contain">
            {draft.step === 1 ? (
              <div className="space-y-1.5">
                {picker === "from" ? (
                  <label className="flex h-11 items-center rounded-[12px] border border-line bg-raised px-4">
                    <span className="w-12 shrink-0 text-[15px] font-medium text-muted">From</span>
                    <input
                      ref={searchRef}
                      data-testid="from-search"
                      value={placeQuery}
                      onChange={(event) => setPlaceQuery(event.target.value)}
                      className="h-full min-w-0 flex-1 bg-transparent text-[17px] text-ink outline-none placeholder:text-[#6e6e73]"
                      placeholder="Search a pickup"
                      aria-label="Where from?"
                    />
                  </label>
                ) : (
                  <button
                    type="button"
                    data-testid="from-input"
                    data-tap="1"
                    className={choiceClass}
                    aria-expanded={false}
                    onClick={() => {
                      setPlaceQuery("");
                      setPicker("from");
                    }}
                  >
                    <span className="w-12 shrink-0 text-[15px] font-medium text-muted">From</span>
                    <span className="min-w-0 truncate">{from.name}</span>
                  </button>
                )}
                {picker === "to" ? (
                  <label className="flex h-11 items-center rounded-[12px] border border-line bg-raised px-4">
                    <span className="w-12 shrink-0 text-[15px] font-medium text-muted">To</span>
                    <input
                      ref={searchRef}
                      data-testid="to-input"
                      value={placeQuery}
                      onChange={(event) => setPlaceQuery(event.target.value)}
                      className="h-full min-w-0 flex-1 bg-transparent text-[17px] text-ink outline-none placeholder:text-[#6e6e73]"
                      placeholder="Search a place"
                      aria-label="Where to?"
                    />
                  </label>
                ) : (
                  <button
                    type="button"
                    data-testid="to-input"
                    data-tap="1"
                    className={choiceClass}
                    aria-expanded={false}
                    onClick={() => {
                      setPlaceQuery("");
                      setPicker("to");
                    }}
                  >
                    <span className="w-12 shrink-0 text-[15px] font-medium text-muted">To</span>
                    <span className={cn("min-w-0 truncate", !to && "text-[#6e6e73]")}>{to?.name || "Search a place"}</span>
                  </button>
                )}
                {picker === "from" ? (
                  <ul className="space-y-1.5" aria-label="Pickup">
                    <li>
                      <button
                        type="button"
                        data-testid="use-location"
                        data-tap="1"
                        className={choiceClass}
                        disabled={locating}
                        onClick={() => locatePickup()}
                      >
                        <span className="min-w-0 truncate">{locating ? "Finding you…" : "Current location"}</span>
                      </button>
                    </li>
                    {pickerPlaces.map((place) => (
                      <li key={place.id}>
                        <button
                          type="button"
                          data-testid="from-option"
                          data-tap="1"
                          data-place-id={place.id}
                          aria-pressed={place.id === from.id}
                          className={cn(choiceClass, place.id === from.id && "border-white")}
                          onClick={() => choosePlace(place)}
                        >
                          <span className="min-w-0 truncate">{place.name}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <ul className="space-y-1.5" aria-label="Destination">
                    {(picker === "to" ? pickerPlaces : suggestions).map((place) => (
                      <li key={place.id}>
                        <button
                          type="button"
                          data-testid="place-option"
                          data-tap="1"
                          data-place-id={place.id}
                          className={choiceClass}
                          onClick={() => choosePlace(place)}
                        >
                          <span className="min-w-0 truncate">{place.name}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {picker && query && pickerPlaces.length === 0 ? (
                  <p className="text-[15px] text-muted">No matching stop.</p>
                ) : null}
              </div>
            ) : null}

            {draft.step === 2 ? (
              <div className="space-y-1.5">
                <p className="text-[13px] font-medium text-muted">Grok</p>
                <h1 className="text-[20px] leading-6 font-medium" data-testid="spare-question">
                  {directMinutes == null
                    ? "Checking the direct drive."
                    : `Straight there is ${directMinutes} minutes. How much time can you spare for a nicer drive?`}
                </h1>
                {directMinutes == null && directLate ? (
                  <button
                    type="button"
                    data-testid="direct-retry"
                    data-tap="1"
                    className="flex h-11 w-full items-center justify-center text-[17px] font-medium"
                    onClick={() => {
                      if (directKey) directCache.current.delete(directKey);
                      setDirectMinutes(null);
                      setDirectLate(false);
                      setDirectTry((count) => count + 1);
                    }}
                  >
                    Try again
                  </button>
                ) : null}
                {SPARE_CHIPS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    data-testid="spare-chip"
                    data-tap="1"
                    data-spare={item.id}
                    aria-pressed={draft.spare === item.id}
                    className={cn(choiceClass, draft.spare === item.id && "border-white")}
                    disabled={directMinutes == null}
                    onClick={() => {
                      setError(null);
                      patch({ spare: item.id, step: 3 });
                    }}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            ) : null}

            {draft.step === 3 ? (
              <div className="space-y-1.5">
                <p className="text-[13px] font-medium text-muted">Grok</p>
                <h1 className="text-[22px] leading-7 font-medium">How are you feeling?</h1>
                {FEELINGS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    data-testid="feeling-chip"
                    data-tap="1"
                    data-feeling={item.id}
                    aria-pressed={draft.feeling === item.id}
                    className={cn(choiceClass, draft.feeling === item.id && "border-white")}
                    onClick={() => {
                      if (draft.spare == null) return;
                      void openReveal({ spare: draft.spare, feeling: item.id, said: draft.said || null });
                    }}
                  >
                    {item.label}
                  </button>
                ))}
                <button
                  type="button"
                  data-testid="skip-mood"
                  data-tap="1"
                  className="flex h-11 w-full items-center justify-center text-[17px] font-medium text-muted"
                  onClick={() => {
                    if (draft.spare == null) return;
                    void openReveal({ spare: draft.spare, feeling: null, said: draft.said || null });
                  }}
                >
                  Skip
                </button>
              </div>
            ) : null}

            {draft.step === 4 && (picking || !recommended) ? (
              <div className="space-y-3" aria-busy={picking} data-testid="picking-road">
                <h1 className="text-[22px] leading-7 font-medium">Grok is picking your road</h1>
                <GrokWait startedAt={waitStarted ?? Date.now()} answeredSeconds={null} />
              </div>
            ) : null}

            {draft.step === 4 && !picking && recommended ? (
              <div className="space-y-2" data-testid="road-reveal">
                <p className="text-[13px] font-medium text-muted" data-testid="road-kicker">
                  {roadMark === "fallback"
                    ? SLOW_PICK
                    : answeredSeconds != null
                      ? `Grok answered in ${answeredSeconds} s`
                      : "Grok"}
                </p>
                <h1 className="text-[28px] leading-8 font-medium" data-testid="road-name">
                  {roadName(recommended)}
                </h1>
                <p className="text-[17px] leading-6" data-testid="road-reason">
                  {recommended.reason}
                </p>
                <p className="text-[17px] font-semibold tabular-nums" data-testid="road-minutes">
                  {agreed?.total ?? recommended.durationMinutes} min
                </p>
                <Price option={recommended} />
                {pickupReady ? (
                  <p className="text-[15px] text-muted" data-testid="pickup-eta">
                    {pickupEtaLabel(pickupMinutes)}
                  </p>
                ) : null}
                {recommended.routeId !== "direct" && recommended.extraMinutes > 0 ? (
                  <button
                    type="button"
                    data-testid="straight-there"
                    data-tap="1"
                    className="flex min-h-11 w-full items-center justify-center text-center text-[17px] leading-6 font-medium"
                    onClick={() => void takeStraight()}
                  >
                    Or straight there. {straightMinutes ?? "—"} minutes, no detour.
                  </button>
                ) : null}
                <Button
                  size="lg"
                  className="w-full"
                  disabled={confirming}
                  onClick={() => void confirm()}
                  data-testid="confirm-ride"
                  data-tap="1"
                >
                  Confirm ride
                </Button>
                {recommended.routeId && playableRouteId(recommended.routeId) && drawableRoadLine(recommended.polyline) ? (
                  <button
                    type="button"
                    data-testid="play-drive"
                    data-tap="1"
                    className="flex min-h-11 w-full items-center justify-center text-[17px] font-medium"
                    onClick={() => {
                      const line = drawableRoadLine(recommended.polyline);
                      if (recommended.routeId && line) openDrivePreview(recommended.routeId, line);
                    }}
                  >
                    Preview the drive
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        )}
        {error ? (
          <p className="mt-2 shrink-0 text-[15px] text-urgent" role="alert">
            {error}
          </p>
        ) : null}
        <form
          className="mt-3 shrink-0"
          onSubmit={(event) => {
            event.preventDefault();
            void onSay(say);
          }}
        >
          <SayField value={say} onChange={setSay} onSubmit={(text) => void onSay(text)} />
        </form>
      </section>
    </div>
  );
}

function Price({ option }: { option: RouteOption }) {
  const price = fareParts(option.extraMinutes);
  return (
    <p className="text-[17px] font-semibold tabular-nums" data-testid="ride-price">
      ${price.total}
      {price.premium > 0 ? <span className="mt-1 block font-normal text-muted">${price.premium} scenic</span> : null}
    </p>
  );
}
