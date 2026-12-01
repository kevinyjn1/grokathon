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
  if (metaRideId) {
    const hit = getDb().prepare("SELECT id FROM rides WHERE id = ?").get(metaRideId) as { id?: string } | undefined;
    if (hit?.id) return hit.id;
  }
  const row = getDb().prepare("SELECT id FROM rides ORDER BY created_at DESC LIMIT 1").get() as { id?: string } | undefined;
  return row?.id ?? null;
}

type ActivityRow = ReturnType<typeof listActivityRows>[number];

function activityFor(rideId: string | null): ActivityRow[] {
  if (!rideId) return [];
  return listActivityRows(200).filter((row) => row.rideId === rideId);
}

/** Newest matching webhook. A 2xx delivery is the only success. Titles never include the URL. */
function webhookDelivery(rows: ActivityRow[], label: "Intake" | "Dispatch") {
  const row = rows.find((item) => item.kind === "webhook" && item.title.startsWith(`${label} webhook`));
  if (!row) return { ok: false, failed: false, at: null as string | null };
  const match = /delivered \((\d+)\)/.exec(row.title);
  const status = match ? Number(match[1]) : null;
  const ok = status != null && status >= 200 && status < 300;
  return { ok, failed: !ok, at: ok ? row.createdAt : null };
}

function clip(text: string) {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= 110) return clean;
  return `${clean.slice(0, 109)}…`;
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
  const fallback = input.rows.some((row) => row.kind === "system" && row.title.startsWith("Fallback intake"));
  const asked = input.rows.find((row) => row.kind === "agent" && row.title.startsWith("Grok asked"));
  const replied = input.rows.find((row) => row.kind === "agent" && row.title.startsWith("Grok replied"));
  const filed = input.rows.find((row) => row.kind === "agent" && row.title.startsWith("Filed "));
  const heard = Boolean(asked || replied || filed);
  const fromGrok = heard && !fallback;
  const roadKnown = Boolean(input.ride?.scenic?.title || input.ride?.plan?.routeId);
  const filedLine = filed ? filed.title.split(" · ").slice(1).join(" · ") : "";
  const answerText = filed ? (roadKnown ? intakeAnswer(input.ride) : filedLine) : null;
  const waiting = webhook.ok && !heard;
  const heardAt = (filed ?? replied ?? asked)?.createdAt ?? null;

  const steps: DemoWorkflowStep[] = [
    {
      id: "intake-0",
      label: labels[0]!,
      detail: webhook.failed ? "failed" : null,
      state: webhook.ok ? "done" : "todo",
      at: webhook.at,
      scripted: false,
    },
    {
      id: "intake-1",
      label: labels[1]!,
      detail: null,
      state: heard ? "done" : waiting ? "active" : "todo",
      at: heard ? heardAt : null,
      scripted: Boolean(heard && !fromGrok),
    },
    {
      id: "intake-2",
      label: labels[2]!,
      detail: null,
      state: filed ? "done" : "todo",
      at: filed ? filed.createdAt : null,
      scripted: Boolean(filed && !fromGrok),
    },
    {
      id: "intake-3",
      label: answerText ? `Answer: "${clip(answerText)}"` : "Answer",
      detail: null,
      state: filed ? "done" : "todo",
      at: filed ? filed.createdAt : null,
      scripted: Boolean(filed && !fromGrok),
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
  const fallback = input.rows.some((row) => row.kind === "system" && row.title.startsWith("Fallback dispatch"));
  const planRow = input.rows.find(
    (row) =>
      row.kind === "agent" &&
      (row.title.startsWith("Plan for ") || row.title.startsWith("Waiting for a free driver")),
  );
  const fromGrok = Boolean(planRow) && !fallback;
  const builtin = Boolean(input.ride?.plan || input.ride?.fare || input.ride?.scenic) && !fromGrok;
  const settled = fromGrok || Boolean(planRow && fallback) || builtin;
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
      scripted: false,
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
      detail: null,
      state: settled && hasDriver ? "done" : "todo",
      at: settled && hasDriver ? at : null,
      scripted: Boolean(settled && hasDriver && !fromGrok),
    },
    {
      id: "dispatch-3",
      label: answerText && settled ? `Answer: "${clip(answerText)}"` : "Answer",
      detail: input.fare,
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
  const polyline = (chosen?.coordinates ?? river?.coordinates ?? ride.scenic?.polyline ?? []) as [number, number][];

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
  };
}
