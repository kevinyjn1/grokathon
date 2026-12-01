import { chromium } from "@playwright/test";
import fs from "fs";
import path from "path";

const BASE = process.env.SHOOT_BASE || "http://127.0.0.1:4740";
const OUT = "/Users/kevinna/grokathon/sim/round-1/agent-shots-demo";
const LOG = path.join(OUT, "console.log");

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(LOG, "");

function logLine(line) {
  fs.appendFileSync(LOG, `${line}\n`);
  console.log(line);
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  const errors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      const line = `[console.error] ${msg.text()}`;
      errors.push(line);
      logLine(line);
    }
  });
  page.on("pageerror", (err) => {
    const line = `[pageerror] ${err.message}`;
    errors.push(line);
    logLine(line);
  });

  logLine(`open ${BASE}/demo`);
  await page.goto(`${BASE}/demo`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForSelector('[data-testid="demo-run"]', { timeout: 30000 });
  await page.waitForTimeout(800);

  // Reset first so the timeline starts clean.
  await page.click('[data-testid="demo-reset"]');
  await page.waitForTimeout(500);

  await page.screenshot({ path: path.join(OUT, "demo-idle-1440.png"), fullPage: false });

  logLine("click Run scripted ride");
  const started = Date.now();
  await page.click('[data-testid="demo-run"]');
  await page.waitForFunction(
    () => {
      const label = document.querySelector(".demo-ride-label");
      const active = document.querySelector('[data-testid="demo-grok-step"][data-state="active"]');
      const requested = document.querySelector('[data-testid="demo-ride-status"] [data-state="active"]');
      return Boolean(label && active && requested);
    },
    { timeout: 15000 },
  );
  logLine(`run ready in ${Date.now() - started}ms`);

  const marks = [
    { name: "t0", wait: 0 },
    { name: "t2", wait: 2000 },
    { name: "t5", wait: 3000 },
    { name: "t10", wait: 5000 },
  ];

  for (const mark of marks) {
    if (mark.wait > 0) await page.waitForTimeout(mark.wait);
    const file = path.join(OUT, `demo-${mark.name}-1440.png`);
    await page.screenshot({ path: file, fullPage: false });
    logLine(`saved ${file}`);

    const active = await page.locator('[data-testid="demo-grok-step"][data-state="active"]').count();
    const done = await page.locator('[data-testid="demo-grok-step"][data-state="done"]').count();
    const answers = await page.locator('[data-testid="demo-grok-step"]').evaluateAll((nodes) =>
      nodes.map((node) => node.textContent || "").filter((text) => /Answer:/.test(text)),
    );
    logLine(`${mark.name}: active=${active} done=${done} answers=${answers.length}`);
    for (const answer of answers) logLine(`  ${answer.replace(/\s+/g, " ").trim().slice(0, 120)}`);
  }

  // Also capture 1280x800
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, "demo-t10-1280.png"), fullPage: false });
  logLine("saved demo-t10-1280.png");

  if (errors.length) logLine(`console errors: ${errors.length}`);
  else logLine("console errors: 0");

  await browser.close();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
