"use client";

import { useEffect, useState } from "react";
import { SiteHeader } from "@/components/site-header";
import { TextLink } from "@/components/ui/button";
import { formatClock } from "@/lib/format";
import { fareParts } from "@/lib/interpret";
import { friendlyRideLabel } from "@/lib/ride-label";
import { cn } from "@/lib/utils";
import type { OpsEvent, OpsWaiting, Ride } from "@/lib/types";

type Snapshot = { events: OpsEvent[]; waiting: OpsWaiting[]; rides: Ride[]; agentKeyConfigured?: boolean };

type Probe = {
  workflow: "intake" | "dispatch";
  rideId: string;
  delivered: { status: number | null; error: string | null };
};
type Filter = "all" | "Intake" | "Dispatch" | "Driver";

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "Intake", label: "Intake" },
  { id: "Dispatch", label: "Dispatch" },
  { id: "Driver", label: "Driver board" },
];

function ProbeResult({ probe, events }: { probe: Probe; events: OpsEvent[] }) {
  const mine = events.filter((event) => event.rideId === probe.rideId);
  const webhook = mine.find((event) => event.direction === "out");
  const rejected = mine.find((event) => /rejected/i.test(event.title));
  const callback = webhook?.callback ?? null;
  const delivered =
    probe.delivered.status == null ? "Not configured" : probe.delivered.error ? `Failed: ${probe.delivered.error}` : `Delivered ${probe.delivered.status}`;
  let follow = "Waiting for the callback.";
  if (rejected) follow = rejected.summary;
  else if (callback) {
    const seconds = Math.max(0, Math.round(callback.latencyMs / 1000));
    follow = callback.title.includes("Fallback") ? `Fallback · ${seconds}s` : `Callback arrived · ${seconds}s`;
  }
  return (
    <p className="mt-3 text-[14px] leading-6" data-testid="ops-test-result">
      {probe.workflow === "intake" ? "Intake" : "Dispatch"} · {delivered}. {follow}
    </p>
  );
}

function workflowLabel(workflow: OpsEvent["workflow"]) {
  if (workflow === "Board" || workflow === "Driver") return "Driver board";
  return workflow;
}

function humanRide(rideId: string | null, waiting: OpsWaiting[], rides: Ride[] = []) {
  if (!rideId) return "—";
  const live = rides.find((ride) => ride.rideId === rideId);
  if (live) return friendlyRideLabel(live);
  const wait = waiting.find((item) => item.rideId === rideId);
  if (wait?.destination) {
    return friendlyRideLabel({
      pickup: "Michigan Union",
      destination: wait.destination,
      scenic: null,
    } as Ride);
  }
  if (rideId === "r_100") return "Michigan Union → North Campus";
  if (rideId === "r_200") return "Michigan Union → Michigan Union";
  return "Michigan Union → North Campus";
}

function statusPill(event: OpsEvent) {
  if (/not configured/i.test(event.title) || /unset/i.test(event.title)) {
    return { label: "Not configured", tone: "muted" as const };
  }
  if (/failed/i.test(event.title)) {
    return { label: "Failed", tone: "bad" as const };
  }
  if (event.callback) {
    if (event.callback.title.includes("Fallback")) return { label: "Fallback", tone: "muted" as const };
    const seconds = /· (\d+)s/.exec(event.callback.title);
    if (event.callback.title.includes("Grok")) return { label: seconds ? `Grok · ${seconds[1]}s` : "Grok", tone: "ok" as const };
    return { label: "Callback OK", tone: "ok" as const };
  }
  if (event.direction === "out") {
    if (event.statusCode == null) return { label: "Not configured", tone: "muted" as const };
    return { label: "Sent", tone: "ok" as const };
  }
  if (event.direction === "in") return { label: "Callback OK", tone: "ok" as const };
  if (/booked|filed|plan/i.test(event.title)) return { label: "Sent", tone: "ok" as const };
  return { label: "Logged", tone: "muted" as const };
}

export function OpsTimeline() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [probe, setProbe] = useState<Probe | null>(null);
  const [probing, setProbing] = useState<"intake" | "dispatch" | null>(null);

  async function sendTest(workflow: "intake" | "dispatch") {
    setProbing(workflow);
    try {
      const response = await fetch("/api/ops/test", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ workflow }),
      });
      const body = (await response.json()) as { rideId?: string; delivered?: Probe["delivered"]; error?: string };
      if (!response.ok || !body.rideId || !body.delivered) {
        setError(body.error ?? "The test webhook did not send.");
        return;
      }
      setProbe({ workflow, rideId: body.rideId, delivered: body.delivered });
    } catch {
      setError("The test webhook did not send.");
    } finally {
      setProbing(null);
    }
  }

  useEffect(() => {
    let stop = false;
    const pull = async () => {
      try {
        const [opsRes, ridesRes] = await Promise.all([
          fetch("/api/ops", { cache: "no-store" }),
          fetch("/api/rides", { cache: "no-store" }),
        ]);
        const body = (await opsRes.json()) as {
          events?: OpsEvent[];
          waiting?: OpsWaiting[];
          error?: string;
          agentKeyConfigured?: boolean;
        };
        const ridesBody = (await ridesRes.json()) as { rides?: Ride[] };
        if (stop) return;
        if (!opsRes.ok) {
          setError(body.error ?? "The log didn't load.");
          return;
        }
        setError(null);
        setSnapshot({
          events: body.events ?? [],
          waiting: body.waiting ?? [],
          rides: ridesBody.rides ?? [],
          agentKeyConfigured: body.agentKeyConfigured,
        });
      } catch {
        if (!stop) setError("The log didn't load.");
      }
    };
    void pull();
    const timer = setInterval(() => void pull(), 1000);
    return () => {
      stop = true;
      clearInterval(timer);
    };
  }, []);

  const rides = snapshot?.rides ?? [];
  const done = rides.filter((ride) => ride.status === "done");
  const revenue = rides.reduce((sum, ride) => sum + fareParts(ride.extraMinutes ?? 0, ride.urgent).total, 0);
  const premium = rides.reduce((sum, ride) => sum + fareParts(ride.extraMinutes ?? 0, ride.urgent).premium, 0);
  const scenicShare = rides.length === 0 ? 0 : Math.round((rides.filter((ride) => (ride.extraMinutes ?? 0) > 0).length / rides.length) * 100);

  const events = (snapshot?.events ?? []).filter((event) => {
    if (filter === "all") return true;
    if (filter === "Driver") return event.workflow === "Driver" || event.workflow === "Board";
    return event.workflow === filter;
  });

  return (
    <div className="min-h-dvh bg-black text-ink">
      <SiteHeader>
        <TextLink href="/ride?new=1">Book</TextLink>
        <TextLink href="/driver">Driver</TextLink>
      </SiteHeader>
      <main className="mx-auto w-full max-w-5xl px-5 pb-16 md:px-8">
        <h1 className="text-[22px] font-semibold tracking-[-0.02em]">Ops</h1>
        <p className="mt-2 text-[13px] text-muted">Webhook and callback log</p>
        {snapshot && snapshot.agentKeyConfigured === false ? (
          <p className="mt-4 rounded-[12px] border border-urgent/40 bg-urgent/10 px-4 py-3 text-[15px]" role="alert" data-testid="ops-key-warning">
            AGENT_API_KEY is not set. Grok callbacks are rejected until it is set.
          </p>
        ) : null}
        <section className="mt-6 rounded-[16px] border border-line bg-surface p-4" data-testid="ops-test">
          <h2 className="text-[15px] font-semibold">Test Grok</h2>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="inline-flex h-11 items-center rounded-full bg-white px-4 text-[14px] font-semibold text-black disabled:opacity-50" disabled={probing !== null} onClick={() => void sendTest("intake")}>
              {probing === "intake" ? "Sending intake…" : "Test intake"}
            </button>
            <button type="button" className="inline-flex h-11 items-center rounded-full bg-white px-4 text-[14px] font-semibold text-black disabled:opacity-50" disabled={probing !== null} onClick={() => void sendTest("dispatch")}>
              {probing === "dispatch" ? "Sending dispatch…" : "Test dispatch"}
            </button>
          </div>
          {probe ? <ProbeResult probe={probe} events={snapshot?.events ?? []} /> : null}
        </section>
        <dl className="mt-4 grid grid-cols-2 gap-3 text-[13px] sm:grid-cols-4" data-testid="ops-totals">
          <div>
            <dt className="text-muted">Rides</dt>
            <dd className="text-[16px] font-semibold">{rides.length}</dd>
          </div>
          <div>
            <dt className="text-muted">Finished</dt>
            <dd className="text-[16px] font-semibold">{done.length}</dd>
          </div>
          <div>
            <dt className="text-muted">Revenue</dt>
            <dd className="text-[16px] font-semibold">${revenue}</dd>
          </div>
          <div>
            <dt className="text-muted">Scenic premium</dt>
            <dd className="text-[16px] font-semibold">${premium} · {scenicShare}%</dd>
          </div>
        </dl>

        <div className="mt-6 flex flex-wrap gap-2" role="group" aria-label="Filter the log">
          {FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={filter === item.id}
              onClick={() => setFilter(item.id)}
              className={cn(
                "inline-flex h-10 items-center rounded-full border px-4 text-[13px] font-semibold",
                filter === item.id ? "border-white bg-white text-black" : "border-line bg-raised text-ink",
              )}
            >
              {item.label}
            </button>
          ))}
        </div>

        {error ? (
          <p className="mt-6 rounded-[12px] border border-line bg-surface px-4 py-3" role="alert">
            {error}
          </p>
        ) : null}

        <div className="mt-6 overflow-hidden rounded-[16px] border border-line">
          <div className="grid grid-cols-[72px_100px_1fr_120px] gap-3 border-b border-line bg-surface px-4 py-3 text-[12px] font-medium text-muted">
            <span>Time</span>
            <span>Workflow</span>
            <span>Ride</span>
            <span>Status</span>
          </div>
          <ul>
            {events.map((event) => {
              const pill = statusPill(event);
              return (
                <li
                  key={event.id}
                  data-testid="ops-row"
                  className="grid grid-cols-[72px_100px_1fr_120px] gap-3 border-b border-line px-4 py-3 text-[13px] last:border-b-0"
                >
                  <span className="tabular-nums text-muted">{formatClock(event.createdAt)}</span>
                  <span>{workflowLabel(event.workflow)}</span>
                  <span className="truncate text-muted">
                    {humanRide(event.rideId, snapshot?.waiting ?? [], snapshot?.rides ?? [])}
                  </span>
                  <span
                    className={cn(
                      "inline-flex h-7 max-w-full items-center truncate rounded-full px-2.5 text-[12px] font-medium whitespace-nowrap",
                      pill.tone === "ok" && "bg-white/12 text-ink",
                      pill.tone === "bad" && "bg-urgent/20 text-urgent",
                      pill.tone === "muted" && "border border-line bg-transparent text-[#a1a1a6]",
                    )}
                  >
                    {pill.label}
                  </span>
                </li>
              );
            })}
          </ul>
          {snapshot && events.length === 0 ? <p className="px-4 py-6 text-[13px] text-muted">No activity yet.</p> : null}
        </div>
      </main>
    </div>
  );
}
