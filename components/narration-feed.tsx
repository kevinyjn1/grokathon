"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

export type ScriptLine = {
  waypointId: string;
  title: string;
  text: string;
  tip: string;
};

export function useTourSpeech() {
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [speechError, setSpeechError] = useState<string | null>(null);

  function speak(id: string, text: string) {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setSpeechError("This browser doesn't have speech. The script is still here to read.");
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 0.96;
    utterance.onend = () => setSpeakingId((current) => (current === id ? null : current));
    setSpeechError(null);
    setSpeakingId(id);
    window.speechSynthesis.speak(utterance);
  }

  function stop() {
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
    setSpeakingId(null);
  }

  return { speak, stop, speakingId, speechError };
}

export function NarrationFeed({
  lines,
  index,
  speakingId,
  onPlay,
  onSelect,
}: {
  lines: ScriptLine[];
  index: number;
  speakingId: string | null;
  onPlay: (line: ScriptLine) => void;
  onSelect: (index: number) => void;
}) {
  if (lines.length === 0) {
    return <p className="text-sm text-[#a89880]">The guide is still writing this one.</p>;
  }
  return (
    <ol className="space-y-3">
      {lines.map((line, lineIndex) => {
        const current = lineIndex === index;
        return (
          <li
            key={line.waypointId}
            className={`rounded-2xl border px-4 py-3 ${current ? "border-[#f0a202] bg-[#2a1d14]" : "border-[#4a3428] bg-[#1c1410]"}`}
          >
            <div className="flex items-start justify-between gap-3">
              <button type="button" onClick={() => onSelect(lineIndex)} className="text-left">
                <p className="text-xs tracking-[0.14em] text-[#a89880] uppercase">
                  {current ? "Now" : `Stop ${lineIndex + 1}`}
                </p>
                <p className="font-serif text-xl text-[#f6efe4]">{line.title}</p>
              </button>
              <Button type="button" variant="secondary" className="h-10 shrink-0" onClick={() => onPlay(line)}>
                {speakingId === line.waypointId ? "Speaking" : "Play"}
              </Button>
            </div>
            <p className="mt-2 leading-relaxed text-[#f6efe4]">{line.text}</p>
            <p className="mt-2 text-sm text-[#cbbba6]">Insider tip · {line.tip}</p>
          </li>
        );
      })}
    </ol>
  );
}
