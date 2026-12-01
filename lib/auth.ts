import type { NextRequest } from "next/server";
import { HttpError } from "@/lib/errors";

export function agentKey() {
  const key = process.env.AGENT_API_KEY?.trim();
  return key || null;
}

export function assertAgent(req: NextRequest) {
  const expected = agentKey();
  if (!expected) {
    throw new HttpError(503, "AGENT_API_KEY is not configured");
  }
  const header = req.headers.get("x-agent-key")?.trim();
  const authorization = req.headers.get("authorization");
  const bearer = authorization?.toLowerCase().startsWith("bearer ") ? authorization.slice(7).trim() : null;
  const token = header || bearer;
  if (!token || token !== expected) {
    throw new HttpError(401, "Missing or invalid X-Agent-Key");
  }
}

export function skipFallback(req: NextRequest) {
  return req.headers.get("x-skip-fallback") === "true";
}

export function shouldFallback(url: string | undefined) {
  const flag = process.env.GROK_DEMO_AGENT;
  if (flag === "false" || flag === "0") return false;
  if (flag === "true" || flag === "1") return true;
  return !url;
}
