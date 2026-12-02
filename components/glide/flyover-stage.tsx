"use client";

import { useEffect, useRef } from "react";
import { HOP_MS, nextHop, type PlaybackSpeed } from "@/lib/glide-clock";
import { mountFlyover, type FlyoverCamera, type FlyoverRig } from "@/lib/google-maps";
import type { GlidePose } from "@/lib/route-path";

export type GlideBridge = {
  sample: (progress: number) => GlidePose;
  durationMs: number;
  getProgress: () => number;
  getPlaying: () => boolean;
  getSpeed: () => PlaybackSpeed;
};

function toCamera(pose: GlidePose): FlyoverCamera {
  return { lat: pose.lat, lng: pose.lng, heading: pose.heading, range: pose.range, tilt: pose.tilt };
}

export function FlyoverStage({
  coordinates,
  label,
  bridge,
  onReady,
  onError,
  onLookAnchor,
}: {
  coordinates: [number, number][];
  label: string;
  bridge: { current: GlideBridge };
  onReady: () => void;
  onError: () => void;
  onLookAnchor?: (anchored: boolean) => void;
}) {
  const node = useRef<HTMLDivElement>(null);
  const readyRef = useRef(onReady);
  const errorRef = useRef(onError);
  const anchorRef = useRef(onLookAnchor);
  const anchored = useRef(false);
  useEffect(() => {
    readyRef.current = onReady;
    errorRef.current = onError;
    anchorRef.current = onLookAnchor;
  });

  useEffect(() => {
    const container = node.current;
    if (!container) return;
    let cancel = false;
    let failed = false;
    let timer = 0;
    let issued = 0;
    let rig: FlyoverRig | null = null;
    const playhead = bridge.current;
    const initial = playhead.sample(playhead.getProgress());

    void mountFlyover(container, coordinates, toCamera(initial), label, () => {
      failed = true;
      if (!cancel) errorRef.current();
    })
      .then(async (created) => {
        if (cancel || failed || !created) {
          created?.destroy();
          if (!cancel && !failed && !created) errorRef.current();
          return;
        }
        rig = created;
        await created.ready;
        if (cancel || failed) {
          created.destroy();
          return;
        }
        readyRef.current();
        const placeLook = (progress: number) => {
          if (!rig) return;
          const moment = bridge.current.sample(progress).moment;
          const placed = rig.showLook(moment ? { lat: moment.lookLat, lng: moment.lookLng } : null);
          if (placed === anchored.current) return;
          anchored.current = placed;
          anchorRef.current?.(placed);
        };
        const tick = () => {
          if (cancel || !rig) return;
          const play = bridge.current;
          const progress = play.getProgress();
          const playing = play.getPlaying();
          placeLook(progress);
          if (!playing || progress + 1e-4 < issued) {
            if (Math.abs(progress - issued) > 1e-3) {
              rig.look(toCamera(play.sample(progress)), 0);
              issued = progress;
            }
          } else {
            const target = nextHop(Math.max(progress, issued), play.getSpeed(), play.durationMs, HOP_MS);
            if (target > issued + 1e-4) {
              rig.look(toCamera(play.sample(target)), HOP_MS);
              issued = target;
            }
          }
          timer = window.setTimeout(tick, HOP_MS);
        };
        const playingNow = bridge.current;
        issued = playingNow.getProgress();
        placeLook(issued);
        if (playingNow.getPlaying()) {
          const target = nextHop(issued, playingNow.getSpeed(), playingNow.durationMs, HOP_MS);
          rig.look(toCamera(playingNow.sample(target)), HOP_MS);
          issued = target;
        }
        timer = window.setTimeout(tick, HOP_MS);
      })
      .catch(() => {
        if (!cancel) errorRef.current();
      });

    return () => {
      cancel = true;
      window.clearTimeout(timer);
      rig?.destroy();
    };
  }, [bridge, coordinates, label]);

  return <div ref={node} className="absolute inset-0" data-flyover />;
}
