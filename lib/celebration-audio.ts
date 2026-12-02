/**
 * Original upbeat loop for a celebrating rider.
 * iOS will not start audio until a tap, so call startCelebration from a click.
 * The context lives on the page, so a client navigation can keep it playing.
 */

const BPM = 112;
const BEAT = 60 / BPM;
const BARS = 4;

type AudioCtor = typeof AudioContext;

let context: AudioContext | null = null;
let master: GainNode | null = null;
let timer: number | null = null;
let playing = false;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

export function subscribeCelebration(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function celebrationPlaying() {
  return playing;
}

function ctor(): AudioCtor | null {
  if (typeof window === "undefined") return null;
  const host = window as Window & { webkitAudioContext?: AudioCtor };
  return window.AudioContext || host.webkitAudioContext || null;
}

function tone(when: number, frequency: number, duration: number, type: OscillatorType, gain: number) {
  if (!context || !master) return;
  const osc = context.createOscillator();
  const amp = context.createGain();
  osc.type = type;
  osc.frequency.value = frequency;
  amp.gain.setValueAtTime(0.0001, when);
  amp.gain.exponentialRampToValueAtTime(gain, when + 0.02);
  amp.gain.exponentialRampToValueAtTime(0.0001, when + duration);
  osc.connect(amp);
  amp.connect(master);
  osc.start(when);
  osc.stop(when + duration + 0.02);
}

function schedule(start: number) {
  if (!playing || !context || !master) return;
  for (let beat = 0; beat < BARS; beat += 1) {
    const at = start + beat * BEAT;
    tone(at, 82, 0.09, "sine", 0.9);
    if (beat % 2 === 0) {
      tone(at, 523.25, 0.16, "triangle", 0.22);
      tone(at, 659.25, 0.16, "triangle", 0.16);
      tone(at, 783.99, 0.16, "triangle", 0.12);
    }
  }
  const next = start + BARS * BEAT;
  const wait = Math.max(0, (next - context.currentTime) * 1000 - 50);
  timer = window.setTimeout(() => schedule(next), wait);
}

/** Call inside a click. A later page on the same tab can keep hearing it. */
export function startCelebration() {
  const Ctor = ctor();
  if (!Ctor) return false;
  if (!context) context = new Ctor();
  void context.resume();
  if (playing) return true;
  master = context.createGain();
  master.gain.value = 0.045;
  master.connect(context.destination);
  playing = true;
  emit();
  schedule(context.currentTime + 0.05);
  return true;
}

export function stopCelebration() {
  playing = false;
  if (timer != null) window.clearTimeout(timer);
  timer = null;
  master?.disconnect();
  master = null;
  emit();
}
