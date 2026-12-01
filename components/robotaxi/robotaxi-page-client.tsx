"use client";

import Link from "next/link";
import { FleetConsole } from "@/components/robotaxi/fleet-console";
import { TeslaMark } from "@/components/robotaxi/tesla-mark";
import "@/components/driver/driver-theme.css";

export function RobotaxiPageClient() {
  return (
    <div className="driver-shell flex min-h-dvh flex-col">
      <header className="flex items-center justify-between border-b border-[var(--driver-line)] px-5 py-4">
        <div className="flex items-center gap-3">
          <TeslaMark className="h-8 w-8" />
          <div>
            <p className="text-[11px] font-medium tracking-[0.18em] text-[var(--driver-text-3)]">TESLA</p>
            <p className="text-[17px] font-semibold">Robotaxi</p>
          </div>
        </div>
        <Link href="/driver" className="driver-text-btn">
          Driver console
        </Link>
      </header>
      <FleetConsole />
    </div>
  );
}
