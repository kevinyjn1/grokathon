import fs from "fs";
import path from "path";
import type { NextRequest } from "next/server";
import { HttpError } from "@/lib/errors";

function keyFromEnvFile() {
  try {
    const text = fs.readFileSync(path.join(process.cwd(), ".env.local"), "utf8");
    for (const line of text.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("AGENT_API_KEY=")) continue;
      return trimmed.slice("AGENT_API_KEY=".length).trim().replace(/^["']|["']$/g, "");
    }
  } catch {
    return "";
  }
  return "";
}

/** Callback secret. Process env first. In dev, also read .env.local so a running server sees a key added after boot. */
export function agentKey() {
  const fromEnv = process.env.AGENT_API_KEY?.trim();
  if (fromEnv) return fromEnv;
  if (process.env.NODE_ENV === "production") return "";
  return keyFromEnvFile();
}

export function agentKeyConfigured() {
  return agentKey().length > 0;
}

export function assertAgent(req: NextRequest) {
  const expected = agentKey();
  if (!expected) {
    throw new HttpError(401, "AGENT_API_KEY is not set");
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

/** Seconds to wait for a real Grok reply before the built-in fallback. Unset means never. */
export function fallbackAfterSeconds() {
  const raw = process.env.GROK_FALLBACK_AFTER_SECONDS?.trim();
  if (!raw) return null;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) return null;
  return value;
}
