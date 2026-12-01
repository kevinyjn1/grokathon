import fs from "fs";
import os from "os";
import path from "path";
import type { DemoDriver, DriverDuty } from "@/lib/demo/types";

/** Clean presenter defaults: Priya Off, humans Free, Robotaxi Free. */
const DEFAULT_DRIVERS: DemoDriver[] = [
  { id: "alex", name: "Alex", car: "Model Y", duty: "free" },
  { id: "sam", name: "Sam", car: "Model 3", duty: "free" },
  { id: "priya", name: "Priya", car: "Model Y", duty: "off" },
  { id: "y14", name: "Robotaxi Y-14", car: "Model Y", duty: "free", robotaxi: true },
];

type DriverFile = {
  drivers: DemoDriver[];
  assignedDriverId: string | null;
  iframeBump: number;
  runStartedAt: string | null;
  runRideId: string | null;
  /** Driver ids the presenter toggled this session; run will not overwrite those duties. */
  presenterTouched: string[];
};

function filePath() {
  const dir = process.env.LONG_WAY_DEMO_DIR || path.join(os.tmpdir(), "long-way-demo");
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, "drivers.json");
}

function cleanDrivers() {
  return DEFAULT_DRIVERS.map((d) => ({ ...d }));
}

function readFile(): DriverFile {
  try {
    const raw = fs.readFileSync(filePath(), "utf8");
    const parsed = JSON.parse(raw) as DriverFile;
    if (!parsed || !Array.isArray(parsed.drivers) || parsed.drivers.length === 0) {
      return {
        drivers: cleanDrivers(),
        assignedDriverId: null,
        iframeBump: 0,
        runStartedAt: null,
        runRideId: null,
        presenterTouched: [],
      };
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
    const touched = Array.isArray(parsed.presenterTouched)
      ? parsed.presenterTouched.filter((id) => typeof id === "string")
      : [];
    return {
      drivers,
      assignedDriverId: typeof parsed.assignedDriverId === "string" ? parsed.assignedDriverId : null,
      iframeBump: Number.isFinite(parsed.iframeBump) ? parsed.iframeBump : 0,
      runStartedAt: typeof parsed.runStartedAt === "string" ? parsed.runStartedAt : null,
      runRideId: typeof parsed.runRideId === "string" ? parsed.runRideId : null,
      presenterTouched: touched,
    };
  } catch {
    return {
      drivers: cleanDrivers(),
      assignedDriverId: null,
      iframeBump: 0,
      runStartedAt: null,
      runRideId: null,
      presenterTouched: [],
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
    presenterTouched: data.presenterTouched,
  };
}

export function setDriverDuty(driverId: string, duty: DriverDuty) {
  const data = readFile();
  const next = data.drivers.map((driver) => (driver.id === driverId ? { ...driver, duty } : driver));
  if (!next.some((driver) => driver.id === driverId)) {
    throw new Error("Unknown driver");
  }
  const touched = data.presenterTouched.includes(driverId)
    ? data.presenterTouched
    : [...data.presenterTouched, driverId];
  writeFile({ ...data, drivers: next, presenterTouched: touched });
  return next;
}

/** Prefer free human drivers (Alex first); Robotaxi only when every human is Off or Busy. */
export function pickFreeDriver(preferRobotaxi = false) {
  const drivers = listDemoDrivers();
  if (preferRobotaxi) {
    const freeTaxi = drivers.find((driver) => driver.duty === "free" && driver.robotaxi);
    if (freeTaxi) return freeTaxi;
  }
  const freeHumans = drivers.filter((driver) => driver.duty === "free" && !driver.robotaxi);
  const alex = freeHumans.find((driver) => driver.id === "alex");
  if (alex) return alex;
  if (freeHumans[0]) return freeHumans[0];
  const freeTaxi = drivers.find((driver) => driver.duty === "free" && driver.robotaxi);
  if (freeTaxi) return freeTaxi;
  return null;
}

/** After the first scripted ride, free humans stay busy so the next run takes Y-14. */
export function prepareRosterForRobotaxiRun() {
  const data = readFile();
  const drivers = data.drivers.map((driver) => {
    if (driver.robotaxi) return { ...driver, duty: "free" as const };
    if (driver.id === "priya") return { ...driver, duty: "off" as const };
    return { ...driver, duty: "busy" as const };
  });
  writeFile({
    ...data,
    drivers,
    assignedDriverId: null,
    runStartedAt: null,
    runRideId: null,
  });
  return pickFreeDriver(true);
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

/**
 * Before a scripted run: restore clean roster duties except presenter toggles,
 * then return a free driver (force Alex free if nothing is available).
 */
export function prepareRosterForRun() {
  const data = readFile();
  const touched = new Set(data.presenterTouched);
  const drivers = DEFAULT_DRIVERS.map((base) => {
    if (touched.has(base.id)) {
      const current = data.drivers.find((driver) => driver.id === base.id);
      return current ? { ...current } : { ...base };
    }
    return { ...base };
  });
  writeFile({
    ...data,
    drivers,
    assignedDriverId: null,
    runStartedAt: null,
    runRideId: null,
  });

  let driver = pickFreeDriver();
  if (!driver) {
    const forced = drivers.map((item) =>
      item.id === "alex" ? { ...item, duty: "free" as const } : item,
    );
    writeFile({
      ...readFile(),
      drivers: forced,
      assignedDriverId: null,
    });
    driver = pickFreeDriver();
  }
  return driver;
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
    iframeBump: data.iframeBump + 1,
  });
}

/** When the assigned ride finishes, free that driver (keep assignedDriverId for labels). */
export function releaseAssignedDriverIfDone(done: boolean) {
  if (!done) return;
  const data = readFile();
  if (!data.assignedDriverId) return;
  const id = data.assignedDriverId;
  const current = data.drivers.find((driver) => driver.id === id);
  if (!current || current.duty !== "busy") return;
  writeFile({
    ...data,
    drivers: data.drivers.map((driver) =>
      driver.id === id ? { ...driver, duty: "free" as const } : driver,
    ),
  });
}

export function resetDemoDrivers() {
  writeFile({
    drivers: cleanDrivers(),
    assignedDriverId: null,
    iframeBump: readFile().iframeBump + 1,
    runStartedAt: null,
    runRideId: null,
    presenterTouched: [],
  });
  return getDemoMeta();
}

export function bumpIframes() {
  const data = readFile();
  writeFile({ ...data, iframeBump: data.iframeBump + 1 });
  return data.iframeBump + 1;
}
