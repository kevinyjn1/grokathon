import { createHmac } from "node:crypto";

export const WEBHOOK_TIMEOUT_MS = 10_000;

export function signatureHeaderName() {
  const name = process.env.GROK_WEBHOOK_SIGNATURE_HEADER?.trim();
  return name || "X-LongWay-Signature";
}

export function webhookSignature(secret: string, rawBody: string, t = Math.floor(Date.now() / 1000)) {
  const v1 = createHmac("sha256", secret).update(`${t}.${rawBody}`).digest("hex");
  return { t, v1, header: `t=${t},v1=${v1}` };
}

export function callbackBase(explicit?: string) {
  const configured = process.env.PUBLIC_BASE_URL?.trim();
  if (configured) return configured.replace(/\/$/, "");
  const origin = explicit?.trim();
  if (origin) return origin.replace(/\/$/, "");
  return "http://localhost:4721";
}

export function intakeInstructions(base: string, rideId: string) {
  return `Ask one question at a time: POST ${base}/api/rides/${rideId}/reply {"text"}. File the job: POST ${base}/api/rides/${rideId}/filed. Send X-Agent-Key.`;
}

export function dispatchInstructions(base: string, rideId: string) {
  return `Assign the ride: POST ${base}/api/rides/${rideId}/plan {"routeId","soundtrackId","driverName","brief","pickupTime"}. Send X-Agent-Key.`;
}

function asRecord(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

export function webhookSummary(payload: { event?: string; [key: string]: unknown }) {
  if (payload.event === "intake.message") {
    const message = asRecord(payload.message);
    const text = typeof message?.text === "string" ? message.text : "";
    const missing = Array.isArray(payload.missing) ? payload.missing.map(String) : [];
    const need = missing.length > 0 ? ` · still needs ${missing.join(", ")}` : "";
    return `“${text}”${need}`;
  }
  if (payload.event === "dispatch.filed") {
    const ride = asRecord(payload.ride);
    const destination = typeof ride?.destination === "string" ? ride.destination : "ride";
    if (ride?.urgent === true) return `${destination} · urgent direct`;
    const extra = typeof ride?.extraMinutes === "number" ? ride.extraMinutes : "?";
    const talk = typeof ride?.talk === "string" ? ride.talk : "";
    return `${destination} · ${extra} min · ${talk}`;
  }
  return payload.event ?? "webhook";
}

export async function postSignedJson(url: string, payload: unknown) {
  const rawBody = JSON.stringify(payload);
  const headers: Record<string, string> = { "content-type": "application/json" };
  const secret = process.env.GROK_WEBHOOK_SECRET?.trim();
  const signed = Boolean(secret);
  if (secret) {
    headers[signatureHeaderName()] = webhookSignature(secret, rawBody).header;
  }
  const started = Date.now();
  const response = await fetch(url, {
    method: "POST",
    headers,
    body: rawBody,
    signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
  });
  return { status: response.status, signed, durationMs: Date.now() - started };
}
