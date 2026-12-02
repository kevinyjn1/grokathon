"use client";

import { useEffect, useState } from "react";
import { BookingSheet } from "@/components/booking/booking-sheet";
import { GrokPanel } from "@/components/board/grok-panel";
import { useDemoState } from "@/components/board/use-demo-state";
import { DriverConsole } from "@/components/driver/driver-console";
import { RideScreen } from "@/components/ride/ride-screen";
import { cn } from "@/lib/utils";

type Tab = "rider" | "grok" | "driver";

const TABS: { id: Tab; label: string }[] = [
  { id: "rider", label: "Rider" },
  { id: "grok", label: "Grok" },
  { id: "driver", label: "Driver" },
];

export function PhoneDemo() {
  const { state, ready, busy, reset } = useDemoState();
  const [tab, setTab] = useState<Tab>("rider");
  const [confirmedId, setConfirmedId] = useState<string | null>(null);
  const [generation, setGeneration] = useState(0);
  const [dots, setDots] = useState({ grok: false, driver: false });
  const [seen, setSeen] = useState({ grok: "", driver: "", primed: false });

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const root = document.documentElement;
    let frame = 0;
    const sync = () => {
      root.style.setProperty("--vvh", `${Math.round(viewport.height)}px`);
      root.style.setProperty("--vv-top", `${Math.round(viewport.offsetTop)}px`);
      if (viewport.offsetTop > 0 || window.innerHeight - viewport.height > 80) window.scrollTo(0, 0);
    };
    const onChange = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(sync);
    };
    sync();
    viewport.addEventListener("resize", onChange);
    viewport.addEventListener("scroll", onChange);
    return () => {
      window.cancelAnimationFrame(frame);
      viewport.removeEventListener("resize", onChange);
      viewport.removeEventListener("scroll", onChange);
      root.style.removeProperty("--vvh");
      root.style.removeProperty("--vv-top");
    };
  }, []);

  const grokKey = state.workflows
    .map((flow) => flow.steps.map((step) => `${step.state}:${step.scripted}:${step.detail ?? ""}`).join("|"))
    .join("||");
  const driverKey = `${state.assignedDriverId ?? ""}:${state.ridePhase ?? ""}`;
  if (ready && !seen.primed) {
    setSeen({ grok: grokKey, driver: driverKey, primed: true });
  } else if (ready && (grokKey !== seen.grok || driverKey !== seen.driver)) {
    const grokChanged = grokKey !== seen.grok;
    const driverChanged = driverKey !== seen.driver;
    setSeen({ grok: grokKey, driver: driverKey, primed: true });
    const nextDots = {
      grok: dots.grok || (grokChanged && tab !== "grok"),
      driver:
        dots.driver ||
        (driverChanged && tab !== "driver" && Boolean(state.ridePhase) && state.ridePhase !== "requested"),
    };
    if (nextDots.grok !== dots.grok || nextDots.driver !== dots.driver) setDots(nextDots);
  }

  const rideId = confirmedId || (state.rideId && !state.riderBooking ? state.rideId : null);

  function openTab(next: Tab) {
    setTab(next);
    if (next === "grok" || next === "driver") setDots((current) => ({ ...current, [next]: false }));
  }

  async function clearDemo() {
    await reset();
    setConfirmedId(null);
    setSeen({ grok: "", driver: "", primed: false });
    setGeneration((value) => value + 1);
    setDots({ grok: false, driver: false });
  }

  const driverRideId = state.rideId && state.ridePhase && state.ridePhase !== "requested" ? state.rideId : rideId;

  return (
    <div
      className="phone-shell fixed inset-x-0 flex flex-col bg-black text-white"
      style={{ top: "var(--vv-top, 0px)", height: "var(--vvh, 100dvh)" }}
      data-testid="phone-demo"
    >
      <div className="relative min-h-0 flex-1">
        {!ready ? (
          <p className="flex h-full items-center justify-center text-[16px] text-[#a1a1a6]">Loading</p>
        ) : (
          <>
            <div className={cn("phone-pane absolute inset-0", tab !== "rider" && "invisible pointer-events-none")} aria-hidden={tab !== "rider"}>
              <div className={cn("absolute inset-0", rideId && "invisible pointer-events-none")}>
                <BookingSheet key={generation} embed onBooked={setConfirmedId} />
              </div>
              {rideId ? (
                <div className="phone-pane absolute inset-0">
                  <RideScreen rideId={rideId} embed />
                </div>
              ) : null}
            </div>
            <div
              className={cn("phone-grok absolute inset-0", tab !== "grok" && "invisible pointer-events-none")}
              aria-hidden={tab !== "grok"}
            >
              <GrokPanel state={state} onReset={() => void clearDemo()} resetting={busy !== null} />
            </div>
            <div className={cn("phone-pane absolute inset-0", tab !== "driver" && "invisible pointer-events-none")} aria-hidden={tab !== "driver"}>
              <DriverConsole embed rideId={driverRideId} />
            </div>
          </>
        )}
      </div>
      <nav
        className="relative z-40 flex shrink-0 border-t border-white/10 bg-black pb-[env(safe-area-inset-bottom)]"
        aria-label="Phone demo"
        data-testid="phone-tabs"
      >
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            data-testid={`phone-tab-${item.id}`}
            data-active={tab === item.id ? "1" : "0"}
            className={cn(
              "relative min-h-[49px] flex-1 text-[16px] font-medium",
              tab === item.id ? "text-white" : "text-[#a1a1a6]",
            )}
            onClick={() => openTab(item.id)}
          >
            {item.label}
            {item.id !== "rider" && dots[item.id] ? (
              <span className="absolute top-2 right-[30%] h-1.5 w-1.5 rounded-full bg-[#f5b544]" data-testid={`phone-dot-${item.id}`} />
            ) : null}
          </button>
        ))}
      </nav>
    </div>
  );
}
