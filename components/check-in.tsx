"use client";

import { MOODS, PERSONAS, type Mood, type Persona } from "@/lib/plan";

const MAJORS = ["Business, Ross", "Engineering", "Arts & sciences", "Still deciding"];

export function CheckIn({
  mood,
  persona,
  detail,
  onMood,
  onPersona,
  onDetail,
  onSkipDetail,
}: {
  mood: string;
  persona: string;
  detail: string;
  onMood: (mood: Mood) => void;
  onPersona: (persona: Persona) => void;
  onDetail: (value: string) => void;
  onSkipDetail: () => void;
}) {
  const moodLabel = MOODS.find((item) => item.id === mood)?.label;
  const personaLabel = PERSONAS.find((item) => item.id === persona)?.label;
  const needsDetail = persona === "prospective" || persona === "current";
  const ready = Boolean(mood && persona && (!needsDetail || detail));

  return (
    <div className="space-y-3 rounded-2xl border border-[#4a3428] bg-[#1c1410] p-4">
      <p className="text-xs tracking-[0.16em] text-[#f0a202] uppercase">Grok</p>
      <p className="text-[#f6efe4]">Before I pick a road — how are you arriving today?</p>
      <div className="flex flex-wrap gap-2">
        {MOODS.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={mood === item.id}
            onClick={() => onMood(item.id)}
            className={chip(mood === item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>
      {mood ? (
        <>
          <p className="text-sm text-[#a89880]">You · {moodLabel}</p>
          <p className="text-[#f6efe4]">Who&apos;s in the car?</p>
          <div className="flex flex-wrap gap-2">
            {PERSONAS.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={persona === item.id}
                onClick={() => onPersona(item.id)}
                className={chip(persona === item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </>
      ) : null}
      {persona === "prospective" ? (
        <>
          <p className="text-[#f6efe4]">What are you hoping to study?</p>
          <div className="flex flex-wrap gap-2">
            {MAJORS.map((major) => (
              <button key={major} type="button" aria-pressed={detail === major} onClick={() => onDetail(major)} className={chip(detail === major)}>
                {major}
              </button>
            ))}
          </div>
        </>
      ) : null}
      {persona === "current" ? (
        <label className="block text-sm text-[#cbbba6]">
          What are you taking this term?
          <input
            value={detail === "skipped" ? "" : detail}
            onChange={(event) => onDetail(event.target.value)}
            placeholder="Econ 101, EECS 280…"
            className="mt-1 h-11 w-full rounded-lg border border-[#4a3428] bg-[#1a120e] px-3 text-[#f6efe4]"
          />
          <button type="button" onClick={onSkipDetail} className="mt-2 text-xs text-[#f0a202]">
            Skip — just show me campus
          </button>
        </label>
      ) : null}
      {persona === "local" || persona === "tourist" ? (
        <p className="text-sm text-[#a89880]">{personaLabel}. I&apos;ll pick the road from the mood.</p>
      ) : null}
      {ready ? (
        <p className="text-[#ffd78a]">
          Grok · Got it. {moodLabel}
          {personaLabel ? `, ${personaLabel.toLowerCase()}` : ""}
          {detail && detail !== "skipped" ? ` — ${detail}` : ""}. The route on the map is the one I&apos;d drive.
        </p>
      ) : null}
    </div>
  );
}

function chip(active: boolean) {
  return `rounded-full border px-3 py-1.5 text-sm ${active ? "border-[#f0a202] bg-[#f0a202] text-[#1a120c]" : "border-[#4a3428] text-[#cbbba6] hover:border-[#8a6240]"}`;
}
