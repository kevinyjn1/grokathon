import { connection, type NextRequest } from "next/server";
import { addDemoDriver, listDemoDrivers, removeDemoDriver, setDriverDuty } from "@/lib/demo/drivers";
import { HttpError } from "@/lib/errors";
import { readJson, respond } from "@/lib/http";
import type { DriverDuty } from "@/lib/demo/types";
import { claimWaitingRide } from "@/lib/store";

export async function GET() {
  await connection();
  return respond(async () => ({ drivers: listDemoDrivers() }));
}

export async function POST(req: NextRequest) {
  await connection();
  return respond(async () => {
    const body = await readJson(req);
    const driverId = typeof body.driverId === "string" ? body.driverId : typeof body.id === "string" ? body.id : "";
    const duty = body.duty;
    if (typeof body.name === "string" && !driverId) {
      const car = typeof body.car === "string" ? body.car : "";
      try {
        addDemoDriver({ name: body.name, car });
      } catch (error) {
        throw new HttpError(400, error instanceof Error ? error.message : "Could not add that driver");
      }
      return { drivers: listDemoDrivers() };
    }
    if (body.remove === true) {
      if (!driverId) throw new HttpError(400, "driverId required");
      try {
        removeDemoDriver(driverId);
      } catch (error) {
        throw new HttpError(400, error instanceof Error ? error.message : "Could not remove that driver");
      }
      return { drivers: listDemoDrivers() };
    }
    if (!driverId) throw new HttpError(400, "driverId required");
    if (duty !== "free" && duty !== "busy" && duty !== "off") {
      throw new HttpError(400, "duty must be free, busy, or off");
    }
    const drivers = setDriverDuty(driverId, duty as DriverDuty);
    if (duty === "free") {
      const driver = drivers.find((item) => item.id === driverId);
      if (driver) claimWaitingRide(driver.name);
    }
    return { drivers: listDemoDrivers() };
  });
}

export async function PATCH(req: NextRequest) {
  return POST(req);
}
