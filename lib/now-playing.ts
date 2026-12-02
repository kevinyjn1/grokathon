"use client";

import { findSong, type SongHit } from "@/lib/song";

/** Apple's preview of Wow. Used immediately inside a tap, before any network wait. */
const WOW_PREVIEW =
  "https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/v4/24/04/97/240497fc-a54f-1fc2-7c3d-7c5386c21c08/mzaf_11759412255815700268.plus.aac.p.m4a";

let wow: SongHit = { title: "Wow", artist: "Post Malone", previewUrl: WOW_PREVIEW };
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
    audio.loop = true;
    audio.preload = "auto";
  }
  return audio;
}

export function wowHit() {
  return wow;
}

export function prefetchWow() {
  void findSong("Wow Post Malone").then((hit) => {
    if (hit?.previewUrl) wow = hit;
  });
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

/** Call this in the tap handler, before any await. Safari drops play() that happens later. */
export function startSong(hit: SongHit) {
  const el = player();
  if (!el) return;
  queued = hit;
  el.loop = true;
  if (el.src !== hit.previewUrl) {
    el.src = hit.previewUrl;
  }
  const attempt = el.play();
  void Promise.resolve(attempt)
    .then(() => {
      playing = hit;
      emit();
    })
    .catch(() => {
      playing = null;
      emit();
    });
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
