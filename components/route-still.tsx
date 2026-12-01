"use client";

import { useState } from "react";

export function RouteStill({
  src,
  variant,
  alt,
  className,
}: {
  src: string | null;
  variant: "arboretum" | "argo" | "bursley" | "hero";
  alt: string;
  className?: string;
}) {
  const [showPhoto, setShowPhoto] = useState(Boolean(src));
  const scene = variant === "hero" ? "" : variant === "arboretum" ? "dusk-still" : `dusk-still dusk-still-${variant}`;

  const frame = className?.includes("absolute") ? "overflow-hidden" : "relative overflow-hidden";

  return (
    <div className={`${frame} ${className ?? ""}`}>
      {showPhoto && src ? (
        // Street View Static is already sized and keyed. A failed photo falls back to the night street.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={alt} className="absolute inset-0 h-full w-full object-cover" onError={() => setShowPhoto(false)} />
      ) : variant === "hero" ? (
        <div className="street-night absolute inset-0" role="img" aria-label={alt}>
          <div className="string-lights" />
          <div className="string-lights string-lights-b" />
          <span className="globe" style={{ left: "16%", top: "34%" }} />
          <span className="globe" style={{ left: "48%", top: "30%" }} />
          <span className="globe" style={{ left: "76%", top: "36%" }} />
          <div className="bare-trees" />
          <div className="storefronts">
            <span className="storefront" />
            <span className="storefront" style={{ height: "92%" }} />
            <span className="storefront" style={{ height: "64%" }} />
            <span className="storefront" style={{ height: "84%" }} />
            <span className="storefront" />
          </div>
          <div className="asphalt" />
          <span className="lane" />
        </div>
      ) : (
        <div className={`absolute inset-0 ${scene}`} role="img" aria-label={alt} />
      )}
      {variant === "hero" ? <div className="hero-scrim absolute inset-0" /> : null}
    </div>
  );
}
