import { NextRequest, NextResponse } from "next/server";
import { HttpError } from "@/lib/errors";
import { callbackBase } from "@/lib/webhook";

export function callbackBaseFrom(req: NextRequest) {
  try {
    const origin = new URL(req.url).origin;
    if (origin && origin !== "null") return callbackBase(origin);
  } catch {
    // The request URL was not absolute. Fall through to the public base.
  }
  return callbackBase();
}

export async function readJson(req: NextRequest): Promise<Record<string, unknown>> {
  try {
    const body = await req.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new HttpError(400, "Expected a JSON object");
    }
    return body as Record<string, unknown>;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400, "Expected a JSON body");
  }
}

export async function respond(fn: () => Promise<unknown> | unknown, status = 200) {
  try {
    const response = NextResponse.json(await fn(), { status });
    response.headers.set("cache-control", "no-store");
    return response;
  } catch (error) {
    if (error instanceof HttpError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error(error);
    return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
  }
}
