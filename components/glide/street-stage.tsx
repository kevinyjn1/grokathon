"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { googleMapsKey, mountStreetLayer, streetViewThumb, type PanoStep, type StreetLayer } from "@/lib/google-maps";
import { frameIndexForDistance, lerpAngle } from "@/lib/route-path";

const FADE_MS = 600;

function easeHeading(layer: StreetLayer, from: number, to: number, ms: number, token: { current: number }) {
  const mark = ++token.current;
  if (ms <= 0) {
    layer.setHeading(to);
    return;
  }
  const began = performance.now();
  const step = (now: number) => {
    if (token.current !== mark) return;
    const t = Math.min(1, (now - began) / ms);
    const eased = t * t * (3 - 2 * t);
    layer.setHeading(lerpAngle(from, to, eased));
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

export function StreetStage({
  panos,
  distance,
  onReady,
  onError,
}: {
  panos: PanoStep[];
  distance: number;
  onReady: () => void;
  onError: () => void;
}) {
  const wrapA = useRef<HTMLDivElement>(null);
  const wrapB = useRef<HTMLDivElement>(null);
  const nodeA = useRef<HTMLDivElement>(null);
  const nodeB = useRef<HTMLDivElement>(null);
  const layers = useRef<[StreetLayer, StreetLayer] | null>(null);
  const visible = useRef(0);
  const index = useRef(-1);
  const heading = useRef(0);
  const token = useRef(0);
  const go = useRef<(nextIndex: number) => void>(() => {});
  const readyRef = useRef(onReady);
  const errorRef = useRef(onError);
  const distanceRef = useRef(distance);
  const key = googleMapsKey();
  const [frame, setFrame] = useState(() => frameIndexForDistance(panos.map((pano) => pano.distance), distance));
  const [live, setLive] = useState(false);
  const still = useMemo(() => {
    const pano = panos[Math.min(Math.max(frame, 0), Math.max(panos.length - 1, 0))];
    return pano && key ? streetViewThumb(pano, key) : null;
  }, [frame, key, panos]);
  useEffect(() => {
    readyRef.current = onReady;
    errorRef.current = onError;
    distanceRef.current = distance;
  });

  useEffect(() => {
    const first = nodeA.current;
    const second = nodeB.current;
    if (!first || !second || panos.length === 0) return;
    let cancel = false;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const distances = panos.map((pano) => pano.distance);

    const transition = (nextIndex: number) => {
      const rig = layers.current;
      const wraps = [wrapA.current, wrapB.current];
      if (!rig || !wraps[0] || !wraps[1] || nextIndex === index.current) return;
      const next = panos[nextIndex];
      if (!next) return;
      const incoming = 1 - visible.current;
      const from = heading.current;
      const wrapIn = wraps[incoming];
      const wrapOut = wraps[visible.current];
      if (!wrapIn || !wrapOut) return;
      rig[incoming].show(next.panoId, from);
      wrapIn.style.zIndex = "2";
      wrapOut.style.zIndex = "1";
      wrapIn.style.transition = "none";
      wrapIn.style.opacity = "0";
      void wrapIn.offsetWidth;
      wrapIn.style.transition = reduced ? "none" : `opacity ${FADE_MS}ms ease`;
      wrapIn.style.opacity = "1";
      easeHeading(rig[incoming], from, next.heading, reduced ? 0 : FADE_MS, token);
      heading.current = next.heading;
      visible.current = incoming;
      index.current = nextIndex;
      setFrame(nextIndex);
      const following = panos[nextIndex + 1];
      if (following) rig[1 - incoming].prefetch(following.panoId);
      window.setTimeout(() => {
        if (visible.current !== incoming) return;
        wrapOut.style.transition = "none";
        wrapOut.style.opacity = "0";
      }, reduced ? 0 : FADE_MS);
    };
    go.current = transition;

    void Promise.all([mountStreetLayer(first), mountStreetLayer(second)])
      .then(([front, back]) => {
        if (cancel) {
          front.destroy();
          back.destroy();
          return;
        }
        layers.current = [front, back];
        front.onPainted?.(() => {
          // Headless WebGL often reports OK then paints a blank canvas.
          // Keep the static Street View frame visible under automation.
          if (!cancel && !navigator.webdriver) setLive(true);
        });
        const start = frameIndexForDistance(distances, distanceRef.current);
        const pano = panos[start];
        front.show(pano.panoId, pano.heading);
        if (wrapA.current) {
          wrapA.current.style.opacity = "1";
          wrapA.current.style.zIndex = "2";
        }
        if (wrapB.current) {
          wrapB.current.style.opacity = "0";
          wrapB.current.style.zIndex = "1";
        }
        visible.current = 0;
        index.current = start;
        heading.current = pano.heading;
        setFrame(start);
        const following = panos[start + 1];
        if (following) back.prefetch(following.panoId);
        readyRef.current();
        const latest = frameIndexForDistance(distances, distanceRef.current);
        if (latest !== start) transition(latest);
      })
      .catch(() => {
        if (!cancel) errorRef.current();
      });

    return () => {
      cancel = true;
      token.current += 1;
      go.current = () => {};
      layers.current?.forEach((layer) => layer.destroy());
      layers.current = null;
      index.current = -1;
    };
  }, [panos]);

  useEffect(() => {
    if (panos.length === 0) return;
    const target = frameIndexForDistance(
      panos.map((pano) => pano.distance),
      distance,
    );
    go.current(target);
  }, [distance, panos]);

  return (
    <div className="absolute inset-0 bg-canvas" data-street-glide>
      {still ? (
        // Static Street View sits under the live panorama so headless capture
        // and slow WebGL still show a real road frame at the sight.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={still}
          alt=""
          className="absolute inset-0 h-full w-full object-cover"
          data-street-still
        />
      ) : null}
      <div className="absolute inset-0 transition-opacity duration-300" style={{ opacity: live ? 1 : 0 }} data-street-live={live ? "1" : "0"}>
        <div ref={wrapA} className="absolute inset-0" style={{ opacity: 1 }}>
          <div ref={nodeA} className="h-full w-full" />
        </div>
        <div ref={wrapB} className="absolute inset-0" style={{ opacity: 0 }}>
          <div ref={nodeB} className="h-full w-full" />
        </div>
      </div>
    </div>
  );
}
