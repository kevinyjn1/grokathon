import { statusLabel } from "@/lib/format";
import type { RideStatus } from "@/lib/types";

export function StatusPill({ status }: { status: RideStatus }) {
  return (
    <span className="inline-flex items-center gap-2 rounded-control bg-raised px-4 py-2 text-sm font-semibold text-ink">
      <span className={status === "done" ? "size-2 rounded-full bg-success" : "size-2 rounded-full bg-maize"} aria-hidden />
      {statusLabel(status)}
    </span>
  );
}
