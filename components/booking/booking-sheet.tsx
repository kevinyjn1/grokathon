"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { BackButton } from "@/components/back-button";
import { RideMap } from "@/components/ride-map";
import { Button } from "@/components/ui/button";
import { CAMPUS_PLACES, filterCampusPlaces, type CampusPlace } from "@/lib/campus-places";
import { getRoute } from "@/lib/catalog";
import { openDrivePreview, warmDrivePreview } from "@/lib/drive-preview";
import { fareParts } from "@/lib/interpret";
import { pickupEtaLabel } from "@/lib/pickup-eta";
import type { RouteOption } from "@/lib/route-option-types";
import type { Ride, RiderPersona } from "@/lib/types";
import { cn } from "@/lib/utils";

type Feeling = "sad" | "tired" | "anxious" | "celebrating";
type Step = 1 | 2 | 3 | 4;

const DRAFT_KEY = "lw-booking-draft";
const DEFAULT_FROM = CAMPUS_PLACES.find((place) => place.id === "union")!;

const PERSONAS: { id: RiderPersona; label: string }[] = [
  { id: "current_student", label: "Student" },
  { id: "prospective_student", label: "Prospective" },
  { id: "visitor", label: "Visitor" },
  { id: "family", label: "Family" },
  { id: "local", label: "Local" },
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
  feeling: Feeling | null;
  customFeeling: string;
  typing: boolean;
  persona: RiderPersona | null;
  major: string;
  askingMajor: boolean;
  showOthers: boolean;
};

const EMPTY_DRAFT: Draft = {
  step: 1,
  fromId: null,
  pickingFrom: false,
  toId: null,
  toQuery: "",
  feeling: null,
  customFeeling: "",
  typing: false,
  persona: null,
  major: "",
  askingMajor: false,
  showOthers: false,
};

function readDraft(): Draft {
  if (typeof window === "undefined") return EMPTY_DRAFT;
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    if (!raw) return EMPTY_DRAFT;
    const parsed = JSON.parse(raw) as Partial<Draft>;
    const step = parsed.step;
    return {
      ...EMPTY_DRAFT,
      ...parsed,
      step: step === 2 || step === 3 || step === 4 ? step : 1,
      fromId: CAMPUS_PLACES.some((place) => place.id === parsed.fromId) ? (parsed.fromId as string) : null,
      pickingFrom: parsed.pickingFrom === true,
      toId: typeof parsed.toId === "string" ? parsed.toId : null,
      feeling: FEELINGS.some((item) => item.id === parsed.feeling) ? (parsed.feeling as Feeling) : null,
      persona: PERSONAS.some((item) => item.id === parsed.persona) ? (parsed.persona as RiderPersona) : null,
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
    kind: "scenic",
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
  "flex min-h-12 w-full items-center rounded-[12px] border border-line bg-raised px-4 text-left text-[17px] font-medium text-ink active:scale-[0.98] motion-reduce:active:scale-100";

export function BookingSheet({ embed = false }: { embed?: boolean; tour?: boolean }) {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [options, setOptions] = useState<RouteOption[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [tick, setTick] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [heldRideId, setHeldRideId] = useState<string | null>(null);
  const [roadMark, setRoadMark] = useState<"grok" | "fallback" | null>(null);
  const [pickupMinutes, setPickupMinutes] = useState<number | null>(null);
  const [pickupReady, setPickupReady] = useState(false);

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

  const from = useMemo(
    () => CAMPUS_PLACES.find((place) => place.id === (draft.fromId || DEFAULT_FROM.id)) ?? DEFAULT_FROM,
    [draft.fromId],
  );
  const to = useMemo(
    () => (draft.toId ? CAMPUS_PLACES.find((place) => place.id === draft.toId) ?? null : null),
    [draft.toId],
  );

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

  const places = useMemo(() => {
    const typed = draft.pickingFrom ? "" : draft.toQuery.trim().toLowerCase();
    return filterCampusPlaces(draft.pickingFrom ? "" : draft.toQuery, 8)
      .filter((place) => place.id !== from.id)
      .filter((place) => (to ? place.id !== to.id || !draft.pickingFrom : true))
      .filter((place) => !typed || place.name.toLowerCase() !== typed)
      .slice(0, 4);
  }, [draft.pickingFrom, draft.toQuery, from.id, to]);

  const scenic = options.filter((option) => option.kind === "scenic" && option.routeId);
  const recommended = options.find((option) => option.id === selectedId) ?? scenic[0] ?? null;
  const others = options.filter((option) => option.id !== recommended?.id).slice(0, 4);

  useEffect(() => {
    if (recommended?.routeId) warmDrivePreview(recommended.routeId);
  }, [recommended?.routeId]);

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
        setOptions([option]);
        setSelectedId(option.id);
        setRoadMark(ride.decision?.road?.source ?? "grok");
        setPicking(false);
      } catch {
        if (!stop) setError("Could not load the road.");
      }
    };
    void pull();
    const timer = window.setInterval(() => void pull(), 700);
    const moodTimer = window.setTimeout(() => setTick(1), 500);
    const roadTimer = window.setTimeout(() => setTick(2), 1000);
    return () => {
      stop = true;
      window.clearInterval(timer);
      window.clearTimeout(moodTimer);
      window.clearTimeout(roadTimer);
    };
  }, [heldRideId, picking]);

  function patch(next: Partial<Draft>) {
    setDraft((current) => ({ ...current, ...next }));
  }

  function onBack() {
    if (draft.pickingFrom) {
      patch({ pickingFrom: false });
      return;
    }
    if (draft.showOthers) {
      patch({ showOthers: false });
      return;
    }
    if (draft.askingMajor) {
      patch({ askingMajor: false });
      return;
    }
    if (draft.typing) {
      patch({ typing: false });
      return;
    }
    if (draft.step === 1) {
      router.push(embed ? "/" : "/");
      return;
    }
    patch({ step: (draft.step - 1) as Step, showOthers: false });
  }

  function choosePlace(place: CampusPlace) {
    if (draft.pickingFrom) {
      patch({
        fromId: place.id,
        pickingFrom: false,
        toId: draft.toId === place.id ? null : draft.toId,
        toQuery: draft.toId === place.id ? "" : draft.toQuery,
      });
      return;
    }
    patch({ toId: place.id, toQuery: place.name, step: 2, typing: false, pickingFrom: false });
  }

  function chooseFeeling(feeling: Feeling) {
    patch({ feeling, customFeeling: "", typing: false, step: 3 });
  }

  function submitCustom() {
    const text = draft.customFeeling.trim();
    if (!text) return;
    patch({ feeling: null, typing: false, step: 3 });
  }

  async function openReveal(next: Partial<Draft>) {
    const persona = "persona" in next ? (next.persona ?? null) : draft.persona;
    const major = "major" in next ? (next.major ?? "") : draft.major;
    setOptions([]);
    setSelectedId(null);
    setTick(0);
    setError(null);
    setRoadMark(null);
    setHeldRideId(null);
    setPicking(true);
    patch({ ...next, askingMajor: false, showOthers: false, step: 4 });
    if (!to) {
      setPicking(false);
      setError("Choose a destination first.");
      return;
    }
    const said =
      draft.customFeeling.trim() ||
      (draft.feeling === "celebrating"
        ? "I am celebrating"
        : draft.feeling === "anxious"
          ? "I feel overwhelmed"
          : draft.feeling === "sad"
            ? "I am feeling low"
            : draft.feeling === "tired"
              ? "I am tired"
              : null);
    try {
      const response = await fetch("/api/rides/intake", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          pickupId: from.id,
          destinationId: to.id,
          mood: draft.feeling,
          persona,
          major: persona === "current_student" || persona === "prospective_student" ? major.trim() || null : null,
          said,
        }),
      });
      const body = (await response.json()) as { ride?: { rideId: string }; error?: string };
      if (!response.ok || !body.ride) {
        setError(body.error ?? "Could not ask Grok.");
        setPicking(false);
        return;
      }
      setHeldRideId(body.ride.rideId);
    } catch {
      setError("Could not ask Grok.");
      setPicking(false);
    }
  }

  function choosePersona(persona: RiderPersona) {
    if (persona === "current_student" || persona === "prospective_student") {
      patch({ persona, askingMajor: true });
      return;
    }
    openReveal({ persona });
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
      router.push(`/ride?id=${body.ride.rideId}${embed ? "&embed=1" : ""}`);
    } catch {
      setError("Could not book ride.");
      setConfirming(false);
    }
  }

  const showRoute = draft.step === 4 && !picking && Boolean(recommended);
  const pad = draft.step === 4 ? 340 : draft.step === 1 ? 520 : 280;
  const mapStops = (draft.step === 4 ? [] : [from, to].filter((place): place is CampusPlace => Boolean(place))).map(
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
  const stepKey = `${draft.step}-${draft.askingMajor ? "major" : draft.typing ? "type" : draft.showOthers ? "others" : "main"}`;

  return (
    <div className="night-stage relative h-dvh overflow-hidden bg-[#161618] text-ink">
      {embed ? null : <BackButton onClick={onBack} />}
      <div className="absolute inset-0">
        <div className="skeleton absolute inset-0" aria-hidden />
        <RideMap
          routeId={showRoute ? recommended?.routeId : null}
          polyline={showRoute ? recommended?.polyline ?? null : null}
          className="relative z-[1] h-full w-full rounded-none bg-transparent"
          testId="ride-map"
          fitPadBottom={pad}
          moving={false}
          stops={mapStops}
        />
      </div>

      <section
        className="sheet sheet-solid absolute inset-x-0 bottom-0 z-20 px-4 pt-4 pb-[max(16px,env(safe-area-inset-bottom))]"
        data-testid="booking-sheet"
        data-step={draft.step}
      >
        {!ready ? (
          <div className="space-y-2" aria-busy="true" aria-label="Loading booking">
            <div className="skeleton h-7 w-40 rounded-[8px]" />
            <div className="skeleton h-12 w-full rounded-[12px]" />
            <div className="skeleton h-12 w-full rounded-[12px]" />
          </div>
        ) : (
          <div key={stepKey} className="book-step">
            {draft.step === 1 ? (
              <div className="space-y-1.5">
                <h1 className="text-[22px] leading-7 font-medium">Where to?</h1>
                <button
                  type="button"
                  data-testid="from-input"
                  className={choiceClass}
                  aria-pressed={draft.pickingFrom}
                  onClick={() => patch({ pickingFrom: !draft.pickingFrom })}
                >
                  <span className="w-12 shrink-0 text-[15px] font-medium text-muted">From</span>
                  <span className="min-w-0 truncate">{from.name}</span>
                </button>
                <label className="flex h-12 items-center rounded-[12px] border border-line bg-raised px-4">
                  <span className="w-12 shrink-0 text-[15px] font-medium text-muted">To</span>
                  <input
                    data-testid="to-input"
                    value={draft.toQuery}
                    onChange={(event) => patch({ toQuery: event.target.value, toId: null, pickingFrom: false })}
                    onFocus={() => patch({ pickingFrom: false })}
                    className="h-full min-w-0 flex-1 bg-transparent text-[17px] text-ink outline-none placeholder:text-[#6e6e73]"
                    placeholder="Search a place"
                    aria-label="Where to?"
                  />
                </label>
                <ul className="space-y-1.5">
                  {places.map((place) => (
                    <li key={place.id}>
                      <button
                        type="button"
                        data-testid="place-option"
                        data-place-id={place.id}
                        className={choiceClass}
                        onClick={() => choosePlace(place)}
                      >
                        {place.name}
                      </button>
                    </li>
                  ))}
                </ul>
                {draft.toQuery.trim() && places.length === 0 ? (
                  <p className="text-[15px] text-muted">No matching stop.</p>
                ) : null}
              </div>
            ) : null}

            {draft.step === 2 && !draft.typing ? (
              <div className="space-y-2">
                <p className="text-[13px] font-medium text-muted">Grok</p>
                <h1 className="text-[22px] leading-7 font-medium">How are you feeling?</h1>
                {FEELINGS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    data-testid="feeling-chip"
                    data-feeling={item.id}
                    className={choiceClass}
                    onClick={() => chooseFeeling(item.id)}
                  >
                    {item.label}
                  </button>
                ))}
                <button
                  type="button"
                  data-testid="type-feeling"
                  className="flex min-h-11 w-full items-center justify-center text-[17px] font-medium text-muted"
                  onClick={() => patch({ typing: true })}
                >
                  Type it instead
                </button>
              </div>
            ) : null}

            {draft.step === 2 && draft.typing ? (
              <form
                className="space-y-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  submitCustom();
                }}
              >
                <p className="text-[13px] font-medium text-muted">Grok</p>
                <h1 className="text-[22px] leading-7 font-medium">How are you feeling?</h1>
                <input
                  data-testid="custom-feeling"
                  value={draft.customFeeling}
                  onChange={(event) => patch({ customFeeling: event.target.value })}
                  className="h-12 w-full rounded-[12px] border border-line bg-raised px-4 text-[17px] outline-none"
                  placeholder="In your own words"
                  aria-label="How are you feeling?"
                  autoFocus
                />
                <Button type="submit" size="lg" className="w-full" disabled={!draft.customFeeling.trim()}>
                  Use this
                </Button>
              </form>
            ) : null}

            {draft.step === 3 && !draft.askingMajor ? (
              <div className="space-y-2">
                <p className="text-[13px] font-medium text-muted">Grok</p>
                <h1 className="text-[22px] leading-7 font-medium">Who is riding?</h1>
                {PERSONAS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    data-testid="persona-chip"
                    data-persona={item.id}
                    className={choiceClass}
                    onClick={() => choosePersona(item.id)}
                  >
                    {item.label}
                  </button>
                ))}
                <button
                  type="button"
                  data-testid="skip-persona"
                  className="flex min-h-11 w-full items-center justify-center text-[17px] font-medium text-muted"
                  onClick={() => openReveal({ persona: null })}
                >
                  Skip
                </button>
              </div>
            ) : null}

            {draft.step === 3 && draft.askingMajor ? (
              <form
                className="space-y-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  openReveal({ major: draft.major });
                }}
              >
                <p className="text-[13px] font-medium text-muted">Grok</p>
                <h1 className="text-[22px] leading-7 font-medium">What are you studying?</h1>
                <input
                  data-testid="major-input"
                  value={draft.major}
                  onChange={(event) => patch({ major: event.target.value })}
                  className="h-12 w-full rounded-[12px] border border-line bg-raised px-4 text-[17px] outline-none"
                  placeholder="Engineering"
                  aria-label="Major"
                />
                <Button type="submit" size="lg" className="w-full">
                  Continue
                </Button>
              </form>
            ) : null}

            {draft.step === 4 && (picking || !recommended) ? (
              <div className="space-y-3" aria-busy={picking} data-testid="picking-road">
                <h1 className="text-[22px] leading-7 font-medium">Grok is picking your road</h1>
                {["Reading your mood", "Checking roads", "Pricing"].map((label, index) => (
                  <p key={label} className="flex items-center gap-3 text-[17px]">
                    <span
                      className={cn(
                        "inline-block h-2.5 w-2.5 rounded-full",
                        tick >= index ? "bg-white" : "skeleton",
                      )}
                      aria-hidden
                    />
                    <span className={tick >= index ? "text-ink" : "text-muted"}>{label}</span>
                  </p>
                ))}
                {error ? (
                  <p className="text-[15px] text-urgent" role="alert">
                    {error}
                  </p>
                ) : null}
              </div>
            ) : null}

            {draft.step === 4 && !picking && recommended && !draft.showOthers ? (
              <div className="space-y-3" data-testid="road-reveal">
                <p className="text-[13px] font-medium text-muted">{roadMark === "fallback" ? "Fallback" : "Grok"}</p>
                <h1 className="text-[28px] leading-8 font-medium" data-testid="road-name">
                  {roadName(recommended)}
                </h1>
                <p className="text-[17px] leading-6" data-testid="road-reason">
                  {recommended.reason}
                </p>
                <p className="text-[17px] font-semibold tabular-nums" data-testid="road-minutes">
                  {recommended.durationMinutes} min
                </p>
                <Price option={recommended} />
                {pickupReady ? (
                  <p className="text-[15px] text-muted" data-testid="pickup-eta">
                    {pickupEtaLabel(pickupMinutes)}
                  </p>
                ) : null}
                <Button
                  size="lg"
                  className="w-full"
                  disabled={confirming}
                  onClick={() => void confirm()}
                  data-testid="confirm-ride"
                >
                  Confirm ride
                </Button>
                <button
                  type="button"
                  data-testid="play-drive"
                  className="flex min-h-11 w-full items-center justify-center text-[17px] font-medium"
                  onClick={() => {
                    if (recommended.routeId) openDrivePreview(recommended.routeId);
                  }}
                >
                  Preview the drive
                </button>
                {others.length > 0 ? (
                  <button
                    type="button"
                    data-testid="other-roads"
                    className="flex min-h-11 w-full items-center justify-center text-[15px] text-muted"
                    onClick={() => patch({ showOthers: true })}
                  >
                    Other roads
                  </button>
                ) : null}
                {error ? (
                  <p className="text-[15px] text-urgent" role="alert">
                    {error}
                  </p>
                ) : null}
              </div>
            ) : null}

            {draft.step === 4 && !picking && draft.showOthers ? (
              <div className="space-y-2">
                <h1 className="text-[22px] leading-7 font-medium">Other roads</h1>
                <ul className="space-y-2">
                  {others.map((option) => (
                    <li key={option.id}>
                      <button
                        type="button"
                        data-testid="route-option"
                        data-route-id={option.routeId ?? option.id}
                        className={choiceClass}
                        onClick={() => {
                          setSelectedId(option.id);
                          patch({ showOthers: false });
                        }}
                      >
                        <span className="min-w-0">
                          <span className="block">{option.kind === "fastest" ? "Fastest" : roadName(option)}</span>
                          <span className="block text-[15px] font-normal text-muted tabular-nums">
                            {option.durationMinutes} min
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        )}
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
