"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useTransition, type FormEvent } from "react";
import { PhoneFrame } from "@/components/demo/phone-frame";
import type { DemoState, DemoWorkflow, DemoWorkflowStep, DriverDuty } from "@/lib/demo/types";
import { minutesAsDriverMoves, pickupEtaLabel } from "@/lib/pickup-eta";
import "@/components/demo/demo.css";
import "./story-board.css";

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
        { id: "intake-0", label: "Intake webhook", detail: null, state: "todo", at: null, scripted: false },
        { id: "intake-1", label: "Read the request", detail: null, state: "todo", at: null, scripted: false },
        { id: "intake-2", label: "Pick the scenic road", detail: null, state: "todo", at: null, scripted: false },
        { id: "intake-3", label: "Answer", detail: null, state: "todo", at: null, scripted: false },
      ],
    },
    {
      id: "dispatch",
      title: "Dispatch",
      steps: [
        { id: "dispatch-0", label: "Dispatch webhook", detail: null, state: "todo", at: null, scripted: false },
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
    { key: "done", label: "Done", state: "todo" },
  ],
  drivers: [
    { id: "alex", name: "Alex", car: "Model Y", duty: "free" },
    { id: "sam", name: "Sam", car: "Model 3", duty: "free" },
    { id: "priya", name: "Priya", car: "Model Y", duty: "off" },
  ],
  assignedDriverId: null,
  iframeBump: 0,
  reasoning: null,
  ridePhase: null,
  riderBooking: false,
  pickupMinutes: null,
  pickupEtaAt: null,
};

function ago(iso: string | null) {
  if (!iso) return "";
  const ms = Date.now() - Date.parse(iso);
  if (!Number.isFinite(ms) || ms < 0) return "";
  const min = Math.round(ms / 60000);
  if (min < 1) return "just now";
  return `${min} min ago`;
}

type StepMode = "idle" | "sent" | "grok" | "builtin" | "waiting" | "failed";
type FlowMode = "idle" | "absent" | "waiting" | "grok" | "builtin" | "sent" | "failed";

function stepMode(step: DemoWorkflowStep): StepMode {
  if (step.id.endsWith("-0") && step.detail === "failed") return "failed";
  if (step.state === "todo") return "idle";
  if (step.state === "active") return "waiting";
  if (step.scripted) return "builtin";
  if (step.id.endsWith("-0") && step.state === "done") return "sent";
  if (step.state === "done") return "grok";
  return "idle";
}

function stepTag(mode: StepMode) {
  if (mode === "sent") return "Sent";
  if (mode === "failed") return "Did not succeed";
  if (mode === "waiting") return "Waiting on Grok";
  if (mode === "builtin") return "Fallback";
  if (mode === "grok") return "Grok";
  return null;
}

function flowMode(flow: DemoWorkflow, started: boolean): FlowMode {
  if (!started) return "idle";
  const steps = flow.steps;
  if (steps.some((step) => step.state === "active")) return "waiting";
  const grok = steps.some((step) => step.state === "done" && !step.scripted && !step.id.endsWith("-0"));
  if (grok && !steps.some((step) => step.scripted)) return "grok";
  if (steps.some((step) => step.scripted)) return "builtin";
  if (steps[0]?.detail === "failed") return "failed";
  if (steps[0]?.state === "done") return "sent";
  return "absent";
}

function flowStatus(mode: FlowMode) {
  if (mode === "waiting") return "Waiting on Grok";
  if (mode === "grok") return "Grok";
  if (mode === "builtin") return "Fallback";
  if (mode === "sent") return "Sent";
  if (mode === "failed") return "Did not succeed";
  if (mode === "absent") return "Not sent";
  return "Waiting";
}

function flowNote(flow: DemoWorkflow, started: boolean) {
  if (!started) return null;
  const steps = flow.steps;
  const restTodo = steps.slice(1).every((step) => step.state === "todo");
  if (steps[0]?.detail === "failed" && restTodo) return "The webhook did not succeed.";
  if (steps.every((step) => step.state === "todo")) {
    return flow.id === "intake"
      ? "Not sent on this ride. Intake runs when the rider finishes who is riding."
      : "Not sent on this ride. Dispatch runs when the rider confirms.";
  }
  if (steps.some((step) => step.state === "active")) return "Waiting on Grok.";
  const mark = steps.map((step) => step.detail).find((detail) => detail === "Fallback" || detail?.startsWith("Grok ·"));
  if (mark) return mark;
  if (steps.some((step) => step.scripted)) return "Fallback";
  if (steps.some((step) => step.state === "done" && !step.scripted && !step.id.endsWith("-0"))) return "Grok";
  if (steps[0]?.state === "done") return "Webhook sent. Waiting on Grok.";
  return null;
}

export function StoryBoard() {
  const [state, setState] = useState<DemoState>(EMPTY);
  const [, startTransition] = useTransition();
  const [busy, setBusy] = useState<"run" | "reset" | null>(null);
  const [crewName, setCrewName] = useState("");
  const [crewCar, setCrewCar] = useState("");
  const [clock, setClock] = useState(() => Date.now());
  const pollSeq = useRef(0);

  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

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
        // Keep the last frame.
      }
    };
    void pull();
    const timer = window.setInterval(() => void pull(), 1000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, []);

  async function runScripted() {
    setBusy("run");
    pollSeq.current += 1;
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
    const seq = pollSeq.current;
    try {
      const res = await fetch("/api/demo/reset", { method: "POST" });
      if (!res.ok) return;
      const json = (await res.json()) as { state?: DemoState };
      if (json.state && seq === pollSeq.current) setState(json.state);
    } finally {
      setBusy(null);
    }
  }

  async function addDriver(event: FormEvent) {
    event.preventDefault();
    const name = crewName.trim();
    const car = crewCar.trim();
    if (name.length < 2 || car.length < 2) return;
    try {
      const response = await fetch("/api/drivers", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name, car }),
      });
      const body = (await response.json()) as { drivers?: DemoState["drivers"]; error?: string };
      if (!response.ok || !body.drivers) return;
      setState((prev) => ({ ...prev, drivers: body.drivers ?? prev.drivers }));
      setCrewName("");
      setCrewCar("");
    } catch {
      // The next poll shows the crew if the add landed.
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
      // Next poll corrects.
    }
  }

  const riderSrc = useMemo(
    () =>
      state.rideId && !state.riderBooking
        ? `/ride?id=${state.rideId}&embed=1&shoot=1`
        : "/ride?new=1&embed=1&shoot=1",
    [state.rideId, state.riderBooking],
  );
  const driverSrc = useMemo(() => {
    const held = state.rideId && state.ridePhase && state.ridePhase !== "requested";
    return held ? `/driver?id=${state.rideId}&embed=1&shoot=1` : "/driver?embed=1&shoot=1";
  }, [state.rideId, state.ridePhase]);

  const intake = state.workflows.find((item) => item.id === "intake");
  const dispatch = state.workflows.find((item) => item.id === "dispatch");
  const started = Boolean(state.startedAt);
  const waiting = state.workflows.some((flow) => flow.steps.some((step) => step.state === "active"));
  const grokAnswer = state.workflows.some((flow) =>
    flow.steps.some((step) => step.state === "done" && !step.scripted && !step.id.endsWith("-0")),
  );
  const builtin = state.workflows.some((flow) => flow.steps.some((step) => step.scripted));
  const pill = !started ? null : waiting ? "Waiting on Grok" : grokAnswer ? "Grok" : builtin ? "Fallback" : null;
  const status = state.rideStatus.filter((item) =>
    ["requested", "assigned", "on_way", "riding", "done"].includes(item.key),
  );
  const destination = state.rideLabel?.split("→").pop()?.trim() || state.reasoning?.why || "No ride yet";
  const fareDetail = dispatch?.steps.map((step) => step.detail).find((detail) => detail?.startsWith("$")) ?? null;
  const fare = fareDetail?.startsWith("$") ? fareDetail : null;
  const selectedRoad = state.reasoning?.options.find((option) => option.selected) ?? null;
  const road = selectedRoad ? `${selectedRoad.label}${selectedRoad.detail ? ` · ${selectedRoad.detail}` : ""}` : "—";
  const driverName =
    !started || state.ridePhase === "requested" || !state.assignedDriverId
      ? "Waiting for a free driver"
      : state.drivers.find((driver) => driver.id === state.assignedDriverId)?.name ?? "Waiting for a free driver";
  const dispatchGrok = Boolean(
    dispatch?.steps.some((step) => step.state === "done" && !step.scripted && !step.id.endsWith("-0")),
  );
  const dispatchBuiltin = Boolean(dispatch?.steps.some((step) => step.scripted));
  const dispatchWaiting = Boolean(dispatch?.steps.some((step) => step.state === "active"));
  const showPickup = state.ridePhase === "assigned" || state.ridePhase === "on_way";
  const pickupLeft =
    showPickup && state.pickupMinutes != null && state.pickupEtaAt
      ? minutesAsDriverMoves(state.pickupMinutes, state.pickupEtaAt, clock)
      : null;
  const pickupCopy = showPickup ? pickupEtaLabel(pickupLeft) : null;
  const resultNote = dispatch?.steps.find((step) => step.detail === "Fallback" || step.detail?.startsWith("Grok ·"))?.detail
    ?? (dispatchWaiting ? "Waiting on Grok." : dispatchGrok ? "Grok" : dispatchBuiltin ? "Fallback" : null);

  return (
    <div className="board">
      <header className="board-header">
        <div className="board-brand">
          <h1>The Long Way</h1>
          <p>Campus rides from Ross. The scenic drive when you have the minutes.</p>
        </div>
        <div className="board-actions">
          <Link className="board-btn board-btn-ghost" href="/">
            Home
          </Link>
          <button type="button" className="board-btn board-btn-ghost" data-testid="demo-reset" disabled={busy !== null} onClick={() => void resetDemo()}>
            Reset
          </button>
          <button type="button" className="board-btn board-btn-solid" data-testid="demo-run" disabled={busy !== null} onClick={() => void runScripted()}>
            {busy === "run" ? "Running…" : "Run a ride"}
          </button>
        </div>
      </header>

      <div className="board-grid">
        <section className="board-phone-col" aria-label="Customer app">
          <p className="board-col-label">
            Customer app
            <span>the rider&apos;s phone</span>
          </p>
          <div className="demo-phone-wrap">
            <PhoneFrame src={riderSrc} testId="demo-rider-frame" bump={state.iframeBump} />
          </div>
          <div className="board-status" data-testid="demo-ride-status">
            {status.map((item) => (
              <span key={item.key} data-state={item.state}>
                {item.label}
              </span>
            ))}
          </div>
        </section>

        <section aria-label="Grok Bot">
          <p className="board-col-label">
            Grok Bot
            <span>the office manager, between the two apps</span>
          </p>
          <div className="board-grok">
            <div className="board-grok-top">
              <div>
                <h2>{state.rideLabel || "Waiting for a rider"}</h2>
                <p>
                  {started
                    ? `Booked ${ago(state.startedAt)}.`
                    : "No ride booked. Intake and dispatch wait until a rider books."}
                </p>
              </div>
              {pill ? <span className="board-pill" data-mode={waiting || grokAnswer ? "live" : "builtin"}>{pill}</span> : null}
            </div>

            <div className="board-flow">
              <span>Rider</span>
              <i>1 · Intake</i>
              <span>Grok</span>
              <i>2 · Dispatch</i>
              <span>Driver</span>
            </div>

            {started && state.rideId ? (
              <div className="board-outcome" data-testid="demo-ride-result">
                <dl className="board-result">
                  <div>
                    <dt>Road</dt>
                    <dd>{road}</dd>
                  </div>
                  <div>
                    <dt>Driver</dt>
                    <dd>{driverName}</dd>
                  </div>
                  <div>
                    <dt>Fare</dt>
                    <dd>{fare ?? "—"}</dd>
                  </div>
                </dl>
                {resultNote ? (
                  <p className="board-result-note" data-mode={dispatchGrok ? "grok" : dispatchBuiltin ? "builtin" : "waiting"}>
                    {resultNote}
                  </p>
                ) : null}
              </div>
            ) : null}

            {[intake, dispatch].filter(Boolean).map((flow) => {
              const mode = flowMode(flow!, started);
              const hot = flow!.steps.some((step) => step.state === "active");
              const note = flowNote(flow!, started);
              return (
                <article className="board-card" data-hot={hot ? "1" : "0"} data-workflow={flow!.id} key={flow!.id} data-testid="demo-grok-step">
                  <div className="board-card-head">
                    <span>Workflow {flow!.id === "intake" ? "1" : "2"} · {flow!.title}</span>
                    <em data-mode={mode}>{flowStatus(mode)}</em>
                  </div>
                  <p>
                    {flow!.id === "intake"
                      ? "Grok reads the mood and who the rider is, then picks the road."
                      : "After the road is chosen, Grok assigns a free driver."}
                  </p>
                  <ul className="board-steps">
                    {flow!.steps.map((step) => {
                      const source = stepMode(step);
                      const tag = stepTag(source);
                      return (
                        <li key={step.id} data-state={step.state} data-mode={source}>
                          <span className="board-step-name">{step.label}</span>
                          {tag ? <span className="board-tag" data-mode={source}>{tag}</span> : null}
                        </li>
                      );
                    })}
                  </ul>
                  {note ? <p className="board-note">{note}</p> : null}
                </article>
              );
            })}
          </div>
        </section>

        <section className="board-crew-col" aria-label="Crew jobs">
          <p className="board-col-label">
            Crew app
            <span>jobs and drivers</span>
          </p>
          <div className="board-jobs">
            <p className="board-section-title">Jobs</p>
            <article className="board-job">
              <h3>{destination}</h3>
              {state.rideId ? (
                <span className="board-chip">
                  {state.ridePhase === "done"
                    ? "Done"
                    : state.ridePhase === "riding" || state.ridePhase === "arriving"
                      ? "On the ride"
                      : state.ridePhase === "on_way"
                        ? "Driver on the way"
                        : state.ridePhase === "assigned"
                          ? "Assigned"
                          : state.ridePhase === "requested"
                            ? "Waiting for a free driver"
                            : "Grok is choosing"}
                </span>
              ) : null}
              <p>{state.reasoning?.why || "A job shows up here when someone books."}</p>
              {pickupCopy ? (
                <p className="mt-2 text-[15px] font-medium" data-testid="pickup-eta">
                  {pickupCopy}
                </p>
              ) : null}
            </article>
            <p className="board-section-title">Drivers</p>
            {state.drivers
              .filter((driver) => !driver.robotaxi)
              .map((driver) => (
                <article className="board-driver" key={driver.id}>
                  <strong>{driver.name}</strong>
                  <p>
                    {driver.car}
                    {driver.duty === "free" ? " · Free" : driver.duty === "busy" ? " · On a ride" : " · Off"}
                  </p>
                  <div className="board-duty" data-testid="demo-driver-toggle" data-driver={driver.id}>
                    {(["free", "busy", "off"] as DriverDuty[]).map((duty) => (
                      <button key={duty} type="button" data-active={driver.duty === duty} onClick={() => void setDuty(driver.id, duty)}>
                        {duty === "free" ? "Free" : duty === "busy" ? "Busy" : "Off"}
                      </button>
                    ))}
                  </div>
                </article>
              ))}
            <form className="board-add" data-testid="board-add-driver" onSubmit={(event) => void addDriver(event)}>
              <input
                value={crewName}
                onChange={(event) => setCrewName(event.target.value)}
                placeholder="Name"
                aria-label="New driver name"
              />
              <input
                value={crewCar}
                onChange={(event) => setCrewCar(event.target.value)}
                placeholder="Car"
                aria-label="New driver car"
              />
              <button type="submit" disabled={crewName.trim().length < 2 || crewCar.trim().length < 2}>
                Add
              </button>
            </form>
          </div>
        </section>

        <section className="board-phone-col" aria-label="Driver phone">
          <p className="board-col-label">
            Driver phone
            <span>what the driver sees</span>
          </p>
          <div className="demo-phone-wrap">
            <PhoneFrame src={driverSrc} testId="demo-driver-frame" bump={state.iframeBump} />
          </div>
        </section>
      </div>
    </div>
  );
}
