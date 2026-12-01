"use client";

import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckIn } from "@/components/check-in";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { RideMap } from "@/components/ride-map";
import { buildPlan, routeForMood, type Mood, type Persona } from "@/lib/plan";
import { VIBES } from "@/lib/routes";
import { money, nextEveningLocal } from "@/lib/time";
import type { ScenicRoute } from "@/lib/types";

export function CustomerApp({ routes }: { routes: ScenicRoute[] }) {
  const router = useRouter();
  const featured = routes.find((route) => route.featured) ?? routes[0];
  const [routeId, setRouteId] = useState(featured.id);
  const route = routes.find((item) => item.id === routeId) ?? featured;
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [pickup, setPickup] = useState("");
  const [when, setWhen] = useState(() => nextEveningLocal(19, 0));
  const [party, setParty] = useState(2);
  const [vibe, setVibe] = useState(featured.vibe);
  const [notes, setNotes] = useState("");
  const [mood, setMood] = useState<Mood | "">("");
  const [persona, setPersona] = useState<Persona | "">("");
  const [detail, setDetail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const price = useMemo(() => money(route.priceCents), [route.priceCents]);
  const preview = mood
    ? buildPlan({
        mood,
        persona: persona || "tourist",
        personaDetail: detail === "skipped" ? "" : detail,
        routeId,
        lockRoute: false,
      })
    : null;

  function applyMood(next: Mood, who: Persona, more: string) {
    setMood(next);
    setPersona(who);
    setDetail(more);
    const picked = routeForMood(next, who);
    setRouteId(picked);
    const match = routes.find((item) => item.id === picked);
    if (match) setVibe(next === "date_night" ? "First date" : next === "celebrating" ? "Celebration" : next === "curious" ? "Just because" : "Quiet");
  }

  function choose(next: ScenicRoute) {
    setRouteId(next.id);
    setVibe(next.vibe);
    if (window.innerWidth < 1024) {
      document.getElementById("book")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (name.trim().length < 2) {
      setError("Tell us your name.");
      return;
    }
    if (!phone.trim() && !email.trim()) {
      setError("Add a phone number or an email.");
      return;
    }
    if (pickup.trim().length < 4) {
      setError("Where should we pick you up?");
      return;
    }
    if (!when) {
      setError("Choose a date and time.");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/rides", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          customerName: name,
          phone,
          email,
          pickupAddress: pickup,
          routeId: route.id,
          scheduledAt: when,
          partySize: party,
          vibe,
          notes,
          mood: mood || undefined,
          persona: persona || undefined,
          personaDetail: detail === "skipped" ? "" : detail,
          interests: detail === "skipped" ? "" : detail,
        }),
      });
      const payload = (await response.json()) as { ride?: { id: string }; error?: string };
      if (!response.ok || !payload.ride) {
        throw new Error(payload.error || "The request didn't go through.");
      }
      router.push(`/ride/${payload.ride.id}`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The request didn't go through.");
      setBusy(false);
    }
  }

  return (
    <div className="min-h-full">
      <header className="sticky top-0 z-20 border-b border-[#4a3428]/80 bg-[#140e0c]/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4">
          <a href="#top" className="flex items-center gap-2">
            <Mark />
            <span className="font-serif text-xl tracking-tight text-[#f6efe4]">Lumen</span>
          </a>
          <Link href="/driver" className="text-sm text-[#cbbba6] hover:text-[#ffd78a]">
            Dispatch
          </Link>
        </div>
      </header>

      <main id="top" className="mx-auto max-w-6xl px-4 pb-16">
        <section className="hero-glow relative py-10 sm:py-14">
          <p className="text-xs font-medium tracking-[0.22em] text-[#f0a202] uppercase">Ann Arbor · scenic rides</p>
          <h1 className="font-serif mt-3 max-w-xl text-5xl leading-[0.95] text-[#f6efe4] sm:text-6xl">
            Take the long way.
          </h1>
          <p className="mt-4 max-w-xl text-lg leading-relaxed text-[#cbbba6]">
            Uber and Lyft optimize the minutes. Lumen is for the drive itself — holiday lights on South Main,
            the river road to Dexter, an hour when you don&apos;t want to be the one behind the wheel.
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Button type="button" className="h-12 px-5 text-base" onClick={() => { applyMood("curious", "prospective", "Business, Ross"); document.getElementById("book")?.scrollIntoView({ behavior: "smooth" }); }}>
              Campus tour for Ross
            </Button>
            <Button type="button" variant="secondary" className="h-12 px-5 text-base" onClick={() => { applyMood("date_night", "tourist", "Holiday lights"); document.getElementById("book")?.scrollIntoView({ behavior: "smooth" }); }}>
              Date night on Main
            </Button>
            <p className="text-sm text-[#cbbba6]">From $55 a car. Grok rides along as the guide.</p>
          </div>
        </section>

        <div id="routes" className="grid items-start gap-8 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
          <div className="space-y-3">
            <h2 className="font-serif text-2xl text-[#f6efe4]">Five ways to wander</h2>
            <ul className="space-y-3">
              {routes.map((item) => {
                const selected = item.id === route.id;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => choose(item)}
                      aria-pressed={selected}
                      className={`w-full rounded-2xl border p-4 text-left transition ${
                        selected
                          ? "border-[#f0a202] bg-[#2a1d14] shadow-[0_0_0_1px_#f0a202]"
                          : "border-[#4a3428] bg-[#1c1410] hover:border-[#8a6240]"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          {item.featured ? (
                            <p className="text-[11px] font-medium tracking-[0.16em] text-[#f0a202] uppercase">Featured</p>
                          ) : item.badge ? (
                            <p className="text-[11px] font-medium tracking-[0.16em] text-[#f0a202] uppercase">{item.badge}</p>
                          ) : null}
                          <p className="font-serif text-xl leading-tight text-[#f6efe4]">{item.name}</p>
                          <p className="mt-1 text-sm text-[#cbbba6]">{item.tagline}</p>
                        </div>
                        <p className="shrink-0 text-right">
                          <span className="block font-serif text-2xl text-[#ffd78a]">{money(item.priceCents)}</span>
                          <span className="text-xs text-[#a89880]">{item.minutes} min</span>
                        </p>
                      </div>
                      <p className="mt-3 text-xs tracking-wide text-[#a89880] uppercase">{item.area}</p>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="space-y-5 lg:sticky lg:top-20">
            <RideMap scenic={route.scenic} fast={route.fast} waypoints={route.waypoints} />
            <div className="flex flex-wrap gap-4 text-sm text-[#cbbba6]">
              <span className="inline-flex items-center gap-2">
                <i className="h-1 w-6 rounded-full bg-[#ffd78a]" /> Lumen&apos;s way · {route.scenicMiles} mi
              </span>
              <span className="inline-flex items-center gap-2">
                <i className="h-0.5 w-6 border-t-2 border-dashed border-[#d9c7b0]" /> Fastest · {route.fastMiles} mi
              </span>
            </div>
            <div>
              <h2 className="font-serif text-3xl text-[#f6efe4]">{route.name}</h2>
              <p className="mt-2 max-w-2xl leading-relaxed text-[#cbbba6]">{route.description}</p>
              <p className="mt-2 text-sm text-[#a89880]">{route.mapNote}</p>
            </div>

            <CheckIn
              mood={mood}
              persona={persona}
              detail={detail}
              onMood={(next) => {
                setMood(next);
                if (persona) {
                  const who = persona;
                  const picked = routeForMood(next, who);
                  setRouteId(picked);
                }
              }}
              onPersona={(next) => {
                setPersona(next);
                setDetail("");
                if (mood && next !== "prospective" && next !== "current") setRouteId(routeForMood(mood, next));
              }}
              onDetail={(value) => {
                setDetail(value);
                if (mood && persona) setRouteId(routeForMood(mood, persona));
              }}
              onSkipDetail={() => {
                setDetail("skipped");
                if (mood && persona) setRouteId(routeForMood(mood, persona));
              }}
            />
            {preview ? (
              <div className="rounded-2xl border border-[#4a3428] bg-[#1c1410] p-4">
                <p className="text-xs tracking-[0.16em] text-[#f0a202] uppercase">{preview.playlist.name}</p>
                <p className="mt-1 text-sm text-[#cbbba6]">{preview.playlist.note}</p>
                <ul className="mt-2 space-y-1 text-sm">
                  {preview.playlist.tracks.map((track) => (
                    <li key={track.title}>
                      <a href={track.href} className="text-[#ffd78a]" target="_blank" rel="noreferrer">{track.title}</a>
                      <span className="text-[#a89880]"> · {track.artist}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <form id="book" onSubmit={submit} className="scroll-mt-24 space-y-4 rounded-2xl border border-[#4a3428] bg-[#1c1410] p-4 sm:p-5">
              <div className="flex items-end justify-between gap-3">
                <div>
                  <h3 className="font-serif text-2xl text-[#f6efe4]">Book this car</h3>
                  <p className="text-sm text-[#cbbba6]">
                    {route.minutes} minutes · {price} per car
                  </p>
                </div>
                <p className="font-serif text-3xl text-[#ffd78a]">{price}</p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Name" htmlFor="name">
                  <Input id="name" value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" className={fieldClass} placeholder="Elena Voss" />
                </Field>
                <Field label="Phone" htmlFor="phone">
                  <Input id="phone" value={phone} onChange={(event) => setPhone(event.target.value)} autoComplete="tel" inputMode="tel" className={fieldClass} placeholder="734-555-0100" />
                </Field>
                <Field label="Email" htmlFor="email">
                  <Input id="email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" className={fieldClass} placeholder="you@example.com" />
                </Field>
                <Field label="Pickup" htmlFor="pickup">
                  <Input id="pickup" value={pickup} onChange={(event) => setPickup(event.target.value)} autoComplete="street-address" className={fieldClass} placeholder={route.pickupHint} />
                </Field>
                <Field label="Date and time (Ann Arbor)" htmlFor="when">
                  <Input id="when" type="datetime-local" value={when} onChange={(event) => setWhen(event.target.value)} className={fieldClass} />
                </Field>
                <Field label="Party size" htmlFor="party">
                  <div className="flex h-11 items-center gap-3">
                    <Button type="button" variant="secondary" className="h-11 w-11 text-lg" onClick={() => setParty((value) => Math.max(1, value - 1))} aria-label="Fewer riders">
                      −
                    </Button>
                    <span id="party" className="w-6 text-center text-lg text-[#f6efe4]">{party}</span>
                    <Button type="button" variant="secondary" className="h-11 w-11 text-lg" onClick={() => setParty((value) => Math.min(6, value + 1))} aria-label="More riders">
                      +
                    </Button>
                    <span className="text-sm text-[#a89880]">per car, up to 6</span>
                  </div>
                </Field>
              </div>

              <fieldset>
                <legend className="mb-2 text-sm font-medium text-[#f6efe4]">Vibe</legend>
                <div className="flex flex-wrap gap-2">
                  {VIBES.map((option) => (
                    <button
                      key={option}
                      type="button"
                      aria-pressed={vibe === option}
                      onClick={() => setVibe(option)}
                      className={`rounded-full border px-3 py-1.5 text-sm ${
                        vibe === option
                          ? "border-[#f0a202] bg-[#f0a202] text-[#1a120c]"
                          : "border-[#4a3428] text-[#cbbba6] hover:border-[#8a6240]"
                      }`}
                    >
                      {option}
                    </button>
                  ))}
                </div>
              </fieldset>

              <Field label="Notes" htmlFor="notes">
                <Textarea
                  id="notes"
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  placeholder="Anniversary, car seat, somewhere to stop for cocoa…"
                  className="min-h-24 bg-[#1a120e] text-base md:text-base"
                />
              </Field>

              {error ? (
                <p role="alert" className="rounded-xl bg-[#e36a4c]/15 px-3 py-2 text-sm text-[#ffc7b8]">
                  {error}
                </p>
              ) : null}

              <Button type="submit" disabled={busy} className="h-12 w-full text-base">
                {busy ? "Requesting the ride…" : `Request ${route.name}`}
              </Button>
              <p className="text-center text-xs text-[#a89880]">
                Holiday loops run $45–65. Signature rides, about 75–90 minutes, run $75–110. You&apos;ll get a driver and a time on the next screen.
              </p>
            </form>
          </div>
        </div>
      </main>
    </div>
  );
}

const fieldClass = "h-11 bg-[#1a120e] px-3 text-base md:text-base";

function Field({ label, htmlFor, children }: { label: string; htmlFor: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={htmlFor} className="text-[#cbbba6]">{label}</Label>
      {children}
    </div>
  );
}

function Mark() {
  return (
    <svg width="22" height="22" viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="#2a1c14" />
      <path d="M8 20c2.5-7 5-10 8-10s5.5 3 8 10" fill="none" stroke="#f0a202" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="16" cy="10" r="1.6" fill="#ffd78a" />
    </svg>
  );
}
