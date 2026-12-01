import { connection, type NextRequest } from "next/server";
import { HttpError } from "@/lib/errors";
import { respond } from "@/lib/http";
import { getRide } from "@/lib/store";

type Context = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, context: Context) {
  await connection();
  const { id } = await context.params;
  return respond(() => {
    const ride = getRide(id);
    if (!ride) throw new HttpError(404, "Ride not found");
    return { ride };
  });
}
