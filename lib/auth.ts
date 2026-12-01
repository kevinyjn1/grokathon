import type { NextRequest } from "next/server";
import { HttpError } from "@/lib/errors";

export function agentKey() {
  return process.env.AGENT_API_KEY || "long-way-demo-key";
}

export function assertAgent(req: NextRequest) {
  const header = req.headers.get("x-agent-key")?.trim();
  const authorization = req.headers.get("authorization");
  const bearer = authorization?.toLowerCase().startsWith("bearer ") ? authorization.slice(7).trim() : null;
  const token = header || bearer;
  if (!token || token !== agentKey()) {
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
