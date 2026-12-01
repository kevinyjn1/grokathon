import { statusLabel } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { RideStatus } from "@/lib/types";

const STEPS: RideStatus[] = ["talking", "filed", "assigned", "en_route", "done"];

export function StatusTimeline({ status }: { status: RideStatus }) {
  const current = STEPS.indexOf(status);

  return (
    <ol className="relative grid grid-cols-5 gap-2" aria-label="Ride status">
      <span className="absolute top-1 right-4 left-4 h-px bg-line" aria-hidden />
      {STEPS.map((step, index) => {
        const state = index < current ? "done" : index === current ? "now" : "next";
        return (
          <li key={step} className="relative text-center" aria-current={state === "now" ? "step" : undefined}>
              <span
                className={cn(
                  "relative z-10 mx-auto block size-2 rounded-full transition-colors duration-200",
                  status === "done" && step === "done" ? "bg-success" : state === "next" ? "bg-line" : "bg-maize shadow-glow",
                )}
                aria-hidden
              />
            <span className={cn("mt-2 block text-sm", state === "next" ? "text-muted" : "font-semibold text-ink")}>
              {statusLabel(step)}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
