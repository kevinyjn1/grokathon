import approved from "@/data/routes.json";
import { getDb } from "@/lib/db";
import { getDemoMeta, listDemoDrivers, releaseAssignedDriverIfDone } from "@/lib/demo/drivers";
import {
  dispatchBrief,
  intakeAnswer,
  rideLabel,
  webhooksConfigured,
} from "@/lib/demo/script";
import type {
  DemoReasoning,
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

type ApprovedRoute = {
  id: string;
  name: string;
  extraMinutes: number;
  durationMinutes?: number;
  coordinates?: [number, number][];
};

function approvedRoutes(): ApprovedRoute[] {
  return ((approved as unknown as { routes: ApprovedRoute[] }).routes ?? []) as ApprovedRoute[];
}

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
        (row.title.startsWith("Filed ") ||
          row.title.startsWith("Grok asked") ||
          row.title.startsWith("Grok replied") ||
          row.title.startsWith("Booked ")),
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
  const lastOffset = input.offsets[input.offsets.length - 1] ?? 0;
  if (input.elapsed >= lastOffset + 400) {
    for (const step of steps) {
      if (step.state !== "todo") step.state = "done";
    }
  } else {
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

/** Mirror the live ride row. Never advance on the wall clock alone. */
function phaseFromRide(ride: Ride | null): RideStatusKey | null {
  if (!ride) return null;
  if (ride.status === "done") return "done";
  if (ride.status === "en_route") {
    const started = Date.parse(ride.updatedAt);
    const age = Number.isFinite(started) ? Date.now() - started : 0;
    // Short dwell on Riding, then Arriving, so Auto-play can walk ~3s per pill.
    if (age >= 2500) return "arriving";
    return "riding";
  }
  if (ride.accepted) return "on_way";
  if (ride.status === "assigned" || ride.plan) return "assigned";
  return "requested";
}

function buildRideStatus(ride: Ride | null, running: boolean): DemoRideStatus[] {
  const keys: { key: RideStatusKey; label: string }[] = [
    { key: "requested", label: "Requested" },
    { key: "assigned", label: "Assigned" },
    { key: "on_way", label: "Driver on the way" },
    { key: "riding", label: "Riding" },
    { key: "arriving", label: "Arriving" },
    { key: "done", label: "Done" },
  ];

  if (!running || !ride) {
    return keys.map((item) => ({ key: item.key, label: item.label, state: "todo" as const }));
  }

  const current = phaseFromRide(ride) ?? "requested";
  const order = keys.map((item) => item.key);
  const currentIndex = order.indexOf(current);

  return keys.map((item) => {
    const index = order.indexOf(item.key);
    let state: StepState = "todo";
    if (index < currentIndex) state = "done";
    else if (index === currentIndex) state = "active";
    return { key: item.key, label: item.label, state };
  });
}

function buildReasoning(ride: Ride | null, running: boolean): DemoReasoning | null {
  if (!running || !ride) return null;
  const routes = approvedRoutes();
  const river = routes.find((route) => route.id === "huron-river-drive") ?? null;
  const arb = routes.find((route) => route.id === "arb-and-river") ?? null;
  const chosenId = ride.scenic?.routeId ?? ride.plan?.routeId ?? river?.id ?? null;
  const chosen = chosenId ? routes.find((route) => route.id === chosenId) : river;
  const fastestMin =
    ride.scenic?.directMinutes ??
    (ride.scenic?.scenicMinutes != null && ride.scenic?.deltaMinutes != null
      ? Math.max(1, ride.scenic.scenicMinutes - ride.scenic.deltaMinutes)
      : 11);
  const riverExtra = river?.extraMinutes ?? 17;
  const arbExtra = arb?.extraMinutes ?? 4;
  const polyline = (chosen?.coordinates ?? river?.coordinates ?? ride.scenic?.polyline ?? []) as [number, number][];

  const selectedId =
    chosenId === "arb-and-river"
      ? "arb-and-river"
      : chosenId === "fuller-direct" || chosenId === "fastest"
        ? "fastest"
        : chosenId === "huron-river-drive"
          ? "huron-river-drive"
          : "arb-and-river";

  const why =
    selectedId === "huron-river-drive"
      ? "The river on your left for 4 minutes."
      : selectedId === "fastest"
        ? "Straight there when you need speed."
        : "A little greener, only 4 minutes more.";

  return {
    options: [
      { id: "fastest", label: "Fastest", detail: `${fastestMin} min`, selected: selectedId === "fastest" },
      {
        id: "arb-and-river",
        label: arb?.name ?? "Arb & River",
        detail: `+${arbExtra} min`,
        selected: selectedId === "arb-and-river",
      },
      {
        id: "huron-river-drive",
        label: river?.name ?? "The River Road",
        detail: `+${riverExtra} min`,
        selected: selectedId === "huron-river-drive",
      },
    ],
    why,
    routeId: chosenId ?? "arb-and-river",
    polyline,
  };
}

export function buildDemoState(): DemoState {
  const meta = getDemoMeta();
  const startedAt = meta.runStartedAt;
  const rideId = startedAt ? latestRideId(meta.runRideId) : null;
  const ride = rideId ? getPublicRide(rideId) : null;
  // Finished ride frees its driver so the next run can pick a human.
  if (ride?.status === "done") releaseAssignedDriverIfDone(true);
  const elapsedMs = startedAt ? Math.max(0, Date.now() - Date.parse(startedAt)) : 0;
  const drivers = listDemoDrivers();
  const assignedId = getDemoMeta().assignedDriverId ?? meta.assignedDriverId;
  const assigned = startedAt
    ? drivers.find((driver) => driver.id === assignedId) ??
      drivers.find((driver) => driver.id === meta.assignedDriverId) ??
      (ride?.plan?.driverName
        ? drivers.find((driver) => driver.name === ride.plan?.driverName)
        : null) ??
      null
    : drivers.find((driver) => driver.id === assignedId) ?? null;
  // Prefer the roster assignee; fall back to the ride plan name so dispatch matches the phones.
  const driverName = assigned?.name ?? ride?.plan?.driverName ?? "Alex";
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

  const reasoning = buildReasoning(ride, Boolean(startedAt));

  return {
    rideId,
    rideLabel: startedAt ? rideLabel(ride) : null,
    startedAt,
    elapsedMs: startedAt ? elapsedMs : 0,
    workflows,
    rideStatus: buildRideStatus(ride, Boolean(startedAt)),
    drivers: listDemoDrivers(),
    assignedDriverId: assigned?.id ?? assignedId,
    iframeBump: getDemoMeta().iframeBump,
    reasoning,
    ridePhase: startedAt ? phaseFromRide(ride) : null,
  };
}
