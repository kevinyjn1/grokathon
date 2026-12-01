import { getDb } from "@/lib/db";
import { getDemoMeta, listDemoDrivers } from "@/lib/demo/drivers";
import {
  dispatchBrief,
  intakeAnswer,
  rideLabel,
  webhooksConfigured,
} from "@/lib/demo/script";
import type {
  DemoRideStatus,
  DemoState,
  DemoWorkflow,
  DemoWorkflowStep,
  RideStatusKey,
  StepState,
} from "@/lib/demo/types";
import { listActivityRows, getPublicRide } from "@/lib/store";
import type { Ride } from "@/lib/types";

const INTAKE_MS = [0, 400, 900, 1400] as const;
const DISPATCH_MS = [1700, 2200, 2700, 3200] as const;
const STATUS_MS: Record<RideStatusKey, number> = {
  requested: 0,
  assigned: 1600,
  on_way: 3800,
  riding: 6500,
  done: 10000,
};

function latestRideId(metaRideId: string | null): string | null {
  if (metaRideId) {
    const hit = getDb().prepare("SELECT id FROM rides WHERE id = ?").get(metaRideId) as { id?: string } | undefined;
    if (hit?.id) return hit.id;
  }
  const row = getDb().prepare("SELECT id FROM rides ORDER BY created_at DESC LIMIT 1").get() as { id?: string } | undefined;
  return row?.id ?? null;
}

function stepState(elapsed: number, startAt: number, nextAt: number | null): StepState {
  if (elapsed < startAt) return "todo";
  if (nextAt == null || elapsed < nextAt) return "active";
  return "done";
}

function stamp(startedAt: string | null, offsetMs: number, elapsed: number) {
  if (!startedAt || elapsed < offsetMs) return null;
  return new Date(Date.parse(startedAt) + offsetMs).toISOString();
}

function realCallbackArrived(rideId: string | null, workflow: "intake" | "dispatch") {
  if (!rideId) return false;
  const rows = listActivityRows(80).filter((row) => row.rideId === rideId);
  if (workflow === "intake") {
    return rows.some(
      (row) =>
        row.kind === "agent" &&
        (row.title.startsWith("Filed ") || row.title.startsWith("Grok asked") || row.title.startsWith("Grok replied") || row.title.startsWith("Booked ")),
    );
  }
  return rows.some((row) => row.kind === "agent" && (row.title.startsWith("Plan for") || /accepted/.test(row.title)));
}

function buildWorkflow(input: {
  id: "intake" | "dispatch";
  title: string;
  labels: string[];
  offsets: readonly number[];
  answer: string;
  elapsed: number;
  startedAt: string | null;
  rideId: string | null;
}): DemoWorkflow {
  const useScripted = !webhooksConfigured() || input.elapsed >= 3000 || !realCallbackArrived(input.rideId, input.id);
  const steps: DemoWorkflowStep[] = input.labels.map((label, index) => {
    const atMs = input.offsets[index] ?? 0;
    const next = input.offsets[index + 1] ?? null;
    const isAnswer = index === input.labels.length - 1;
    const state = stepState(input.elapsed, atMs, next);
    const detail = isAnswer && state !== "todo" ? input.answer : null;
    let resolved: StepState = state;
    if (state === "active" && next == null && input.elapsed >= atMs + 500) resolved = "done";
    return {
      id: `${input.id}-${index}`,
      label: isAnswer && detail ? `Answer: "${detail}"` : label,
      detail,
      state: resolved,
      at: stamp(input.startedAt, atMs, input.elapsed),
      scripted: Boolean(isAnswer && state !== "todo" && useScripted),
    };
  });
  // Force completed when past the final offset + settle
  const lastOffset = input.offsets[input.offsets.length - 1] ?? 0;
  if (input.elapsed >= lastOffset + 400) {
    for (const step of steps) {
      if (step.state !== "todo") step.state = "done";
    }
  } else {
    // Exactly one active
    let sawActive = false;
    for (const step of steps) {
      if (step.state === "active") {
        if (sawActive) step.state = "todo";
        else sawActive = true;
      }
    }
  }
  return { id: input.id, title: input.title, steps };
}

function buildRideStatus(elapsed: number, ride: Ride | null): DemoRideStatus[] {
  const keys: { key: RideStatusKey; label: string }[] = [
    { key: "requested", label: "Requested" },
    { key: "assigned", label: "Assigned" },
    { key: "on_way", label: "Driver on the way" },
    { key: "riding", label: "Riding" },
    { key: "done", label: "Done" },
  ];

  if (elapsed < 0) {
    return keys.map((item) => ({ key: item.key, label: item.label, state: "todo" as const }));
  }

  // Prefer live ride status once the scripted timeline catches up
  let forceKey: RideStatusKey | null = null;
  if (ride?.status === "done") forceKey = "done";
  else if (ride?.status === "en_route") forceKey = "riding";
  else if (ride?.accepted) forceKey = "on_way";
  else if (ride?.status === "assigned" || ride?.plan) forceKey = elapsed >= STATUS_MS.assigned ? "assigned" : null;

  const order = keys.map((item) => item.key);
  let current: RideStatusKey = "requested";
  for (const item of keys) {
    if (elapsed >= STATUS_MS[item.key]) current = item.key;
  }
  if (forceKey && order.indexOf(forceKey) > order.indexOf(current) && elapsed >= STATUS_MS[forceKey]) {
    current = forceKey;
  }
  if (forceKey === "done") current = "done";

  return keys.map((item) => {
    const index = order.indexOf(item.key);
    const currentIndex = order.indexOf(current);
    let state: StepState = "todo";
    if (index < currentIndex) state = "done";
    else if (index === currentIndex) state = "active";
    return { key: item.key, label: item.label, state };
  });
}

export function buildDemoState(): DemoState {
  const meta = getDemoMeta();
  // Timeline only advances after an explicit "Run scripted ride".
  const startedAt = meta.runStartedAt;
  const rideId = startedAt ? latestRideId(meta.runRideId) : null;
  const ride = rideId ? getPublicRide(rideId) : null;
  const elapsedMs = startedAt ? Math.max(0, Date.now() - Date.parse(startedAt)) : 0;
  const drivers = listDemoDrivers();
  const assigned = startedAt
    ? drivers.find((driver) => driver.id === meta.assignedDriverId) ??
      drivers.find((driver) => driver.duty === "busy") ??
      null
    : drivers.find((driver) => driver.id === meta.assignedDriverId) ?? null;
  const driverName = assigned?.name ?? "Alex";
  const intake = intakeAnswer(ride);
  const brief = dispatchBrief(ride, driverName);

  const workflows = [
    buildWorkflow({
      id: "intake",
      title: "Intake",
      labels: ["Webhook received", "Read the request", "Pick the scenic road", "Answer"],
      offsets: INTAKE_MS,
      answer: intake,
      elapsed: startedAt ? elapsedMs : -1,
      startedAt,
      rideId,
    }),
    buildWorkflow({
      id: "dispatch",
      title: "Dispatch",
      labels: [
        "Webhook received",
        "Check free drivers",
        assigned ? `Assign ${assigned.name}` : "Assign driver",
        "Answer",
      ],
      offsets: DISPATCH_MS,
      answer: brief,
      elapsed: startedAt ? elapsedMs : -1,
      startedAt,
      rideId,
    }),
  ];

  // Idle board: all todo
  if (!startedAt) {
    for (const workflow of workflows) {
      for (const step of workflow.steps) {
        step.state = "todo";
        step.at = null;
        step.scripted = false;
        if (step.id.endsWith("-3")) step.label = "Answer";
        if (step.id === "dispatch-2") step.label = "Assign driver";
      }
    }
  }

  return {
    rideId,
    rideLabel: startedAt ? rideLabel(ride) : null,
    startedAt,
    elapsedMs: startedAt ? elapsedMs : 0,
    workflows,
    rideStatus: buildRideStatus(startedAt ? elapsedMs : -1, ride),
    drivers,
    assignedDriverId: meta.assignedDriverId,
    iframeBump: meta.iframeBump,
  };
}
