import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { createServer, type IncomingMessage } from "node:http";
import { after, test } from "node:test";
import { bearerForWebhook, postSignedJson, WEBHOOK_TIMEOUT_MS, webhookSignature } from "../lib/webhook";

const saved = {
  secret: process.env.GROK_WEBHOOK_SECRET,
  header: process.env.GROK_WEBHOOK_SIGNATURE_HEADER,
};

after(() => {
  if (saved.secret === undefined) delete process.env.GROK_WEBHOOK_SECRET;
  else process.env.GROK_WEBHOOK_SECRET = saved.secret;
  if (saved.header === undefined) delete process.env.GROK_WEBHOOK_SIGNATURE_HEADER;
  else process.env.GROK_WEBHOOK_SIGNATURE_HEADER = saved.header;
});

function listen() {
  const hits: { raw: string; headers: IncomingMessage["headers"] }[] = [];
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      hits.push({ raw: Buffer.concat(chunks).toString("utf8"), headers: req.headers });
      res.writeHead(204);
      res.end();
    });
  });
  return new Promise<{ port: number; hits: typeof hits; close: () => Promise<void> }>((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("echo server has no port");
      resolve({
        port: address.port,
        hits,
        close: () =>
          new Promise((done, reject) => {
            server.close((error) => (error ? reject(error) : done()));
          }),
      });
    });
  });
}

test("postSignedJson signs the exact body against an echo server", async () => {
  assert.equal(WEBHOOK_TIMEOUT_MS, 10_000);
  const echo = await listen();
  try {
    const payload = {
      event: "intake.message",
      callbackBaseUrl: "http://localhost:4721",
      instructions: 'Ask one question at a time: POST http://localhost:4721/api/rides/r_test/reply {"text"}.',
      message: { from: "rider", text: "I'm sad, I need to go to North Campus" },
    };

    delete process.env.GROK_WEBHOOK_SIGNATURE_HEADER;
    process.env.GROK_WEBHOOK_SECRET = "whsec_test";
    const signed = await postSignedJson(`http://127.0.0.1:${echo.port}/hook`, payload);
    assert.equal(signed.status, 204);
    assert.equal(signed.signed, true);
    assert.equal(echo.hits[0]?.raw, JSON.stringify(payload));
    const header = echo.hits[0]?.headers["x-longway-signature"];
    assert.equal(typeof header, "string");
    const match = /^t=(\d+),v1=([a-f0-9]{64})$/.exec(String(header));
    assert.ok(match);
    const expected = createHmac("sha256", "whsec_test").update(`${match[1]}.${echo.hits[0]?.raw}`).digest("hex");
    assert.equal(match[2], expected);
    assert.equal(header, webhookSignature("whsec_test", echo.hits[0]?.raw ?? "", Number(match[1])).header);

    process.env.GROK_WEBHOOK_SIGNATURE_HEADER = "X-Test-Sig";
    await postSignedJson(`http://127.0.0.1:${echo.port}/hook`, { event: "dispatch.filed", n: 2 });
    assert.equal(typeof echo.hits[1]?.headers["x-test-sig"], "string");
    assert.equal(echo.hits[1]?.headers["x-longway-signature"], undefined);
    assert.equal(echo.hits[1]?.raw, JSON.stringify({ event: "dispatch.filed", n: 2 }));

    delete process.env.GROK_WEBHOOK_SECRET;
    const unsigned = await postSignedJson(`http://127.0.0.1:${echo.port}/hook`, { event: "intake.message", ok: true });
    assert.equal(unsigned.signed, false);
    assert.equal(echo.hits[2]?.headers["x-test-sig"], undefined);
    assert.equal(echo.hits[2]?.headers["x-longway-signature"], undefined);

    const intakeUrl = `http://127.0.0.1:${echo.port}/intake`;
    process.env.GROK_WEBHOOK_URL_INTAKE = intakeUrl;
    process.env.GROK_WEBHOOK_KEY_INTAKE = "routine-secret";
    const authed = await postSignedJson(intakeUrl, { event: "intake.message", ok: true });
    assert.equal(authed.signed, true);
    assert.equal(echo.hits[3]?.headers.authorization, "Bearer routine-secret");
    assert.equal(bearerForWebhook(intakeUrl), "routine-secret");
    assert.equal(bearerForWebhook(`http://127.0.0.1:${echo.port}/other`), "");
    delete process.env.GROK_WEBHOOK_URL_INTAKE;
    delete process.env.GROK_WEBHOOK_KEY_INTAKE;
  } finally {
    await echo.close();
  }
});
