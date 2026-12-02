"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { PhoneFrame } from "@/components/demo/phone-frame";
import { GrokPanel } from "@/components/board/grok-panel";
import { useDemoState } from "@/components/board/use-demo-state";
import type { DemoState, DriverDuty } from "@/lib/demo/types";
import { minutesAsDriverMoves, pickupEtaLabel } from "@/lib/pickup-eta";
import "@/components/demo/demo.css";
import "./story-board.css";

export function StoryBoard() {
  const { state, setState, ready, busy, clock, reset } = useDemoState();
  const [crewName, setCrewName] = useState("");
  const [crewCar, setCrewCar] = useState("");
  const [touring, setTouring] = useState(false);
  const [riderSrc, setRiderSrc] = useState("/ride?new=1&embed=1&shoot=1");
  const seededRide = useRef(false);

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

  if (touring && ready && state.rideId && !state.riderBooking) setTouring(false);

  useEffect(() => {
    if (!ready || seededRide.current || touring) return;
    seededRide.current = true;
    if (state.rideId && !state.riderBooking) {
      setRiderSrc(`/ride?id=${state.rideId}&embed=1&shoot=1`);
    }
  }, [ready, touring, state.rideId, state.riderBooking]);
  const driverSrc = useMemo(() => {
    const held = state.rideId && state.ridePhase && state.ridePhase !== "requested";
    return held ? `/driver?id=${state.rideId}&embed=1&shoot=1&auto=1` : "/driver?embed=1&shoot=1&auto=1";
  }, [state.rideId, state.ridePhase]);

  const status = state.rideStatus.filter((item) =>
    ["requested", "assigned", "on_way", "riding", "done"].includes(item.key),
  );
  const destination = state.rideLabel?.split("→").pop()?.trim() || state.reasoning?.why || "No ride yet";
  const showPickup = state.ridePhase === "assigned" || state.ridePhase === "on_way";
  const pickupLeft =
    showPickup && state.pickupMinutes != null && state.pickupEtaAt
      ? minutesAsDriverMoves(state.pickupMinutes, state.pickupEtaAt, clock)
      : null;
  const pickupCopy = showPickup ? pickupEtaLabel(pickupLeft) : null;

  if (!ready) {
    return (
      <div className="board">
        <p className="p-8 text-[16px] text-white">Loading</p>
      </div>
    );
  }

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
          <button type="button" className="board-btn board-btn-ghost" data-testid="demo-reset" disabled={busy !== null} onClick={() => void reset()}>
            Reset
          </button>
          <button
            type="button"
            className="board-btn board-btn-solid"
            data-testid="demo-run"
            disabled={busy !== null || touring}
            onClick={() => {
              seededRide.current = true;
              setRiderSrc(`/ride?new=1&embed=1&tour=1&shoot=1&run=${Date.now()}`);
              setTouring(true);
              void reset();
            }}
          >
            {touring ? "Running…" : "Run a ride"}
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
          <GrokPanel state={state} />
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
