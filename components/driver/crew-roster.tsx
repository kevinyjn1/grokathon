"use client";

import { useEffect, useState } from "react";
import type { DemoDriver, DriverDuty } from "@/lib/demo/types";

const CORE = new Set(["alex", "sam", "priya", "y14"]);

export function CrewRoster() {
  const [drivers, setDrivers] = useState<DemoDriver[]>([]);
  const [name, setName] = useState("");
  const [car, setCar] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let stop = false;
    const pull = async () => {
      try {
        const response = await fetch("/api/drivers", { cache: "no-store" });
        const body = (await response.json()) as { drivers?: DemoDriver[] };
        if (!stop && body.drivers) setDrivers(body.drivers);
      } catch {
        if (!stop) setError("Crew did not load.");
      }
    };
    void pull();
    const timer = setInterval(() => void pull(), 2000);
    return () => {
      stop = true;
      clearInterval(timer);
    };
  }, []);

  async function send(payload: Record<string, unknown>) {
    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/drivers", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = (await response.json()) as { drivers?: DemoDriver[]; error?: string };
      if (!response.ok || !body.drivers) {
        setError(body.error ?? "That did not save.");
        return false;
      }
      setDrivers(body.drivers);
      return true;
    } catch {
      setError("That did not save.");
      return false;
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mt-6 border-t border-[var(--driver-line)] pt-4" data-testid="crew-roster">
      <p className="text-[13px] font-medium text-[var(--driver-text-3)]">Crew</p>
      <p className="mt-1 text-[14px] leading-snug text-[var(--driver-text-2)]">
        Free drivers take the next ride. Off drivers stay out.
      </p>
      <ul className="mt-3 space-y-3">
        {drivers.map((driver) => (
          <li key={driver.id} data-testid="crew-driver" data-driver={driver.id}>
            <div className="flex items-start justify-between gap-3">
              <p className="min-w-0">
                <span className="block truncate text-[15px] font-semibold">{driver.name}</span>
                <span className="block truncate text-[13px] text-[var(--driver-text-2)]">{driver.car}</span>
              </p>
              {!CORE.has(driver.id) ? (
                <button
                  type="button"
                  className="text-[13px] font-semibold text-[var(--driver-text-2)]"
                  disabled={pending || driver.duty === "busy"}
                  onClick={() => void send({ driverId: driver.id, remove: true })}
                >
                  Remove
                </button>
              ) : null}
            </div>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {(["free", "busy", "off"] as DriverDuty[]).map((duty) => (
                <button
                  key={duty}
                  type="button"
                  data-active={driver.duty === duty}
                  disabled={pending}
                  className="h-10 rounded-full text-[13px] font-semibold"
                  style={{
                    background: driver.duty === duty ? "#fff" : "#1f1f22",
                    color: driver.duty === duty ? "#000" : "#a1a1a6",
                  }}
                  onClick={() => void send({ driverId: driver.id, duty })}
                >
                  {duty === "free" ? "Free" : duty === "busy" ? "On a ride" : "Off"}
                </button>
              ))}
            </div>
          </li>
        ))}
      </ul>
      <form
        className="mt-4 space-y-2"
        data-testid="add-driver"
        onSubmit={(event) => {
          event.preventDefault();
          const nextName = name.trim();
          const nextCar = car.trim();
          if (!nextName || !nextCar) return;
          void send({ name: nextName, car: nextCar }).then((saved) => {
            if (!saved) return;
            setName("");
            setCar("");
          });
        }}
      >
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Name"
          aria-label="Driver name"
          className="h-11 w-full rounded-full border border-[var(--driver-line)] bg-[#1f1f22] px-4 text-[16px] outline-none"
        />
        <input
          value={car}
          onChange={(event) => setCar(event.target.value)}
          placeholder="Car"
          aria-label="Car"
          className="h-11 w-full rounded-full border border-[var(--driver-line)] bg-[#1f1f22] px-4 text-[16px] outline-none"
        />
        <button type="submit" className="driver-ghost" disabled={pending || name.trim().length < 2 || car.trim().length < 2}>
          Add driver
        </button>
      </form>
      {error ? (
        <p className="mt-2 text-[13px] text-[var(--driver-text-2)]" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
