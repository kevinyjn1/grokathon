"use client";

import type { SongHit } from "@/lib/song";

/** Apple's Wow preview, saved in the app so Play starts at the first sample of the file. */
const WOW_PREVIEW = "/audio/wow.m4a";

const wow: SongHit = { title: "Wow", artist: "Post Malone", previewUrl: WOW_PREVIEW };
let audio: HTMLAudioElement | null = null;
let playing: SongHit | null = null;
let queued: SongHit | null = null;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

function player() {
  if (!audio && typeof Audio !== "undefined") {
    audio = new Audio();
    audio.loop = false;
    audio.autoplay = false;
    audio.preload = "auto";
  }
  return audio;
}

export function wowHit() {
  return wow;
}

export function prefetchWow() {
  const el = player();
  if (!el || el.src.endsWith(WOW_PREVIEW)) return;
  el.preload = "auto";
  el.src = WOW_PREVIEW;
}

export function subscribeNowPlaying(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function nowPlaying() {
  return playing;
}

export function songWaiting() {
  return playing ? null : queued;
}

/** Show the Play button. Does not start audio. */
export function offerSong(hit: SongHit) {
  queued = hit;
  emit();
}

function rewind(el: HTMLAudioElement) {
  try {
    if (el.currentTime !== 0) el.currentTime = 0;
  } catch {
    // Metadata is not in yet. The loadedmetadata handler seeks once it is.
  }
}

/** Call this from the Play button, before any await. Safari drops play() that happens later. */
export function startSong(hit: SongHit) {
  const el = player();
  if (!el) return;
  queued = hit;
  el.loop = false;
  el.autoplay = false;
  el.preload = "auto";
  if (el.src !== hit.previewUrl) {
    el.src = hit.previewUrl;
    el.load();
  }
  el.pause();
  rewind(el);
  const onReady = () => rewind(el);
  el.addEventListener("loadedmetadata", onReady, { once: true });
  const attempt = el.play();
  void Promise.resolve(attempt)
    .then(() => {
      rewind(el);
      playing = hit;
      emit();
    })
    .catch(() => {
      playing = null;
      emit();
    });
}

if (typeof Audio !== "undefined") {
  const el = player();
  if (el && !el.src) {
    el.preload = "auto";
    el.src = WOW_PREVIEW;
  }
}

export function stopSong() {
  const el = player();
  if (el) {
    el.pause();
    el.removeAttribute("src");
    el.load();
  }
  playing = null;
  queued = null;
  emit();
}
