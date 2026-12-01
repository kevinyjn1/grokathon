import fs from "fs";
import os from "os";
import path from "path";
import type { DemoDriver, DriverDuty } from "@/lib/demo/types";

const DEFAULT_DRIVERS: DemoDriver[] = [
  { id: "alex", name: "Alex", car: "Model Y", duty: "free" },
  { id: "sam", name: "Sam", car: "Model 3", duty: "free" },
  { id: "priya", name: "Priya", car: "Model Y", duty: "free" },
  { id: "y14", name: "Robotaxi Y-14", car: "Model Y", duty: "free", robotaxi: true },
];

type DriverFile = {
  drivers: DemoDriver[];
  assignedDriverId: string | null;
  iframeBump: number;
  runStartedAt: string | null;
  runRideId: string | null;
};

function filePath() {
  const dir = process.env.LONG_WAY_DEMO_DIR || path.join(os.tmpdir(), "long-way-demo");
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, "drivers.json");
}

function readFile(): DriverFile {
  try {
    const raw = fs.readFileSync(filePath(), "utf8");
    const parsed = JSON.parse(raw) as DriverFile;
    if (!parsed || !Array.isArray(parsed.drivers) || parsed.drivers.length === 0) {
      return { drivers: DEFAULT_DRIVERS.map((d) => ({ ...d })), assignedDriverId: null, iframeBump: 0, runStartedAt: null, runRideId: null };
    }
    const byId = new Map(parsed.drivers.map((d) => [d.id, d]));
    const drivers = DEFAULT_DRIVERS.map((base) => {
      const hit = byId.get(base.id);
      const duty = hit?.duty;
      return {
        ...base,
        duty: duty === "free" || duty === "busy" || duty === "off" ? duty : base.duty,
      };
    });
    return {
      drivers,
      assignedDriverId: typeof parsed.assignedDriverId === "string" ? parsed.assignedDriverId : null,
      iframeBump: Number.isFinite(parsed.iframeBump) ? Number(parsed.iframeBump) : 0,
      runStartedAt: typeof parsed.runStartedAt === "string" ? parsed.runStartedAt : null,
      runRideId: typeof parsed.runRideId === "string" ? parsed.runRideId : null,
    };
  } catch {
    return {
      drivers: DEFAULT_DRIVERS.map((d) => ({ ...d })),
      assignedDriverId: null,
      iframeBump: 0,
      runStartedAt: null,
      runRideId: null,
    };
  }
}

function writeFile(data: DriverFile) {
  fs.writeFileSync(filePath(), JSON.stringify(data, null, 2));
}

export function listDemoDrivers() {
  return readFile().drivers;
}

export function getDemoMeta() {
  const data = readFile();
  return {
    assignedDriverId: data.assignedDriverId,
    iframeBump: data.iframeBump,
    runStartedAt: data.runStartedAt,
    runRideId: data.runRideId,
  };
}

export function setDriverDuty(driverId: string, duty: DriverDuty) {
  const data = readFile();
  const next = data.drivers.map((driver) => (driver.id === driverId ? { ...driver, duty } : driver));
  if (!next.some((driver) => driver.id === driverId)) {
    throw new Error("Unknown driver");
  }
  writeFile({ ...data, drivers: next });
  return next;
}

/** Prefer free human drivers; skip Off. Busy is last resort only if none free. */
export function pickFreeDriver() {
  const drivers = listDemoDrivers();
  const free = drivers.filter((driver) => driver.duty === "free" && !driver.robotaxi);
  if (free[0]) return free[0];
  const freeTaxi = drivers.find((driver) => driver.duty === "free" && driver.robotaxi);
  if (freeTaxi) return freeTaxi;
  return null;
}

export function markDriverBusy(driverId: string) {
  const data = readFile();
  writeFile({
    ...data,
    drivers: data.drivers.map((driver) =>
      driver.id === driverId ? { ...driver, duty: "busy" as const } : driver,
    ),
    assignedDriverId: driverId,
  });
}

export function beginDemoRun(rideId: string, driverId: string | null) {
  const data = readFile();
  const drivers = data.drivers.map((driver) => {
    if (driverId && driver.id === driverId) return { ...driver, duty: "busy" as const };
    return driver;
  });
  writeFile({
    ...data,
    drivers,
    assignedDriverId: driverId,
    runStartedAt: new Date().toISOString(),
    runRideId: rideId,
  });
}

export function resetDemoDrivers() {
  writeFile({
    drivers: DEFAULT_DRIVERS.map((d) => ({ ...d })),
    assignedDriverId: null,
    iframeBump: readFile().iframeBump + 1,
    runStartedAt: null,
    runRideId: null,
  });
  return getDemoMeta();
}

export function bumpIframes() {
  const data = readFile();
  writeFile({ ...data, iframeBump: data.iframeBump + 1 });
  return data.iframeBump + 1;
}
