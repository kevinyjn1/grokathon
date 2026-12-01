import { connection } from "next/server";
import { respond } from "@/lib/http";
import { opsSnapshot } from "@/lib/ops";
import { catchUpBoard } from "@/lib/store";

export async function GET() {
  await connection();
  return respond(async () => {
    await catchUpBoard();
    return opsSnapshot();
  });
}
