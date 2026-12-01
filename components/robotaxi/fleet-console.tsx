"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import { RobotaxiCoPilot } from "@/components/robotaxi/co-pilot";
import {
  advanceFleet,
  assignCarRoute,
  createInitialFleet,
  loadFleetRoutes,
  robotaxiAnnounce,
  statusLabel,
  type FleetCar,
} from "@/lib/fleet-sim";

const FleetMap = dynamic(() => import("@/components/robotaxi/fleet-map").then((mod) => mod.FleetMap), {
  ssr: false,
  loading: () => <div className="absolute inset-0 bg-[var(--driver-surface-2)]" />,
});

export function FleetConsole({
  liveSuggestion,
  onAcceptedSuggestion,
}: {
  liveSuggestion?: { text: string; rideId: string } | null;
  onAcceptedSuggestion?: () => void;
}) {
  const [cars, setCars] = useState<FleetCar[]>(() => createInitialFleet());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [view, setView] = useState<"fleet" | "copilot">("fleet");
  const [localSuggestion, setLocalSuggestion] = useState<string | null>(null);
  const [announce, setAnnounce] = useState<string | null>(null);
  const [handledSuggestion, setHandledSuggestion] = useState<string | null>(null);
  const routes = useMemo(() => loadFleetRoutes(), []);

  useEffect(() => {
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      setCars((current) => advanceFleet(current, dt));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  const suggestionKey = liveSuggestion ? `${liveSuggestion.rideId}:${liveSuggestion.text}` : null;
  if (suggestionKey && liveSuggestion?.text && handledSuggestion !== suggestionKey) {
    setHandledSuggestion(suggestionKey);
    setLocalSuggestion(liveSuggestion.text);
    setView("copilot");
  }

  const selected = cars.find((car) => car.id === selectedId) ?? cars[0] ?? null;

  function assignRoute(routeId: string) {
    if (!selected) return;
    setCars((current) =>
      current.map((car) => (car.id === selected.id ? assignCarRoute(car, routeId) : car)),
    );
    setAnnounce(robotaxiAnnounce(routeId));
  }

  function clearSuggestion(accepted: boolean) {
    const routeId = selected?.routeId ?? "huron-river-drive";
    if (accepted) {
      const nextId = localSuggestion?.toLowerCase().includes("light")
        ? "main-street-lights"
        : localSuggestion?.toLowerCase().includes("hill")
          ? "washtenaw-hill-burns-park"
          : "huron-river-drive";
      setCars((current) =>
        current.map((car) => (selected && car.id === selected.id ? assignCarRoute(car, nextId) : car)),
      );
      setAnnounce(robotaxiAnnounce(nextId));
      onAcceptedSuggestion?.();
    }
    setLocalSuggestion(null);
    void routeId;
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="fleet-console">
      {view === "fleet" ? (
        <>
          <div className="flex items-start justify-between gap-3 px-4 pt-4">
            <div>
              {/* Wordmark shown once in the page header; keep a short line here only. */}
              <p className="text-[17px] font-semibold">Fleet</p>
              <p className="mt-2 max-w-sm text-[15px] text-[var(--driver-text-2)]">
                No driver. Grok guides the car.
              </p>
            </div>
          </div>
          <div className="relative mx-4 mt-4 h-[42vh] min-h-[280px] overflow-hidden rounded-[12px] border border-[var(--driver-line)] bg-[var(--driver-surface)]">
            <FleetMap cars={cars} selectedId={selected?.id ?? null} onSelect={setSelectedId} className="absolute inset-0 h-full w-full" />
          </div>
          <div className="space-y-3 px-4 py-4">
            <ul className="space-y-2">
              {cars.map((car, index) => {
                const active = car.id === selected?.id;
                return (
                  <li key={car.id}>
                    <button
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSelectedId(car.id)}
                      className="flex w-full items-center justify-between gap-3 rounded-[12px] border px-4 py-3 text-left transition-[border-color,background-color] duration-180"
                      style={{
                        borderColor: active ? "var(--driver-accent, #F5B544)" : "var(--driver-line)",
                        background: active ? "var(--driver-surface-2)" : "transparent",
                      }}
                      data-testid="fleet-car"
                    >
                      <div>
                        <p className="text-[17px] font-medium">
                          {index + 1} · {car.model}
                        </p>
                        <p className="mt-1 text-[13px] text-[var(--driver-text-2)]">
                          {car.routeName} · {statusLabel(car.status)}
                        </p>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
            {selected ? (
              <div className="rounded-[12px] border border-[var(--driver-line)] bg-[var(--driver-surface)] p-4">
                <p className="text-[13px] text-[var(--driver-text-3)]">Rider plan</p>
                <p className="mt-2 text-[17px] font-medium">{selected.riderPlan}</p>
                <label className="mt-4 block text-[13px] text-[var(--driver-text-3)]" htmlFor="assign-route">
                  Assign route
                </label>
                <select
                  id="assign-route"
                  className="mt-2 min-h-12 w-full rounded-[12px] border border-[var(--driver-line)] bg-[var(--driver-surface-2)] px-3 text-[15px] text-[var(--driver-text)]"
                  value={selected.routeId}
                  onChange={(event) => assignRoute(event.target.value)}
                  data-testid="assign-route"
                >
                  {routes.map((route) => (
                    <option key={route.routeId} value={route.routeId}>
                      {route.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="driver-cta mt-4"
                  onClick={() => {
                    assignRoute(selected.routeId);
                    setView("copilot");
                  }}
                  data-testid="assign-route-cta"
                >
                  Assign route
                </button>
                <button type="button" className="driver-ghost mt-3" onClick={() => setView("copilot")} data-testid="open-copilot">
                  Open co-pilot
                </button>
              </div>
            ) : null}
            {announce ? (
              <p className="text-[15px] text-[var(--driver-text-2)]" data-testid="fleet-announce">
                {announce}
              </p>
            ) : null}
          </div>
        </>
      ) : selected ? (
        <>
          <div className="flex items-center justify-between px-4 pt-3">
            <button type="button" className="driver-text-btn" onClick={() => setView("fleet")} data-testid="back-to-fleet">
              Fleet
            </button>
          </div>
          <RobotaxiCoPilot
            car={selected}
            suggestionText={localSuggestion}
            announce={announce}
            onAutoTake={() => clearSuggestion(true)}
            onKeep={() => clearSuggestion(false)}
            onChangeRoute={() =>
              setLocalSuggestion("Rider asked for more nature along Huron River Drive.")
            }
          />
        </>
      ) : null}
    </div>
  );
}
