"use client";

import type { DemoState, DemoWorkflow, DemoWorkflowStep } from "@/lib/demo/types";
import { SLOW_PICK } from "@/lib/fallback-copy";
import "./story-board.css";

function slowDetail(detail: string | null | undefined) {
  return detail === "Fallback" || detail === SLOW_PICK;
}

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
  if (mode === "builtin") return null;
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
  if (mode === "builtin") return SLOW_PICK;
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
  const mark = steps.map((step) => step.detail).find((detail) => slowDetail(detail) || detail?.startsWith("Grok ·"));
  if (slowDetail(mark)) return SLOW_PICK;
  if (mark) return mark;
  if (steps.some((step) => step.scripted)) return SLOW_PICK;
  if (steps.some((step) => step.state === "done" && !step.scripted && !step.id.endsWith("-0"))) return "Grok";
  if (steps[0]?.state === "done") return "Webhook sent. Waiting on Grok.";
  return null;
}

export function GrokPanel({
  state,
  onReset,
  resetting = false,
}: {
  state: DemoState;
  onReset?: () => void;
  resetting?: boolean;
}) {
  const intake = state.workflows.find((item) => item.id === "intake");
  const dispatch = state.workflows.find((item) => item.id === "dispatch");
  const started = Boolean(state.startedAt);
  const waiting = state.workflows.some((flow) => flow.steps.some((step) => step.state === "active"));
  const grokAnswer = state.workflows.some((flow) =>
    flow.steps.some((step) => step.state === "done" && !step.scripted && !step.id.endsWith("-0")),
  );
  const builtin = state.workflows.some((flow) => flow.steps.some((step) => step.scripted));
  const pill = !started ? null : waiting ? "Waiting on Grok" : grokAnswer ? "Grok" : builtin ? "Built-in" : null;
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
  const dispatchMark = dispatch?.steps.find((step) => slowDetail(step.detail) || step.detail?.startsWith("Grok ·"))?.detail;
  const resultNote = slowDetail(dispatchMark)
    ? SLOW_PICK
    : dispatchMark ??
      (dispatchWaiting ? "Waiting on Grok." : dispatchGrok ? "Grok" : dispatchBuiltin ? SLOW_PICK : null);

  return (
    <div className="board-grok" data-testid="grok-panel">
      <div className="board-grok-top">
        <div>
          <h2>{state.rideLabel || "Waiting for a rider"}</h2>
          <p>
            {started ? `Booked ${ago(state.startedAt)}.` : "No ride booked. Intake and dispatch wait until a rider books."}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {onReset ? (
            <button
              type="button"
              className="text-[13px] font-medium text-[#a1a1a6] underline"
              data-testid="phone-reset"
              disabled={resetting}
              onClick={onReset}
            >
              Reset
            </button>
          ) : null}
          {pill ? (
            <span className="board-pill" data-mode={waiting || grokAnswer ? "live" : "builtin"}>
              {pill}
            </span>
          ) : null}
        </div>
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
              <span>
                Workflow {flow!.id === "intake" ? "1" : "2"} · {flow!.title}
              </span>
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
                    {tag ? (
                      <span className="board-tag" data-mode={source}>
                        {tag}
                      </span>
                    ) : null}
                  </li>
                );
              })}
            </ul>
            {note ? <p className="board-note">{note}</p> : null}
          </article>
        );
      })}
    </div>
  );
}
