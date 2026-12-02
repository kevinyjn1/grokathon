import { agentKeyConfigured } from "@/lib/auth";
import { listActivityRows, listBoard } from "@/lib/store";
import type { OpsEvent, OpsWaiting } from "@/lib/types";

export type { OpsEvent, OpsWaiting };

type ActivityRow = ReturnType<typeof listActivityRows>[number];

function asRecord(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function workflowOf(row: ActivityRow): OpsEvent["workflow"] {
  const detail = asRecord(row.detail);
  const event = typeof detail?.event === "string" ? detail.event : "";
  if (row.kind === "driver" || row.title.startsWith("Driver ")) return "Driver";
  if (
    event === "intake.message" ||
    event === "intake.request" ||
    row.title.startsWith("Intake") ||
    row.title.startsWith("Road for") ||
    row.title.startsWith("Road rejected") ||
    row.title.startsWith("Grok asked") ||
    row.title.startsWith("Fallback intake")
  ) {
    return "Intake";
  }
  if (
    event === "dispatch.filed" ||
    event === "dispatch.requested" ||
    row.title.startsWith("Dispatch") ||
    row.title.startsWith("Plan for") ||
    row.title.startsWith("Plan rejected") ||
    row.title.startsWith("Fallback dispatch")
  ) {
    return "Dispatch";
  }
  if (row.title.startsWith("Filed ")) return "Intake";
  if (row.title.includes("accepted") || row.title.includes("started") || row.title.includes("completed") || row.title.includes("shortened")) {
    return "Driver";
  }
  return "Board";
}

function directionOf(row: ActivityRow): OpsEvent["direction"] {
  if (row.kind === "webhook") return "out";
  if (row.kind === "agent") return "in";
  return "board";
}

function statusCodeOf(row: ActivityRow) {
  const detail = asRecord(row.detail);
  if (detail && typeof detail.status === "number") return detail.status;
  const match = /delivered \((\d+)\)/.exec(row.title);
  return match ? Number(match[1]) : null;
}

function signedOf(row: ActivityRow) {
  if (row.kind !== "webhook") return null;
  const detail = asRecord(row.detail);
  if (detail && typeof detail.signed === "boolean") return detail.signed;
  return false;
}

function summaryOf(row: ActivityRow) {
  const detail = asRecord(row.detail);
  if (detail && typeof detail.error === "string" && detail.error.trim()) return detail.error;
  if (detail && typeof detail.summary === "string" && detail.summary.trim()) return detail.summary;
  return row.title;
}

function isIntakeWebhook(row: ActivityRow) {
  const detail = asRecord(row.detail);
  if (detail?.event === "dispatch.filed" || detail?.event === "dispatch.requested" || row.title.startsWith("Dispatch")) return false;
  return detail?.event === "intake.message" || detail?.event === "intake.request" || row.title.startsWith("Intake");
}

function isCallbackFor(webhook: ActivityRow, candidate: ActivityRow) {
  if (candidate.kind !== "agent" || candidate.rideId !== webhook.rideId) return false;
  if (isIntakeWebhook(webhook)) {
    return candidate.title.startsWith("Road for ") || candidate.title.startsWith("Grok asked") || candidate.title.startsWith("Filed ");
  }
  return candidate.title.startsWith("Plan for ");
}

export function buildOpsEvents(rows: ActivityRow[]): OpsEvent[] {
  const chronological = [...rows].sort((a, b) => a.id - b.id);
  const claimed = new Set<number>();
  const callbackFor = new Map<number, ActivityRow>();
  for (const row of chronological) {
    if (row.kind !== "webhook") continue;
    const match = chronological.find((candidate) => candidate.id > row.id && !claimed.has(candidate.id) && isCallbackFor(row, candidate));
    if (!match) continue;
    claimed.add(match.id);
    callbackFor.set(row.id, match);
  }
  return [...chronological].reverse().map((row) => {
    const follow = callbackFor.get(row.id) ?? null;
    const latencyMs = follow ? Date.parse(follow.createdAt) - Date.parse(row.createdAt) : 0;
    return {
      id: row.id,
      kind: row.kind,
      title: row.title,
      rideId: row.rideId,
      createdAt: row.createdAt,
      workflow: workflowOf(row),
      direction: directionOf(row),
      summary: summaryOf(row),
      statusCode: row.kind === "webhook" ? statusCodeOf(row) : null,
      signed: signedOf(row),
      callback: follow
        ? {
            id: follow.id,
            title: follow.title,
            createdAt: follow.createdAt,
            latencyMs: Number.isFinite(latencyMs) ? Math.max(0, latencyMs) : 0,
          }
        : null,
    };
  });
}

export function opsSnapshot() {
  const waiting: OpsWaiting[] = listBoard()
    .filter((ride) => ride.status === "awaiting_road" || ride.status === "awaiting_driver" || (ride.status === "filed" && !ride.plan))
    .map((ride) => ({
      rideId: ride.rideId,
      destination: ride.destination,
      since: ride.updatedAt,
    }));
  return { events: buildOpsEvents(listActivityRows(120)), waiting, agentKeyConfigured: agentKeyConfigured() };
}
