import { connection, type NextRequest } from "next/server";
import { listDemoDrivers, setDriverDuty } from "@/lib/demo/drivers";
import { HttpError } from "@/lib/errors";
import { readJson, respond } from "@/lib/http";
import type { DriverDuty } from "@/lib/demo/types";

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
    if (!driverId) throw new HttpError(400, "driverId required");
    if (duty !== "free" && duty !== "busy" && duty !== "off") {
      throw new HttpError(400, "duty must be free, busy, or off");
    }
    const drivers = setDriverDuty(driverId, duty as DriverDuty);
    return { drivers };
  });
}

export async function PATCH(req: NextRequest) {
  return POST(req);
}
