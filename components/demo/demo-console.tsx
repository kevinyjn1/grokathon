"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { PhoneFrame } from "@/components/demo/phone-frame";
import type { DemoState, DriverDuty } from "@/lib/demo/types";
import "./demo.css";

const DemoLiveMap = dynamic(() => import("@/components/demo/demo-live-map").then((mod) => mod.DemoLiveMap), {
  ssr: false,
  loading: () => <div className="demo-live-map demo-live-map-empty" />,
});

const EMPTY: DemoState = {
  rideId: null,
  rideLabel: null,
  startedAt: null,
  elapsedMs: 0,
  workflows: [
    {
      id: "intake",
      title: "Intake",
      steps: [
        { id: "intake-0", label: "Webhook received", detail: null, state: "todo", at: null, scripted: false },
        { id: "intake-1", label: "Read the request", detail: null, state: "todo", at: null, scripted: false },
        { id: "intake-2", label: "Pick the scenic road", detail: null, state: "todo", at: null, scripted: false },
        { id: "intake-3", label: "Answer", detail: null, state: "todo", at: null, scripted: false },
      ],
    },
    {
      id: "dispatch",
      title: "Dispatch",
      steps: [
        { id: "dispatch-0", label: "Webhook received", detail: null, state: "todo", at: null, scripted: false },
        { id: "dispatch-1", label: "Check free drivers", detail: null, state: "todo", at: null, scripted: false },
        { id: "dispatch-2", label: "Assign driver", detail: null, state: "todo", at: null, scripted: false },
        { id: "dispatch-3", label: "Answer", detail: null, state: "todo", at: null, scripted: false },
      ],
    },
  ],
  rideStatus: [
    { key: "requested", label: "Requested", state: "todo" },
    { key: "assigned", label: "Assigned", state: "todo" },
    { key: "on_way", label: "Driver on the way", state: "todo" },
    { key: "riding", label: "Riding", state: "todo" },
    { key: "arriving", label: "Arriving", state: "todo" },
    { key: "done", label: "Done", state: "todo" },
  ],
  drivers: [
    { id: "alex", name: "Alex", car: "Model Y", duty: "free" },
    { id: "sam", name: "Sam", car: "Model 3", duty: "free" },
    { id: "priya", name: "Priya", car: "Model Y", duty: "off" },
    { id: "y14", name: "Robotaxi Y-14", car: "Model Y", duty: "free", robotaxi: true },
  ],
  assignedDriverId: null,
  iframeBump: 0,
  reasoning: null,
  ridePhase: null,
  riderBooking: false,
  pickupMinutes: null,
  pickupEtaAt: null,
};

function formatClock(iso: string | null) {
  if (!iso) return "";
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return "";
  return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" });
}

function CheckIcon() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
      <path
        d="M2 5.2 4.1 7.2 8 2.8"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function DemoConsole() {
  const [state, setState] = useState<DemoState>(EMPTY);
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState<"run" | "reset" | null>(null);
  const [autoPlay, setAutoPlay] = useState(false);
  const pollSeq = useRef(0);
  const autoStep = useRef(0);
  const chainedRobotaxi = useRef(false);

  useEffect(() => {
    let alive = true;
    const pull = async () => {
      const seq = pollSeq.current;
      try {
        const res = await fetch("/api/demo/state", { cache: "no-store" });
        if (!res.ok) return;
        const json = (await res.json()) as DemoState;
        if (alive && seq === pollSeq.current) startTransition(() => setState(json));
      } catch {
        // Keep last good frame while the other agent reloads pages.
      }
    };
    pull();
    const timer = window.setInterval(pull, 1000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (!autoPlay || !state.rideId) return;
    const rideId = state.rideId;
    let alive = true;
    const tick = async () => {
      try {
        const res = await fetch(`/api/rides/${rideId}`, { cache: "no-store" });
        if (!res.ok || !alive) return;
        const json = (await res.json()) as {
          ride?: {
            status?: string;
            accepted?: boolean;
            scenic?: { routeId?: string | null };
            suggestions?: { id: string; status: string }[];
            plan?: { pickupArrived?: boolean; tripStarted?: boolean } | null;
          };
        };
        const ride = json.ride;
        if (!ride) return;

        if (ride.status === "done") {
          if (!chainedRobotaxi.current) {
            chainedRobotaxi.current = true;
            autoStep.current = 0;
            const next = await fetch("/api/demo/run", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ preferRobotaxi: true }),
            });
            if (next.ok) {
              const body = (await next.json()) as { state?: DemoState };
              if (body.state && alive) setState(body.state);
            }
          }
          return;
        }

        const step = autoStep.current;
        const onRiver = ride.scenic?.routeId === "huron-river-drive";
        const openSuggestion = ride.suggestions?.find((item) => item.status === "open");

        // +3s More nature → +3s Accept → +3s Take it → status walk (~3s/step).
        if (step === 0 && !onRiver) {
          await fetch(`/api/rides/${rideId}/mood`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ mood: "nature" }),
          });
          autoStep.current = 1;
          return;
        }
        if (step <= 1 && ride.status === "assigned" && !ride.accepted) {
          await fetch(`/api/rides/${rideId}`, {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ action: "accept" }),
          });
          autoStep.current = 2;
          return;
        }
        if (step <= 2 && openSuggestion) {
          await fetch(`/api/rides/${rideId}`, {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ action: "accept-change", suggestionId: openSuggestion.id }),
          });
          autoStep.current = 3;
          return;
        }
        if (ride.accepted && !ride.plan?.pickupArrived) {
          await fetch(`/api/rides/${rideId}`, {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ action: "arrived" }),
          });
          autoStep.current = Math.max(autoStep.current, 4);
          return;
        }
        if (ride.accepted && ride.plan?.pickupArrived && !ride.plan?.tripStarted) {
          await fetch(`/api/rides/${rideId}`, {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ action: "start" }),
          });
          autoStep.current = Math.max(autoStep.current, 5);
          return;
        }
        if (ride.status === "en_route" && ride.plan?.tripStarted) {
          await fetch(`/api/rides/${rideId}`, {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ action: "complete" }),
          });
          autoStep.current = Math.max(autoStep.current, 6);
        }
      } catch {
        // Next tick retries.
      }
    };
    const timer = window.setInterval(() => void tick(), 3000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [autoPlay, state.rideId]);

  async function runScripted() {
    setBusy("run");
    pollSeq.current += 1;
    autoStep.current = 0;
    chainedRobotaxi.current = false;
    const seq = pollSeq.current;
    try {
      const res = await fetch("/api/demo/run", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      });
      if (!res.ok) return;
      const json = (await res.json()) as { state?: DemoState };
      if (json.state && seq === pollSeq.current) setState(json.state);
    } finally {
      setBusy(null);
    }
  }

  async function resetDemo() {
    setBusy("reset");
    pollSeq.current += 1;
    autoStep.current = 0;
    chainedRobotaxi.current = false;
    const seq = pollSeq.current;
    try {
      const res = await fetch("/api/demo/reset", { method: "POST" });
      if (!res.ok) return;
      const json = (await res.json()) as { state?: DemoState };
      if (seq !== pollSeq.current) return;
      if (json.state) setState(json.state);
      else setState((prev) => ({ ...prev, iframeBump: prev.iframeBump + 1, startedAt: null, rideId: null }));
    } finally {
      setBusy(null);
    }
  }

  async function setDuty(driverId: string, duty: DriverDuty) {
    setState((prev) => ({
      ...prev,
      drivers: prev.drivers.map((driver) => (driver.id === driverId ? { ...driver, duty } : driver)),
    }));
    try {
      await fetch("/api/drivers", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ driverId, duty }),
      });
    } catch {
      // Optimistic UI already updated; next poll corrects.
    }
  }

  const riderSrc = useMemo(
    () => (state.rideId ? `/ride?id=${state.rideId}` : "/ride?new=1"),
    [state.rideId],
  );
  const driverSrc = useMemo(
    () => (state.rideId ? `/driver?id=${state.rideId}` : "/driver"),
    [state.rideId],
  );
  const riding = state.ridePhase === "riding" || state.ridePhase === "arriving";
  const showMap = Boolean(state.reasoning && state.reasoning.polyline.length >= 2);

  return (
    <div className="demo-root">
      <header className="demo-header">
        <Link className="demo-wordmark" href="/">
          The Long Way
        </Link>
        <div className="demo-actions">
          <label className="demo-autoplay" data-testid="demo-autoplay">
            <input
              type="checkbox"
              checked={autoPlay}
              onChange={(event) => setAutoPlay(event.target.checked)}
            />
            <span>Auto-play</span>
          </label>
          <button
            type="button"
            className="demo-btn demo-btn-secondary"
            data-testid="demo-reset"
            disabled={busy !== null}
            onClick={() => void resetDemo()}
          >
            Reset demo
          </button>
          <button
            type="button"
            className="demo-btn demo-btn-primary"
            data-testid="demo-run"
            disabled={busy !== null}
            onClick={() => void runScripted()}
          >
            {busy === "run" ? "Running…" : "Run scripted ride"}
          </button>
        </div>
      </header>

      <div className="demo-columns">
        <section className="demo-col" aria-label="Rider">
          <div className="demo-col-label">Rider</div>
          <div className="demo-phone-wrap">
            <PhoneFrame src={riderSrc} testId="demo-rider-frame" bump={state.iframeBump} />
          </div>
        </section>

        <section className="demo-col demo-col-center" aria-label="Grok Bot">
          <div className="demo-col-title">Grok Bot · Office manager</div>
          {state.rideLabel ? <div className="demo-ride-label">{state.rideLabel}</div> : null}
          <div className="demo-center">
            {state.workflows.map((workflow) => (
              <div className="demo-workflow" key={workflow.id}>
                <div className="demo-workflow-title">
                  Workflow {workflow.id === "intake" ? "1" : "2"} · {workflow.title}
                </div>
                {workflow.steps.map((step) => (
                  <div className="demo-step" key={step.id} data-testid="demo-grok-step" data-state={step.state}>
                    <div className="demo-step-mark">{step.state === "done" ? <CheckIcon /> : null}</div>
                    <div className="demo-step-body">
                      <div className="demo-step-label">{step.label}</div>
                      {step.scripted ? <div className="demo-step-meta">Scripted</div> : null}
                    </div>
                    <div className="demo-step-time">{formatClock(step.at)}</div>
                  </div>
                ))}
              </div>
            ))}

            <div className="demo-ride-status" data-testid="demo-ride-status">
              <div className="demo-ride-status-title">Ride status</div>
              <div className="demo-ride-track">
                {state.rideStatus.map((item) => (
                  <div className="demo-ride-pill" key={item.key} data-state={item.state}>
                    <span className="demo-ride-dot" />
                    {item.label}
                  </div>
                ))}
              </div>
            </div>

            {state.reasoning ? (
              <div className="demo-reasoning" data-testid="demo-reasoning">
                <div className="demo-reasoning-copy">
                  <div className="demo-reasoning-title">Grok&apos;s reasoning</div>
                  <ul className="demo-reasoning-list">
                    {state.reasoning.options.map((option) => (
                      <li key={option.id} data-selected={option.selected}>
                        <span className="demo-reasoning-check">{option.selected ? <CheckIcon /> : null}</span>
                        <span className="demo-reasoning-label">
                          {option.label}
                          <span className="demo-reasoning-detail"> · {option.detail}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                  <p className="demo-reasoning-why">{state.reasoning.why}</p>
                </div>
                {showMap ? (
                  <DemoLiveMap
                    key={state.reasoning.routeId ?? "route"}
                    polyline={state.reasoning.polyline}
                    moving={riding}
                  />
                ) : null}
              </div>
            ) : null}
          </div>
          {pending ? null : null}
        </section>

        <section className="demo-col" aria-label="Crew">
          <div className="demo-crew-top">
            <div className="demo-col-label" style={{ paddingLeft: 0, paddingRight: 0 }}>
              Crew
            </div>
            <div className="demo-roster-title">Drivers</div>
            {state.drivers.map((driver) => (
              <div className="demo-driver-row" key={driver.id}>
                <div className="demo-driver-name">
                  {driver.robotaxi ? driver.name : `${driver.name} · ${driver.car}`}
                </div>
                <div className="demo-toggle" data-testid="demo-driver-toggle" data-driver={driver.id}>
                  {(["free", "busy", "off"] as DriverDuty[]).map((duty) => (
                    <button
                      key={duty}
                      type="button"
                      data-active={driver.duty === duty}
                      onClick={() => void setDuty(driver.id, duty)}
                    >
                      {duty === "free" ? "Free" : duty === "busy" ? "Busy" : "Off"}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <div className="demo-col-label">Driver</div>
          <div className="demo-phone-wrap">
            <PhoneFrame src={driverSrc} testId="demo-driver-frame" bump={state.iframeBump} />
          </div>
        </section>
      </div>
    </div>
  );
}
