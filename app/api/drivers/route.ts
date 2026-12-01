import { connection, type NextRequest } from "next/server";
import { assertAgent } from "@/lib/auth";
import { respond } from "@/lib/http";
import { listDrivers } from "@/lib/store";

export async function GET(req: NextRequest) {
  await connection();
  return respond(() => {
    assertAgent(req);
    return { drivers: listDrivers() };
  });
}
