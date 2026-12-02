"use client";

function SpeakerIcon({ on }: { on: boolean }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 10h3l5-4v12l-5-4H4z" fill="currentColor" />
      {on ? (
        <path
          d="M16 9a4 4 0 0 1 0 6M18.5 7a7 7 0 0 1 0 10"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
      ) : (
        <path d="M16 9l5 6M21 9l-5 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      )}
    </svg>
  );
}

export function SpeakerToggle({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      data-testid="speaker-toggle"
      aria-pressed={on}
      aria-label={on ? "Speaker on" : "Speaker off"}
      onClick={onToggle}
      className="fixed top-[max(16px,env(safe-area-inset-top))] right-4 z-[1100] inline-flex h-12 w-12 items-center justify-center rounded-full bg-white text-black shadow-[0_8px_24px_rgba(0,0,0,0.45)] transition-transform duration-150 ease-out active:scale-[0.96] motion-reduce:active:scale-100"
    >
      <SpeakerIcon on={on} />
    </button>
  );
}
