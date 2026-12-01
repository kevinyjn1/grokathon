"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { TakeThisWayCard } from "@/components/driver/take-this-way";
import { TeslaRobotaxiWordmark } from "@/components/robotaxi/tesla-mark";
import {
  ROBOTAXI_COUNTDOWN_MS,
  getFleetRoute,
  robotaxiAnnounce,
  type FleetCar,
} from "@/lib/fleet-sim";

const DriverRouteMap = dynamic(
  () => import("@/components/driver/driver-route-map").then((mod) => mod.DriverRouteMap),
  {
    ssr: false,
    loading: () => <div className="h-full w-full bg-[var(--driver-surface-2)]" />,
  },
);

export function RobotaxiCoPilot({
  car,
  suggestionText,
  onAutoTake,
  onKeep,
  onChangeRoute,
  announce,
}: {
  car: FleetCar;
  suggestionText: string | null;
  onAutoTake: () => void;
  onKeep: () => void;
  onChangeRoute: () => void;
  announce: string | null;
}) {
  const route = getFleetRoute(car.routeId);
  const [remaining, setRemaining] = useState<number | null>(null);
  const takeRef = useRef(onAutoTake);
  takeRef.current = onAutoTake;

  useEffect(() => {
    if (!suggestionText) {
      setRemaining(null);
      return;
    }
    setRemaining(ROBOTAXI_COUNTDOWN_MS);
    const started = performance.now();
    let frame = 0;
    let finished = false;
    const tick = (now: number) => {
      const left = Math.max(0, ROBOTAXI_COUNTDOWN_MS - (now - started));
      setRemaining(left);
      if (left <= 0) {
        if (!finished) {
          finished = true;
          takeRef.current();
        }
        return;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [suggestionText]);

  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="robotaxi-copilot">
      <div className="flex items-center justify-between gap-3 px-4 pt-4">
        <TeslaRobotaxiWordmark compact />
        <p className="text-[13px] text-[var(--driver-text-2)]">{car.plate}</p>
      </div>
      <div className={`relative mt-3 overflow-hidden ${suggestionText ? "h-[36vh] min-h-[220px]" : "h-[52vh] min-h-[320px]"}`}>
        <DriverRouteMap line={route?.polyline ?? null} className="absolute inset-0 h-full w-full" />
        <div className="pointer-events-none absolute inset-x-0 top-0 bg-gradient-to-b from-[var(--driver-bg)] to-transparent px-4 pb-10 pt-3">
          <p className="text-[17px] font-medium">{car.routeName}</p>
          <p className="mt-1 text-[15px] text-[var(--driver-text-2)]">{car.riderPlan}</p>
        </div>
      </div>
      <div className="space-y-3 px-4 pb-6 pt-4">
        {announce ? (
          <p className="rounded-[12px] border border-[var(--driver-line)] bg-[var(--driver-surface)] px-4 py-3 text-[15px]" data-testid="robotaxi-announce">
            {announce}
          </p>
        ) : null}
        {suggestionText ? (
          <TakeThisWayCard
            suggestionText={suggestionText}
            routeName={car.routeName}
            autoCountdown={remaining}
            onTake={onAutoTake}
            onKeep={onKeep}
          />
        ) : (
          <button type="button" className="driver-cta" onClick={onChangeRoute} data-testid="change-route">
            Change route
          </button>
        )}
        {!suggestionText ? (
          <p className="text-center text-[13px] text-[var(--driver-text-3)]">
            {robotaxiAnnounce(car.routeId).replace("Your Robotaxi is taking ", "On ")}
          </p>
        ) : null}
      </div>
    </div>
  );
}
