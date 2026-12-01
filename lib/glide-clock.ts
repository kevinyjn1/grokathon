export type PlaybackSpeed = 1 | 2;

export type Playback = {
  progress: number;
  playing: boolean;
  speed: PlaybackSpeed;
  updatedAt: number;
};

export const HOP_MS = 200;
const MAX_FRAME_MS = 100;

export function createPlayback(now: number, playing: boolean): Playback {
  return { progress: 0, playing, speed: 1, updatedAt: now };
}

export function advancePlayback(state: Playback, now: number, durationMs: number): Playback {
  if (!state.playing || durationMs <= 0) return { ...state, updatedAt: now };
  const elapsed = Math.min(MAX_FRAME_MS, Math.max(0, now - state.updatedAt));
  const progress = Math.min(1, state.progress + (elapsed * state.speed) / durationMs);
  return {
    progress,
    playing: progress < 1,
    speed: state.speed,
    updatedAt: now,
  };
}

export function scrubPlayback(state: Playback, progress: number, now: number): Playback {
  return { ...state, progress: Math.min(1, Math.max(0, progress)), updatedAt: now };
}

export function setPlaybackSpeed(state: Playback, speed: PlaybackSpeed, now: number, durationMs: number): Playback {
  return { ...advancePlayback(state, now, durationMs), speed };
}

export function setPlaybackPlaying(state: Playback, playing: boolean, now: number, durationMs: number): Playback {
  const advanced = advancePlayback(state, now, durationMs);
  if (!playing) return { ...advanced, playing: false };
  const progress = advanced.progress >= 1 ? 0 : advanced.progress;
  return { ...advanced, progress, playing: true, updatedAt: now };
}

export function nextHop(progress: number, speed: PlaybackSpeed, durationMs: number, hopMs = HOP_MS) {
  if (durationMs <= 0) return 1;
  return Math.min(1, Math.max(0, progress) + (hopMs * speed) / durationMs);
}
