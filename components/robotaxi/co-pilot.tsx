"use client";

import dynamic from "next/dynamic";
import { useEffect, useEffectEvent, useState } from "react";
import { TakeThisWayCard } from "@/components/driver/take-this-way";
import { TeslaRobotaxiWordmark } from "@/components/robotaxi/tesla-mark";
import { ROBOTAXI_COUNTDOWN_MS, getFleetRoute, type FleetCar } from "@/lib/fleet-sim";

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
  const autoTake = useEffectEvent(onAutoTake);

  useEffect(() => {
    if (!suggestionText) return;
    const started = performance.now();
    let frame = 0;
    let finished = false;
    const tick = (now: number) => {
      const left = Math.max(0, ROBOTAXI_COUNTDOWN_MS - (now - started));
      setRemaining(left);
      if (left <= 0) {
        if (!finished) {
          finished = true;
          autoTake();
        }
        return;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [suggestionText, autoTake]);

  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="robotaxi-copilot">
      <div className="flex items-center justify-between px-4 pt-3">
        <TeslaRobotaxiWordmark compact />
        <p className="text-[13px] text-[var(--driver-text-2)]">{car.model}</p>
      </div>
      <div className="relative mx-4 mt-3 min-h-[220px] flex-1 overflow-hidden rounded-[16px] bg-[#0b0b0c]">
        <DriverRouteMap line={route?.polyline ?? null} className="absolute inset-0 h-full w-full" />
      </div>
      <div className="space-y-3 px-4 py-4">
        {announce ? (
          <p
            className="rounded-[12px] border border-[var(--driver-line)] bg-[var(--driver-surface)] px-4 py-3 text-[15px]"
            data-testid="robotaxi-announce"
          >
            {announce}
          </p>
        ) : null}
        {suggestionText ? (
          <TakeThisWayCard
            suggestionText={suggestionText}
            routeName={route?.name}
            pending={false}
            onTake={onAutoTake}
            onKeep={onKeep}
            autoCountdown={remaining}
          />
        ) : (
          <button type="button" className="driver-cta" onClick={onChangeRoute} data-testid="change-route">
            Change route
          </button>
        )}
      </div>
    </div>
  );
}
