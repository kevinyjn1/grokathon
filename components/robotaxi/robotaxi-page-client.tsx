"use client";

import Link from "next/link";
import { FleetConsole } from "@/components/robotaxi/fleet-console";
import "@/components/driver/driver-theme.css";

export function RobotaxiPageClient() {
  return (
    <div className="driver-shell flex min-h-dvh flex-col">
      <header className="flex items-center justify-between border-b border-[var(--driver-line)] px-4 py-3">
        <p className="text-[17px] font-medium">Tesla Robotaxi</p>
        <Link href="/driver" className="driver-text-btn">
          Driver console
        </Link>
      </header>
      <FleetConsole />
    </div>
  );
}
