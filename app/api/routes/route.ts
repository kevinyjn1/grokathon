import { connection } from "next/server";
import { respond } from "@/lib/http";
import { routes } from "@/lib/routes";

export async function GET() {
  await connection();
  return respond(() => ({ routes }));
}
