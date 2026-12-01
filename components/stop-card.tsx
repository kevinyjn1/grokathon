"use client";

import { useState } from "react";
import type { ScenicStop } from "@/lib/types";

export function StopCard({ stop }: { stop: ScenicStop }) {
  const [failed, setFailed] = useState(false);
  const photo = !failed && stop.photo.kind !== "gradient" && stop.photo.url;
  return (
    <li className="min-w-0">
      {photo ? (
        // The URL is a checked Street View or Places image, sized by the API.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={stop.photo.url}
          alt=""
          className="h-24 w-full rounded-card border border-line object-cover"
          onError={() => setFailed(true)}
        />
      ) : (
        <div
          className="h-24 rounded-card border border-line"
          style={{ background: `linear-gradient(160deg, ${stop.photo.from}, ${stop.photo.to})` }}
          role="img"
          aria-label={stop.name}
        />
      )}
      <p className="mt-2 text-sm font-semibold">{stop.name}</p>
      <p className="mt-2 text-sm text-muted">{stop.blurb}</p>
    </li>
  );
}
