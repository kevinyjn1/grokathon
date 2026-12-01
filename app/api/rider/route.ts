import { connection, type NextRequest } from "next/server";
import { respond } from "@/lib/http";
import { cleanRiderId, greetingFor } from "@/lib/riders";
import { getRider } from "@/lib/rider-store";

export async function GET(req: NextRequest) {
  await connection();
  return respond(() => {
    const id = cleanRiderId(req.headers.get("x-rider-id"));
    const profile = id ? getRider(id) : null;
    return { greeting: greetingFor(profile), name: profile?.name ?? null };
  });
}
