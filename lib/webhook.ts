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
  return [
    "You are a light companion for The Long Way, not a therapist: never diagnose or give treatment advice.",
    "Ask one short friendly question at a time: where to, how they are feeling, and who they are (prospective student, current student, visitor, local, or family).",
    "If they are a student, ask what they study (major).",
    "If a message sounds unsafe, file a direct ride at once — no scenic upsell.",
    "If they mention self-harm, reply with one caring line and the 988 lifeline, then file a direct ride.",
    `Ask: POST ${base}/api/rides/${rideId}/reply {"text"}.`,
    `When filing, include persona/major/occasion/mood: POST ${base}/api/rides/${rideId}/filed.`,
    "Send X-Agent-Key on every call.",
  ].join(" ");
}

export function intakeRequestInstructions(base: string, rideId: string, spare?: number | null) {
  const spareLine =
    spare === 0
      ? "spareMinutes is 0. The only legal road is the direct one in options. Pick it. The fare is the base fare with no scenic premium."
      : typeof spare === "number"
        ? `The rider can spare ${spare} minutes. Every option fits inside that. Pick one routeId from options. Do not pick a road whose extraMinutes is greater than ${spare}.`
        : "Pick one routeId from options. That list is every road that can serve this pickup and destination.";
  return [
    spareLine,
    "Write reason as one or two warm sentences about what the rider will see and why it fits how they feel, and never start that reason with the road name. The app rewrites the rider card from the spareMinutes and mood already on this request, so do not say they skipped a feeling unless mood is empty, and do not say 0 spare minutes unless spareMinutes is 0.",
    `POST ${base}/api/rides/${rideId}/road {"routeId","reason"}.`,
    "Send header X-Agent-Key.",
  ].join(" ");
}

export function dispatchRequestInstructions(base: string, rideId: string) {
  return [
    "Assign one driverName from freeDrivers and one soundtrackId from soundtracks.",
    "Prefer the closest free driver unless there is a stated reason, and say the reason.",
    "brief is one sentence for the driver. pickupTime is a short clock time such as 6:55 PM.",
    `POST ${base}/api/rides/${rideId}/plan {"driverName","soundtrackId","brief","pickupTime"}.`,
    "Send header X-Agent-Key.",
  ].join(" ");
}

export function dispatchInstructions(base: string, rideId: string) {
  return [
    "Pick the scenic road from mood and persona.",
    "Sad or tired → huron-river-drive. Anxious or overwhelmed → quietest scenic (arb-and-river), talk silence.",
    "Happy or celebrating → main-street-lights. Prospective student or family → campus-tour (or washtenaw-hill-burns-park until that route exists).",
    "Match the soundtrack to the mood. Write a driver brief that includes mood, persona, and major.",
    `Assign: POST ${base}/api/rides/${rideId}/plan {"routeId","soundtrackId","driverName","brief","pickupTime"}.`,
    "Send X-Agent-Key.",
  ].join(" ");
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
  if (payload.event === "intake.request") {
    const ride = asRecord(payload.ride);
    const pickup = typeof ride?.pickup === "string" ? ride.pickup : "pickup";
    const destination = typeof ride?.destination === "string" ? ride.destination : "destination";
    return `${pickup} → ${destination}`;
  }
  if (payload.event === "dispatch.requested") {
    const ride = asRecord(payload.ride);
    const routeName = typeof ride?.routeName === "string" ? ride.routeName : "road";
    const destination = typeof ride?.destination === "string" ? ride.destination : "destination";
    return `${routeName} · ${destination}`;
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

export function bearerForWebhook(url: string) {
  const target = url?.trim() ?? "";
  const intake = process.env.GROK_WEBHOOK_URL_INTAKE?.trim();
  const dispatch = process.env.GROK_WEBHOOK_URL_DISPATCH?.trim();
  if (intake && target === intake) return process.env.GROK_WEBHOOK_KEY_INTAKE?.trim() || "";
  if (dispatch && target === dispatch) return process.env.GROK_WEBHOOK_KEY_DISPATCH?.trim() || "";
  return "";
}

export async function postSignedJson(url: string, payload: unknown) {
  const rawBody = JSON.stringify(payload);
  const headers: Record<string, string> = { "content-type": "application/json" };
  const secret = process.env.GROK_WEBHOOK_SECRET?.trim();
  const bearer = bearerForWebhook(url);
  const signed = Boolean(secret || bearer);
  if (secret) {
    headers[signatureHeaderName()] = webhookSignature(secret, rawBody).header;
  }
  if (bearer) headers.authorization = `Bearer ${bearer}`;
  const started = Date.now();
  const response = await fetch(url, {
    method: "POST",
    headers,
    body: rawBody,
    signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
  });
  return { status: response.status, signed, durationMs: Date.now() - started };
}
