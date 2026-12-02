"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import type { DemoState } from "@/lib/demo/types";

export const EMPTY_DEMO: DemoState = {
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

/** Polls the demo board. Shared by the desk and the phone so both show the same Grok panel. */
export function useDemoState() {
  const [state, setState] = useState<DemoState>(EMPTY_DEMO);
  const [ready, setReady] = useState(false);
  const [, startTransition] = useTransition();
  const [busy, setBusy] = useState<"run" | "reset" | null>(null);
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
        if (alive && seq === pollSeq.current) {
          startTransition(() => setState(json));
          setReady(true);
        }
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

  async function run() {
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

  async function reset() {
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

  return { state, setState, ready, busy, clock, run, reset, pollSeq };
}
