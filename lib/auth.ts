import type { NextRequest } from "next/server";
import { HttpError } from "@/lib/errors";

export function agentKey() {
  return process.env.AGENT_API_KEY || "lumen-demo-key";
}

export function assertAgent(req: NextRequest) {
  const header = req.headers.get("x-agent-key")?.trim();
  const authorization = req.headers.get("authorization");
  const bearer = authorization?.toLowerCase().startsWith("bearer ")
    ? authorization.slice(7).trim()
    : null;
  const token = header || bearer;
  if (!token || token !== agentKey()) {
    throw new HttpError(401, "Missing or invalid X-Agent-Key");
  }
}

export function skipDemoAgent(req: NextRequest) {
  return req.headers.get("x-skip-demo-agent") === "true";
}
