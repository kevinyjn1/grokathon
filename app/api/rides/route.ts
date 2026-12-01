import { connection, type NextRequest } from "next/server";
import { assertAgent, skipDemoAgent } from "@/lib/auth";
import { readJson, respond } from "@/lib/http";
import { createRide, listRides } from "@/lib/store";

export async function GET(req: NextRequest) {
  await connection();
  return respond(() => {
    assertAgent(req);
    const status = req.nextUrl.searchParams.get("status") ?? undefined;
    return { rides: listRides(status) };
  });
}

export async function POST(req: NextRequest) {
  await connection();
  return respond(async () => {
    const body = await readJson(req);
    const ride = await createRide(body, { skipDemoAgent: skipDemoAgent(req) });
    return { ride };
  }, 201);
}
