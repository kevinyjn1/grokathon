import { connection, type NextRequest } from "next/server";
import { respond } from "@/lib/http";
import { takeDirect } from "@/lib/store";

type Context = { params: Promise<{ id: string }> };

export async function POST(_req: NextRequest, context: Context) {
  await connection();
  const { id } = await context.params;
  return respond(() => ({ ride: takeDirect(id) }));
}
