/**
 * Optional polish hook. The prototype never calls xAI unless XAI_CONCIERGE=1
 * and XAI_API_KEY are both set. The scripted concierge is the product.
 */
export function grokModel() {
  return process.env.XAI_MODEL?.trim() || "grok-4.20-0309-non-reasoning";
}

export function conciergeModelEnabled() {
  const flag = process.env.XAI_CONCIERGE?.trim();
  const on = flag === "1" || flag === "true";
  return on && Boolean(process.env.XAI_API_KEY?.trim());
}

export async function polishReply(scripted: string, context: string) {
  if (!conciergeModelEnabled()) return scripted;
  const key = process.env.XAI_API_KEY?.trim();
  if (!key) return scripted;
  const base = (process.env.XAI_API_BASE?.trim() || "https://api.x.ai/v1").replace(/\/$/, "");
  try {
    const response = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model: grokModel(),
        temperature: 0.4,
        max_tokens: 120,
        messages: [
          {
            role: "system",
            content:
              "You rewrite one concierge line for a campus ride. Keep every place, stop, and safety choice exactly as given. Do not add stops, times, or facts. Two short sentences at most. If they feel unsafe, no scenic offer.",
          },
          { role: "user", content: `Context: ${context}\n\nLine: ${scripted}` },
        ],
      }),
      signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) return scripted;
    const body = (await response.json()) as { choices?: { message?: { content?: string } }[] };
    const text = body.choices?.[0]?.message?.content?.trim();
    if (!text || text.length > 320) return scripted;
    return text;
  } catch {
    return scripted;
  }
}
