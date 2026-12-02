"use client";

import { useMic } from "@/components/voice/use-mic";
import { cn } from "@/lib/utils";

function MicIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" />
      <path d="M6 11a6 6 0 0 0 12 0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <path d="M12 17v3M8 21h8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function SayField({
  value,
  onChange,
  onSubmit,
}: {
  value: string;
  onChange: (value: string) => void;
  onSubmit: (text: string) => void;
}) {
  const { showMic, listening, toggle, cancel } = useMic((text, isFinal) => {
    onChange(text);
    if (isFinal) onSubmit(text);
  });

  return (
    <div className="relative">
      <input
        data-testid="say-input"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") cancel();
        }}
        className={cn(
          "h-12 w-full rounded-[12px] border border-line bg-raised px-4 text-[17px] text-ink outline-none placeholder:text-[#6e6e73]",
          showMic && "pr-12",
        )}
        placeholder="Type or say it"
        aria-label="Type or say it"
      />
      {showMic ? (
        <button
          type="button"
          data-testid="mic"
          data-listening={listening ? "1" : "0"}
          aria-pressed={listening}
          aria-label={listening ? "Stop listening" : "Microphone"}
          onClick={toggle}
          className={cn(
            "absolute top-1/2 right-1.5 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-ink transition-[transform,background-color] duration-150 ease-out active:scale-[0.96] motion-reduce:active:scale-100",
            listening ? "bg-white text-black" : "bg-transparent",
          )}
        >
          <MicIcon />
        </button>
      ) : null}
    </div>
  );
}
