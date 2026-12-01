"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { RideMap } from "@/components/ride-map";
import { NarrationFeed, useTourSpeech } from "@/components/narration-feed";
import { getRoute } from "@/lib/routes";
import type { Ride } from "@/lib/types";

export function CabinView({ id }: { id: string }) {
  const [ride, setRide] = useState<Ride | null>(null);
  const [error, setError] = useState<string | null>(null);
  const speech = useTourSpeech();

  useEffect(() => {
    let stop = false;
    async function load() {
      try {
        const response = await fetch(`/api/rides/${id}`, { cache: "no-store" });
        const payload = (await response.json()) as { ride?: Ride; error?: string };
        if (!response.ok || !payload.ride) throw new Error(payload.error || "missing");
        if (!stop) setRide(payload.ride);
      } catch (reason) {
        if (!stop) setError(reason instanceof Error ? reason.message : "missing");
      }
    }
    load();
    const timer = window.setInterval(load, 2500);
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
  }, [id]);

  async function go(index: number) {
    const response = await fetch(`/api/rides/${id}/narration`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ index }),
    });
    const payload = (await response.json()) as { ride?: Ride };
    if (payload.ride) {
      setRide(payload.ride);
      const line = payload.ride.narration?.[index];
      if (line) speech.speak(line.waypointId, `${line.text} ${line.tip}`);
    }
  }

  if (!ride) {
    return <div className="grid min-h-screen place-items-center bg-[#100c09] text-[#cbbba6]">{error ? "That ride isn't on the guide." : "Warming the cabin…"}</div>;
  }

  const lines = ride.narration ?? [];
  const index = Math.min(ride.narrationIndex, Math.max(lines.length - 1, 0));
  const current = lines[index];
  const route = getRoute(ride.routeId);

  return (
    <div className="cabin-grid min-h-screen bg-[#100c09] text-[#f6efe4]">
      <div className="relative min-h-[52vh] lg:min-h-screen">
        {route ? (
          <RideMap
            scenic={route.scenic}
            fast={route.fast}
            landmarks={lines.map((line) => ({ id: line.waypointId, name: line.title, lat: line.lat, lng: line.lng, tip: line.tip }))}
            activeId={current?.waypointId}
            focus={current ? { lat: current.lat, lng: current.lng } : null}
            hud={current ? { kicker: ride.playlist?.name ?? "Guide", title: current.title } : { kicker: "Lumen", title: ride.routeName }}
            className="h-full min-h-[52vh] rounded-none border-0 lg:min-h-screen"
          />
        ) : null}
        <div className="absolute right-3 bottom-3 z-[500] hidden h-28 w-40 overflow-hidden rounded-xl border border-[#f0a202]/50 shadow-lg lg:block">
          {route ? (
            <RideMap scenic={route.scenic} fast={route.fast} interactive={false} className="h-full rounded-none border-0" />
          ) : null}
        </div>
      </div>
      <aside className="flex max-h-screen flex-col gap-4 overflow-y-auto p-4 lg:p-6">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[10px] tracking-[0.2em] text-[#f0a202] uppercase">In-car guide</p>
            <h1 className="font-serif text-3xl">{ride.routeName}</h1>
            <p className="text-sm text-[#cbbba6]">{ride.customerName} · {ride.riderBrief?.mood ?? ride.vibe}</p>
          </div>
          <Link href={`/ride/${ride.id}`} className="text-sm text-[#ffd78a]">Exit</Link>
        </div>
        {current ? (
          <div>
            <p className="font-serif text-4xl leading-tight">{current.title}</p>
            <p className="mt-3 text-lg leading-relaxed text-[#f6efe4]">{current.text}</p>
            <p className="mt-3 text-sm text-[#cbbba6]">{current.tip}</p>
          </div>
        ) : (
          <p className="text-[#cbbba6]">The script hasn&apos;t landed yet.</p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="button" className="h-12 px-5" disabled={!current} onClick={() => current && speech.speak(current.waypointId, `${current.text} ${current.tip}`)}>
            {speech.speakingId ? "Speaking" : "Play"}
          </Button>
          <Button type="button" variant="secondary" className="h-12" onClick={speech.stop}>Stop</Button>
          <Button type="button" variant="secondary" className="h-12" disabled={index <= 0} onClick={() => go(index - 1)}>Previous</Button>
          <Button type="button" variant="secondary" className="h-12" disabled={index >= lines.length - 1} onClick={() => go(index + 1)}>Next landmark</Button>
        </div>
        {speech.speechError ? <p className="text-sm text-[#ffc7b8]">{speech.speechError}</p> : null}
        {ride.playlist ? (
          <div className="rounded-2xl border border-[#4a3428] p-3">
            <p className="text-xs tracking-[0.14em] text-[#f0a202] uppercase">{ride.playlist.name}</p>
            <ul className="mt-2 space-y-1 text-sm text-[#cbbba6]">
              {ride.playlist.tracks.map((track) => (
                <li key={track.title}>
                  <a href={track.href} target="_blank" rel="noreferrer" className="hover:text-[#ffd78a]">{track.title}</a>
                  <span className="text-[#a89880]"> · {track.artist}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <NarrationFeed
          lines={lines}
          index={index}
          speakingId={speech.speakingId}
          onPlay={(line) => speech.speak(line.waypointId, `${line.text} ${line.tip}`)}
          onSelect={(next) => void go(next)}
        />
      </aside>
    </div>
  );
}
