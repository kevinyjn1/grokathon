import approved from "@/data/routes.json";
import { getDb } from "@/lib/db";
import { getDemoMeta, listDemoDrivers, releaseAssignedDriverIfDone } from "@/lib/demo/drivers";
import { dispatchBrief, intakeAnswer, rideLabel } from "@/lib/demo/script";
import type {
  DemoReasoning,
  DemoRideStatus,
  DemoState,
  DemoWorkflow,
  DemoWorkflowStep,
  RideStatusKey,
  StepState,
} from "@/lib/demo/types";
import { SLOW_PICK } from "@/lib/fallback-copy";
import { listActivityRows, getPublicRide } from "@/lib/store";
import type { Ride } from "@/lib/types";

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
  if (!metaRideId) return null;
  const hit = getDb().prepare("SELECT id, status, updated_at FROM rides WHERE id = ?").get(metaRideId) as
    | { id?: string; status?: string; updated_at?: string }
    | undefined;
  if (!hit?.id) return null;
  if (hit.status === "done") {
    const updated = Date.parse(hit.updated_at ?? "");
    if (!Number.isFinite(updated) || Date.now() - updated > 2 * 60 * 1000) return null;
  }
  return hit.id;
}

type ActivityRow = ReturnType<typeof listActivityRows>[number];

function activityFor(rideId: string | null): ActivityRow[] {
  if (!rideId) return [];
  return listActivityRows(200).filter((row) => row.rideId === rideId);
}

/** Newest matching webhook. A 2xx delivery is a send. An empty URL is the fallback, not a failure. */
function webhookDelivery(rows: ActivityRow[], label: "Intake" | "Dispatch") {
  const row = rows.find((item) => item.kind === "webhook" && item.title.startsWith(`${label} webhook`));
  if (!row) return { ok: false, failed: false, skipped: false, at: null as string | null };
  if (row.title.includes("not configured")) {
    return { ok: true, failed: false, skipped: true, at: row.createdAt };
  }
  const match = /delivered \((\d+)\)/.exec(row.title);
  const status = match ? Number(match[1]) : null;
  const ok = status != null && status >= 200 && status < 300;
  return { ok, failed: !ok, skipped: false, at: ok ? row.createdAt : null };
}

function rowDetail(row: ActivityRow) {
  const detail = row.detail;
  if (!detail || typeof detail !== "object") return null;
  const record = detail as { source?: unknown; latencyMs?: unknown; reason?: unknown };
  const source = record.source === "grok" || record.source === "fallback" ? record.source : null;
  const latencyMs = typeof record.latencyMs === "number" ? record.latencyMs : null;
  const reason = typeof record.reason === "string" ? record.reason : null;
  return { source, latencyMs, reason };
}

function sourceMark(source: "grok" | "fallback" | null, latencyMs: number | null) {
  if (source === "fallback") return SLOW_PICK;
  if (source === "grok") {
    const seconds = Math.max(0, Math.round((latencyMs ?? 0) / 1000));
    return `Grok · ${seconds}s`;
  }
  return null;
}

function clip(text: string) {
  return text.replace(/\s+/g, " ").trim();
}

function idleWorkflow(id: "intake" | "dispatch", title: string, labels: string[]): DemoWorkflow {
  return {
    id,
    title,
    steps: labels.map((label, index) => ({
      id: `${id}-${index}`,
      label,
      detail: null,
      state: "todo" as const,
      at: null,
      scripted: false,
    })),
  };
}

function buildIntake(input: { startedAt: string | null; ride: Ride | null; rows: ActivityRow[] }): DemoWorkflow {
  const labels = ["Intake webhook", "Read the request", "Pick the scenic road", "Answer"];
  if (!input.startedAt) return idleWorkflow("intake", "Intake", labels);

  const webhook = webhookDelivery(input.rows, "Intake");
  const road = input.rows.find((row) => row.kind === "agent" && row.title.startsWith("Road for "));
  const roadDetail = road && rowDetail(road);
  const asked = input.rows.find((row) => row.kind === "agent" && row.title.startsWith("Grok asked"));
  const replied = input.rows.find((row) => row.kind === "agent" && row.title.startsWith("Grok replied"));
  const filed = input.rows.find((row) => row.kind === "agent" && row.title.startsWith("Filed "));
  const heard = Boolean(road || asked || replied || filed);
  const fromGrok = roadDetail?.source === "grok" || (heard && !road && !input.rows.some((row) => row.title.startsWith("Fallback intake")));
  const fallback = roadDetail?.source === "fallback" || (!road && input.rows.some((row) => row.kind === "system" && row.title.startsWith("Fallback intake")));
  const roadKnown = Boolean(input.ride?.scenic?.title || input.ride?.plan?.routeId);
  const filedLine = filed ? filed.title.split(" · ").slice(1).join(" · ") : "";
  const answerText = roadDetail?.reason || (roadKnown ? intakeAnswer(input.ride) : filed ? filedLine : null);
  const waiting = webhook.ok && !heard;
  const heardAt = (road ?? filed ?? replied ?? asked)?.createdAt ?? null;
  const mark = sourceMark(fromGrok && !fallback ? "grok" : fallback ? "fallback" : null, roadDetail?.latencyMs ?? null);

  const steps: DemoWorkflowStep[] = [
    {
      id: "intake-0",
      label: labels[0]!,
      detail: webhook.failed ? "failed" : null,
      state: webhook.ok ? "done" : "todo",
      at: webhook.at,
      scripted: webhook.skipped,
    },
    {
      id: "intake-1",
      label: labels[1]!,
      detail: null,
      state: heard ? "done" : waiting ? "active" : "todo",
      at: heard ? heardAt : null,
      scripted: Boolean(heard && fallback),
    },
    {
      id: "intake-2",
      label: labels[2]!,
      detail: null,
      state: heard && roadKnown ? "done" : "todo",
      at: heard && roadKnown ? heardAt : null,
      scripted: Boolean(heard && fallback),
    },
    {
      id: "intake-3",
      label: answerText ? `Answer: "${clip(answerText)}"` : "Answer",
      detail: mark,
      state: heard && answerText ? "done" : "todo",
      at: heard && answerText ? heardAt : null,
      scripted: Boolean(heard && fallback),
    },
  ];
  return { id: "intake", title: "Intake", steps };
}

function buildDispatch(input: {
  startedAt: string | null;
  ride: Ride | null;
  rows: ActivityRow[];
  fare: string | null;
}): DemoWorkflow {
  if (!input.startedAt) {
    return idleWorkflow("dispatch", "Dispatch", ["Dispatch webhook", "Check free drivers", "Assign driver", "Answer"]);
  }

  const webhook = webhookDelivery(input.rows, "Dispatch");
  const planRow = input.rows.find((row) => row.kind === "agent" && row.title.startsWith("Plan for "));
  const planDetail = planRow ? rowDetail(planRow) : null;
  const fallback =
    planDetail?.source === "fallback" || input.rows.some((row) => row.kind === "system" && row.title.startsWith("Fallback dispatch"));
  const fromGrok = planDetail?.source === "grok" || (Boolean(planRow) && !fallback && !planDetail?.source);
  const builtin = Boolean(input.ride?.plan?.driverName) && !fromGrok && !planRow;
  const settled = fromGrok || Boolean(planRow && fallback) || builtin;
  const mark = sourceMark(fromGrok ? "grok" : fallback ? "fallback" : null, planDetail?.latencyMs ?? null);
  const waiting = webhook.ok && !settled;
  const planDriver = input.ride?.plan?.driverName?.trim() ?? "";
  const hasDriver = planDriver.length > 0;
  const brief = input.ride?.plan?.brief?.trim() || null;
  const answerText = hasDriver
    ? brief || (settled ? dispatchBrief(input.ride, planDriver) : null)
    : settled
      ? "Waiting for a free driver."
      : null;
  const at = planRow?.createdAt ?? (builtin ? input.startedAt : null);
  const assignLabel = hasDriver ? `Assign ${planDriver}` : settled || waiting ? "Waiting for a free driver" : "Assign driver";

  const steps: DemoWorkflowStep[] = [
    {
      id: "dispatch-0",
      label: "Dispatch webhook",
      detail: webhook.failed ? "failed" : null,
      state: webhook.ok ? "done" : "todo",
      at: webhook.at,
      scripted: webhook.skipped,
    },
    {
      id: "dispatch-1",
      label: "Check free drivers",
      detail: null,
      state: settled ? "done" : waiting ? "active" : "todo",
      at: settled ? at : null,
      scripted: Boolean(settled && !fromGrok),
    },
    {
      id: "dispatch-2",
      label: assignLabel,
      detail: input.fare,
      state: settled && hasDriver ? "done" : "todo",
      at: settled && hasDriver ? at : null,
      scripted: Boolean(settled && hasDriver && !fromGrok),
    },
    {
      id: "dispatch-3",
      label: answerText && settled ? `Answer: "${clip(answerText)}"` : "Answer",
      detail: mark,
      state: answerText && settled ? "done" : "todo",
      at: answerText && settled ? at : null,
      scripted: Boolean(answerText && settled && !fromGrok),
    },
  ];
  return { id: "dispatch", title: "Dispatch", steps };
}

/** Mirror the live ride row. Never advance on the wall clock alone. */
function phaseFromRide(ride: Ride | null): RideStatusKey | null {
  if (!ride) return null;
  if (ride.status === "awaiting_road") return "choosing";
  if (ride.status === "done") return "done";
  if (ride.status === "en_route") {
    const started = Date.parse(ride.updatedAt);
    const age = Number.isFinite(started) ? Date.now() - started : 0;
    // Short dwell on Riding, then Arriving, so Auto-play can walk ~3s per pill.
    if (age >= 2500) return "arriving";
    return "riding";
  }
  if (!ride.plan?.driverName) return "requested";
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
  if (!running || !ride || ride.status === "awaiting_road") return null;
  const routes = approvedRoutes();
  const river = routes.find((route) => route.id === "huron-river-drive") ?? null;
  const arb = routes.find((route) => route.id === "arb-and-river") ?? null;
  const chosenId = ride.scenic?.routeId ?? ride.plan?.routeId ?? null;
  if (!chosenId) return null;
  const chosen = routes.find((route) => route.id === chosenId) ?? null;
  const fastestMin =
    ride.scenic?.directMinutes ??
    (ride.scenic?.scenicMinutes != null && ride.scenic?.deltaMinutes != null
      ? Math.max(1, ride.scenic.scenicMinutes - ride.scenic.deltaMinutes)
      : 11);
  const polyline = (chosen?.coordinates ?? ride.scenic?.polyline ?? []) as [number, number][];

  const known = chosenId ? routes.find((route) => route.id === chosenId) ?? null : null;
  const why = !known
    ? "Straight there when you need speed."
    : known.id === "huron-river-drive"
      ? "The river on your left for 4 minutes."
      : known.id === "main-street-lights"
        ? "Holiday lights on South Main."
        : known.id === "washtenaw-hill-burns-park"
          ? "Hill Street houses and the Rock."
          : known.id === "geddes-dixboro"
            ? "Country stretch on Dixboro."
            : "A little greener, only 4 minutes more.";

  const options: DemoReasoning["options"] = [
    { id: "fastest", label: "Fastest", detail: `${fastestMin} min`, selected: !known },
  ];
  const extras = [known, arb, river].filter((route): route is ApprovedRoute => Boolean(route));
  const seen = new Set<string>();
  for (const route of extras) {
    if (seen.has(route.id) || options.length >= 3) continue;
    seen.add(route.id);
    options.push({
      id: route.id,
      label: route.name,
      detail: `+${route.extraMinutes} min`,
      selected: known?.id === route.id,
    });
  }

  return {
    options,
    why,
    routeId: known?.id ?? chosenId ?? "arb-and-river",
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
  // Prefer the roster assignee; fall back to the ride plan name so the crew column matches the phones.
  const assigned = startedAt
    ? drivers.find((driver) => driver.id === assignedId) ??
      drivers.find((driver) => driver.id === meta.assignedDriverId) ??
      (ride?.plan?.driverName
        ? drivers.find((driver) => driver.name === ride.plan?.driverName)
        : null) ??
      null
    : drivers.find((driver) => driver.id === assignedId) ?? null;
  const rows = startedAt && rideId ? activityFor(rideId) : [];
  const workflows = [
    buildIntake({ startedAt, ride, rows }),
    buildDispatch({ startedAt, ride, rows, fare: ride?.fare ?? null }),
  ];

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
    riderBooking: ride?.status === "awaiting_road" || ride?.status === "filed",
    pickupMinutes: ride?.plan?.pickupMinutes ?? null,
    pickupEtaAt: ride?.plan?.pickupEtaAt ?? null,
  };
}
