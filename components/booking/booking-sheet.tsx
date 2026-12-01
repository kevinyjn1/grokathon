"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { BackButton } from "@/components/back-button";
import { RideMap } from "@/components/ride-map";
import { Button } from "@/components/ui/button";
import { Wordmark } from "@/components/wordmark";
import { CAMPUS_PLACES, filterCampusPlaces, type CampusPlace } from "@/lib/campus-places";
import { openDrivePreview, warmDrivePreview } from "@/lib/drive-preview";
import { fareParts } from "@/lib/interpret";
import { pickRouteIdForPrefs } from "@/lib/persona-route";
import { pickByMood, type RouteOption } from "@/lib/route-option-types";
import type { RiderPersona } from "@/lib/types";
import { cn } from "@/lib/utils";

type Field = "from" | "to" | null;
type Feeling = "sad" | "tired" | "anxious" | "celebrating" | null;

const DEFAULT_FROM = CAMPUS_PLACES.find((place) => place.id === "union")!;

const PERSONAS: { id: RiderPersona; label: string }[] = [
  { id: "current_student", label: "Student" },
  { id: "prospective_student", label: "Prospective" },
  { id: "visitor", label: "Visitor" },
  { id: "family", label: "Family" },
  { id: "local", label: "Local" },
];

const FEELINGS: { id: NonNullable<Feeling>; label: string }[] = [
  { id: "sad", label: "A little low" },
  { id: "tired", label: "Tired" },
  { id: "anxious", label: "Overwhelmed" },
  { id: "celebrating", label: "Celebrating" },
];

export function BookingSheet({ embed = false, tour = false }: { embed?: boolean; tour?: boolean }) {
  const router = useRouter();
  const [from, setFrom] = useState<CampusPlace>(DEFAULT_FROM);
  const [to, setTo] = useState<CampusPlace | null>(null);
  const [fromQuery, setFromQuery] = useState(DEFAULT_FROM.name);
  const [toQuery, setToQuery] = useState("");
  const [active, setActive] = useState<Field>("to");
  const [options, setOptions] = useState<RouteOption[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [persona, setPersona] = useState<RiderPersona>(tour ? "prospective_student" : "current_student");
  const [feeling, setFeeling] = useState<Feeling>(tour ? "celebrating" : "tired");
  const [major, setMajor] = useState("");

  const placeList = useMemo(() => {
    const query = active === "from" ? fromQuery : toQuery;
    const places = filterCampusPlaces(query, 12);
    // Destination list never includes the current From / "Current location".
    if (active === "to") return places.filter((place) => place.id !== from.id).slice(0, 10);
    return places.slice(0, 10);
  }, [active, from, fromQuery, toQuery]);

  const selected = options.find((item) => item.id === selectedId) ?? options[0] ?? null;

  useEffect(() => {
    if (selected?.routeId) warmDrivePreview(selected.routeId);
  }, [selected?.routeId]);

  useEffect(() => {
    if (!from || !to) return;
    let stop = false;
    const loadOptions = async () => {
      setLoading(true);
      setError(null);
      try {
        const response = await fetch("/api/routes/options", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            origin: { lat: from.lat, lng: from.lng },
            destination: { lat: to.lat, lng: to.lng },
          }),
        });
        const body = (await response.json()) as { options?: RouteOption[]; error?: string };
        if (stop) return;
        if (!response.ok) {
          setError(body.error ?? "Could not load routes.");
          setOptions([]);
          return;
        }
        const next = body.options ?? [];
        setOptions(next);
        const preferredId = pickRouteIdForPrefs({ mood: feeling, persona });
        const preferred = next.find((item) => item.routeId === preferredId);
        const arb = next.find((item) => item.routeId === "arb-and-river");
        const scenic = next.find((item) => item.kind === "scenic");
        setSelectedId(preferred?.id ?? arb?.id ?? scenic?.id ?? next[0]?.id ?? null);
      } catch {
        if (!stop) setError("Could not load routes.");
      } finally {
        if (!stop) setLoading(false);
      }
    };
    void loadOptions();
    return () => {
      stop = true;
    };
  }, [from, to, feeling, persona]);

  function choosePlace(place: CampusPlace) {
    if (active === "from") {
      setFrom(place);
      setFromQuery(place.name);
      setActive(to ? null : "to");
      return;
    }
    setTo(place);
    setToQuery(place.name);
    setActive(null);
  }

  function onMood(mood: "nature" | "lights" | "quiet") {
    const picked = pickByMood(options, mood);
    if (picked) setSelectedId(picked.id);
    if (mood === "nature") setFeeling("tired");
    if (mood === "lights") setFeeling("celebrating");
    if (mood === "quiet") setFeeling("anxious");
  }

  function onFeeling(next: NonNullable<Feeling>) {
    setFeeling(next);
    const preferredId = pickRouteIdForPrefs({ mood: next, persona });
    const preferred = options.find((item) => item.routeId === preferredId);
    if (preferred) setSelectedId(preferred.id);
    else if (next === "celebrating") onMood("lights");
    else if (next === "anxious") onMood("quiet");
    else onMood("nature");
  }

  async function confirm() {
    if (!to || !selected) return;
    setConfirming(true);
    setError(null);
    try {
      const said =
        feeling === "celebrating"
          ? "I'm celebrating"
          : feeling === "anxious"
            ? "I'm a little overwhelmed"
            : feeling === "sad"
              ? "I'm feeling low"
              : "I'm tired";
      const response = await fetch("/api/rides/book", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          pickupId: from.id,
          destinationId: to.id,
          option: selected,
          mood: feeling,
          persona,
          major: persona === "prospective_student" || persona === "current_student" ? major || null : null,
          said,
        }),
      });
      const body = (await response.json()) as { ride?: { rideId: string }; error?: string };
      if (!response.ok || !body.ride) {
        setError(body.error ?? "Could not book ride.");
        setConfirming(false);
        return;
      }
      router.push(`/ride?id=${body.ride.rideId}${embed ? "&embed=1" : ""}`);
    } catch {
      setError("Could not book ride.");
      setConfirming(false);
    }
  }

  const alts = options.map((item) => ({
    id: item.id,
    line: item.polyline,
    selected: item.id === selected?.id,
  }));

  return (
    <div className="night-stage flex h-dvh flex-col bg-black text-ink">
      <BackButton href="/" />
      <div className="relative min-h-0 flex-1 basis-0">
        <div className="absolute inset-0">
          <RideMap
            routeId={selected?.routeId}
            polyline={selected?.polyline ?? null}
            alts={alts}
            stops={[]}
            className="h-full w-full rounded-none"
            testId="ride-map"
            fitPadBottom={140}
          />
        </div>
      </div>

      <section className="sheet sheet-solid sheet-enter z-20 flex max-h-[68dvh] shrink-0 flex-col overflow-hidden px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-1">
        <div className="sheet-handle" aria-hidden />
        {!embed ? (
          <div className="mb-2">
            <Wordmark />
          </div>
        ) : null}

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain">
          <p className="text-[15px] leading-snug text-muted">
            {tour
              ? "Admissions tour. Grok picks a campus road and narrates it for their major."
              : "Grok picks the road. Base fare is $11."}
          </p>
          <div className="space-y-3">
            <label className="block">
              <span className="text-[13px] font-medium text-muted">{from.label ?? "From"}</span>
              <input
                data-testid="from-input"
                value={fromQuery}
                onFocus={() => setActive("from")}
                onChange={(event) => {
                  setFromQuery(event.target.value);
                  setActive("from");
                }}
                className="mt-1 h-12 w-full rounded-[12px] border border-line bg-raised px-4 text-[16px] outline-none"
                placeholder="Michigan Union"
              />
            </label>
            <label className="block">
              <span className="text-[13px] font-medium text-muted">To</span>
              <input
                data-testid="to-input"
                value={toQuery}
                onFocus={() => setActive("to")}
                onChange={(event) => {
                  setToQuery(event.target.value);
                  setActive("to");
                }}
                className="mt-1 h-12 w-full rounded-[12px] border border-line bg-raised px-4 text-[16px] outline-none"
                placeholder="Where to?"
              />
            </label>
          </div>

          {active ? (
            <ul className="max-h-48 overflow-y-auto overscroll-contain rounded-[12px] border border-line bg-raised">
              {placeList.map((place) => (
                <li key={place.id}>
                  <button
                    type="button"
                    data-testid="place-option"
                    data-place-id={place.id}
                    className="flex min-h-12 w-full items-center px-4 text-left text-[16px] hover:bg-white/5"
                    onClick={() => choosePlace(place)}
                  >
                    {place.name}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}

          {from && to && !active ? (
            <div className="space-y-3">
              {loading ? <p className="text-[13px] text-muted">Finding roads…</p> : null}
              {!loading && options.length === 0 ? (
                <p className="text-[13px] text-muted">No filmed road runs between these two stops.</p>
              ) : null}
              {!loading && options.length > 0 && options.length < 3 ? (
                <p className="text-[13px] text-muted">One scenic road fits this trip.</p>
              ) : null}
              <ul className="space-y-2">
                {options.map((option) => {
                  const photo = `/api/streetview?lat=${option.photoLat}&lng=${option.photoLng}&heading=${option.photoHeading}`;
                  const selectedOption = option.id === selected?.id;
                  return (
                    <li key={option.id}>
                      <button
                        type="button"
                        data-testid="route-option"
                        data-route-kind={option.kind}
                        data-route-id={option.routeId ?? option.id}
                        onClick={() => setSelectedId(option.id)}
                        className={cn(
                          "flex w-full items-stretch gap-3 overflow-hidden rounded-[23px] border bg-raised p-3 text-left",
                          selectedOption ? "border-white" : "border-line",
                        )}
                        aria-pressed={selectedOption}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={photo}
                          alt=""
                          className="h-12 w-12 shrink-0 rounded-[10px] object-cover outline outline-1 outline-offset-[-1px] outline-white/10"
                        />
                        <span className="min-w-0">
                          <span className="block text-[15px] font-semibold">
                            {option.kind === "fastest" ? `Fastest · ${option.durationMinutes} min` : option.subtitle}
                          </span>
                          <span className="mt-1 block text-[14px] font-medium" data-testid="route-price">
                            {(() => {
                              const price = fareParts(option.extraMinutes);
                              return price.premium > 0
                                ? `$${price.base} + $${price.premium} scenic · $${price.total}`
                                : `$${price.total}`;
                            })()}
                          </span>
                          {selectedOption ? <span className="mt-1 block text-[13px] leading-snug text-muted">{option.reason}</span> : null}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>

              <div>
                <p className="mb-2 text-[13px] font-medium text-muted">How are you feeling?</p>
                <div className="flex gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {FEELINGS.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      data-testid="feeling-chip"
                      data-feeling={item.id}
                      onClick={() => onFeeling(item.id)}
                      className={cn(
                        "inline-flex h-11 shrink-0 items-center rounded-full border bg-raised px-4 text-[14px] font-medium",
                        feeling === item.id ? "border-white font-semibold" : "border-line",
                      )}
                      aria-pressed={feeling === item.id}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="mb-2 text-[13px] font-medium text-muted">Riding as</p>
                <div className="flex gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {PERSONAS.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      data-testid="persona-chip"
                      data-persona={item.id}
                      onClick={() => setPersona(item.id)}
                      className={cn(
                        "inline-flex h-11 shrink-0 items-center rounded-full border bg-raised px-4 text-[14px] font-medium",
                        persona === item.id ? "border-white font-semibold" : "border-line",
                      )}
                      aria-pressed={persona === item.id}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              {persona === "prospective_student" || persona === "current_student" ? (
                <label className="block">
                  <span className="text-[13px] font-medium text-muted">Major</span>
                  <input
                    data-testid="major-input"
                    value={major}
                    onChange={(event) => setMajor(event.target.value)}
                    className="mt-1 h-12 w-full rounded-[12px] border border-line bg-raised px-4 text-[16px] outline-none"
                    placeholder="Engineering"
                  />
                </label>
              ) : null}

              <div>
                <p className="mb-2 text-[13px] font-medium text-muted">Change the road</p>
                <div className="flex gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {(
                  [
                    ["nature", "More nature"],
                    ["lights", "More lights"],
                    ["quiet", "Quiet ride"],
                  ] as const
                ).map(([mood, label]) => (
                  <button
                    key={mood}
                    type="button"
                    data-testid="mood-chip"
                    data-mood={mood}
                    onClick={() => onMood(mood)}
                    className="inline-flex h-11 shrink-0 items-center rounded-full border border-line bg-raised px-4 text-[14px] font-medium text-ink"
                  >
                    {label}
                  </button>
                ))}
                </div>
              </div>

              {selected?.routeId ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="lg"
                  data-testid="play-drive"
                  className="w-full"
                  onClick={() => openDrivePreview(selected.routeId!)}
                >
                  Play the drive
                </Button>
              ) : null}
              <div className="h-2" aria-hidden />
            </div>
          ) : null}

          {error ? (
            <p className="text-[13px] text-urgent" role="alert">
              {error}
            </p>
          ) : null}
        </div>

        {from && to && !active ? (
          <div className="mt-3 shrink-0 border-t border-[#1f1f22] bg-[#0b0b0c] pt-3">
            <Button size="lg" className="w-full" disabled={!selected || confirming} onClick={() => void confirm()} data-testid="confirm-ride">
              Confirm ride
            </Button>
          </div>
        ) : null}
      </section>
    </div>
  );
}
