import { connection } from "next/server";
import { respond } from "@/lib/http";
import { buildDemoState } from "@/lib/demo/state";

export async function GET() {
  await connection();
  return respond(async () => buildDemoState());
}
