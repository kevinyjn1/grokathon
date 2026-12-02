import fs from "fs";
import os from "os";
import path from "path";
import { CREW, CREW_DEFAULT_DUTY } from "@/lib/crew";
import type { DemoDriver, DriverDuty } from "@/lib/demo/types";

/** Clean presenter defaults: Priya Off, humans Free, Robotaxi Free. */
const DEFAULT_DRIVERS: DemoDriver[] = CREW.map((member) => ({
  id: member.id,
  name: member.name,
  car: member.car,
  duty: CREW_DEFAULT_DUTY[member.id] ?? "free",
  robotaxi: member.robotaxi === true,
}));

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

const CORE_IDS = new Set(DEFAULT_DRIVERS.map((driver) => driver.id));

function cleanDrivers() {
  return DEFAULT_DRIVERS.map((d) => ({ ...d }));
}

function dutyOf(value: unknown, fallback: DriverDuty): DriverDuty {
  return value === "free" || value === "busy" || value === "off" ? value : fallback;
}

function extraDriver(raw: DemoDriver): DemoDriver | null {
  if (!raw || typeof raw.id !== "string" || CORE_IDS.has(raw.id)) return null;
  const name = typeof raw.name === "string" ? raw.name.trim().replace(/\s+/g, " ") : "";
  const car = typeof raw.car === "string" ? raw.car.trim().replace(/\s+/g, " ") : "";
  if (name.length < 2 || name.length > 40 || car.length < 2 || car.length > 40) return null;
  return { id: raw.id, name, car, duty: dutyOf(raw.duty, "free"), robotaxi: raw.robotaxi === true };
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
    const drivers = [
      ...DEFAULT_DRIVERS.map((base) => {
        const hit = byId.get(base.id);
        return { ...base, duty: dutyOf(hit?.duty, base.duty) };
      }),
      ...parsed.drivers.map((driver) => extraDriver(driver)).filter((driver): driver is DemoDriver => driver != null),
    ];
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

function driverIdFor(name: string, taken: Set<string>) {
  const base =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 24) || "driver";
  let id = base;
  let n = 2;
  while (taken.has(id) || CORE_IDS.has(id)) {
    id = `${base}-${n}`;
    n += 1;
  }
  return id;
}

/** Add a human to the crew. They start Free and can take the next ride. */
export function addDemoDriver(input: { name: string; car: string }) {
  const name = input.name.trim().replace(/\s+/g, " ");
  const car = input.car.trim().replace(/\s+/g, " ");
  if (name.length < 2 || name.length > 40 || !/^[\p{L}][\p{L} .'’-]*$/u.test(name)) {
    throw new Error("Use a name, 2–40 letters");
  }
  if (car.length < 2 || car.length > 40 || !/^[\p{L}0-9][\p{L}0-9 .'’-]*$/u.test(car)) {
    throw new Error("Use a car, 2–40 characters");
  }
  const data = readFile();
  if (data.drivers.some((driver) => driver.name.toLowerCase() === name.toLowerCase())) {
    throw new Error("That driver is already on the crew");
  }
  const driver: DemoDriver = {
    id: driverIdFor(name, new Set(data.drivers.map((item) => item.id))),
    name,
    car,
    duty: "free",
  };
  const touched = data.presenterTouched.includes(driver.id)
    ? data.presenterTouched
    : [...data.presenterTouched, driver.id];
  writeFile({ ...data, drivers: [...data.drivers, driver], presenterTouched: touched });
  return driver;
}

/** Drop an added driver. The original crew stays. A driver on a ride stays. */
export function removeDemoDriver(driverId: string) {
  const data = readFile();
  const driver = data.drivers.find((item) => item.id === driverId);
  if (!driver) throw new Error("Unknown driver");
  if (CORE_IDS.has(driverId)) throw new Error("The original crew stays");
  if (driver.duty === "busy") throw new Error("They're on a ride");
  writeFile({
    ...data,
    drivers: data.drivers.filter((item) => item.id !== driverId),
    presenterTouched: data.presenterTouched.filter((id) => id !== driverId),
    assignedDriverId: data.assignedDriverId === driverId ? null : data.assignedDriverId,
  });
  return data.drivers.filter((item) => item.id !== driverId);
}

export function releaseDriverByName(name: string) {
  const data = readFile();
  const match = data.drivers.find((driver) => driver.name === name);
  if (!match || match.duty !== "busy") return;
  writeFile({
    ...data,
    drivers: data.drivers.map((driver) => (driver.id === match.id ? { ...driver, duty: "free" as const } : driver)),
    assignedDriverId: data.assignedDriverId === match.id ? null : data.assignedDriverId,
  });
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

/**
 * Requested crew name only if that driver is Free.
 * Otherwise the next free driver, or null. Never changes a duty to Free.
 */
export function availableDriverName(requested?: string | null) {
  const name = requested?.trim() ?? "";
  if (name) {
    const match = listDemoDrivers().find((driver) => driver.name === name && driver.duty === "free");
    if (match) return match.name;
  }
  return pickFreeDriver()?.name ?? null;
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
 * Before a scripted run: restore clean roster duties except presenter toggles.
 * If every driver is busy or off, nobody is invented.
 */
export function prepareRosterForRun() {
  const data = readFile();
  const touched = new Set(data.presenterTouched);
  const drivers = [
    ...DEFAULT_DRIVERS.map((base) => {
      if (touched.has(base.id)) {
        const current = data.drivers.find((driver) => driver.id === base.id);
        return current ? { ...current } : { ...base };
      }
      return { ...base };
    }),
    ...data.drivers.filter((driver) => !CORE_IDS.has(driver.id)),
  ];
  writeFile({
    ...data,
    drivers,
    assignedDriverId: null,
    runStartedAt: null,
    runRideId: null,
  });

  return pickFreeDriver();
}

/** Light the crew board for a booking that has not picked a driver yet. Does not reload the phones. */
export function noteLiveRide(rideId: string) {
  const data = readFile();
  if (data.runRideId === rideId && data.runStartedAt) return;
  writeFile({
    ...data,
    assignedDriverId: null,
    runStartedAt: new Date().toISOString(),
    runRideId: rideId,
  });
}

/** A real booking should light the board, not only the scripted Run button. */
export function followLiveRide(rideId: string, driverName: string | null) {
  const data = readFile();
  const match = driverName ? data.drivers.find((driver) => driver.name === driverName) ?? null : null;
  if (data.runRideId === rideId && data.runStartedAt) {
    if (!match) return;
    if (data.assignedDriverId && data.assignedDriverId !== match.id) return;
    if (match.duty === "busy" && data.assignedDriverId === match.id) return;
    writeFile({
      ...data,
      drivers: data.drivers.map((driver) =>
        driver.id === match.id ? { ...driver, duty: "busy" as const } : driver,
      ),
      assignedDriverId: match.id,
    });
    return;
  }
  // Maya/Jordan are catalog names, not this crew. Don't clear a live run to attach them.
  if (driverName && !match && data.runStartedAt) return;
  beginDemoRun(rideId, match?.id ?? null);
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
  const current = readFile();
  const extras = current.drivers
    .filter((driver) => !CORE_IDS.has(driver.id))
    .map((driver) => ({ ...driver, duty: "free" as const }));
  writeFile({
    drivers: [...cleanDrivers(), ...extras],
    assignedDriverId: null,
    iframeBump: current.iframeBump + 1,
    runStartedAt: null,
    runRideId: null,
    presenterTouched: extras.map((driver) => driver.id),
  });
  return getDemoMeta();
}

export function bumpIframes() {
  const data = readFile();
  writeFile({ ...data, iframeBump: data.iframeBump + 1 });
  return data.iframeBump + 1;
}
