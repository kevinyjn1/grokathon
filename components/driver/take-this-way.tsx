"use client";

import {
  instructionFromSuggestion,
  riderNoteFromSuggestion,
} from "@/lib/fleet-sim";

export function TakeThisWayCard({
  suggestionText,
  routeName,
  pending,
  onTake,
  onKeep,
  autoCountdown = null,
}: {
  suggestionText: string;
  routeName?: string | null;
  pending?: boolean;
  onTake: () => void;
  onKeep: () => void;
  /** When set, shows auto-take countdown (Robotaxi). */
  autoCountdown?: number | null;
}) {
  const title = instructionFromSuggestion(suggestionText, routeName);
  const note = riderNoteFromSuggestion(suggestionText);
  const seconds = autoCountdown != null ? Math.max(1, Math.ceil(autoCountdown / 1000)) : null;

  return (
    <div
      className="driver-card-in rounded-[12px] border border-[var(--driver-line)] bg-[var(--driver-surface-2)] p-4"
      role="dialog"
      aria-label={title}
      data-testid="take-this-way"
    >
      <p className="text-[22px] font-medium leading-[1.25] text-[var(--driver-text)]">{title}</p>
      <p className="mt-2 text-[15px] leading-[1.35] text-[var(--driver-text-2)]">{note}</p>
      {seconds != null ? (
        <p className="mt-3 text-[13px] text-[var(--driver-gold)]" data-testid="robotaxi-countdown">
          Taking it in {seconds}
        </p>
      ) : null}
      <button type="button" className="driver-cta mt-5" disabled={pending} onClick={onTake} data-testid="take-it">
        Take it
      </button>
      <button type="button" className="driver-ghost mt-3" disabled={pending} onClick={onKeep} data-testid="keep-this-way">
        Keep this way
      </button>
    </div>
  );
}
