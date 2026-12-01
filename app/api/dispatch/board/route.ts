import { connection } from "next/server";
import { respond } from "@/lib/http";
import { board } from "@/lib/store";

export async function GET() {
  await connection();
  return respond(() => board());
}
