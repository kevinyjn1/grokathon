import { connection } from "next/server";
import { respond } from "@/lib/http";

export async function GET() {
  await connection();
  return respond(() => ({ ok: true, service: "the-long-way", time: new Date().toISOString() }));
}
