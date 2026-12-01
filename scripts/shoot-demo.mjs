import { chromium } from "@playwright/test";
import fs from "fs";
import path from "path";

const BASE = process.env.SHOOT_BASE || "http://127.0.0.1:4740";
const OUT = "/Users/kevinna/grokathon/sim/round-2/agent-shots-demo";
const LOG = path.join(OUT, "console.log");

const VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 1600, height: 1000 },
  { width: 1280, height: 800 },
];

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(LOG, "");

function logLine(line) {
  fs.appendFileSync(LOG, `${line}\n`);
  console.log(line);
}

async function shootRun(page, viewport, { autoPlay }) {
  const tag = `${viewport.width}x${viewport.height}`;
  const suffix = autoPlay ? "-auto" : "";
  logLine(`viewport ${tag}${autoPlay ? " auto-play" : ""}`);
  await page.setViewportSize(viewport);
  await page.goto(`${BASE}/demo`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForSelector('[data-testid="demo-run"]', { timeout: 30000 });
  await page.waitForTimeout(600);

  await page.click('[data-testid="demo-reset"]');
  await page.waitForTimeout(500);

  if (autoPlay) {
    const box = page.locator('[data-testid="demo-autoplay"] input');
    if (!(await box.isChecked())) await box.check();
  } else {
    const box = page.locator('[data-testid="demo-autoplay"] input');
    if (await box.isChecked()) await box.uncheck();
  }

  await page.screenshot({
    path: path.join(OUT, `demo-idle-${viewport.width}${suffix}.png`),
    fullPage: false,
  });
  logLine(`saved demo-idle-${viewport.width}${suffix}.png`);

  const started = Date.now();
  await page.click('[data-testid="demo-run"]');
  await page.waitForFunction(
    () => {
      const label = document.querySelector(".demo-ride-label");
      const reasoning = document.querySelector('[data-testid="demo-reasoning"]');
      const status = document.querySelector('[data-testid="demo-ride-status"] [data-state="active"]');
      return Boolean(label && reasoning && status);
    },
    { timeout: 20000 },
  );
  logLine(`run ready in ${Date.now() - started}ms`);

  const marks = autoPlay
    ? [
        { name: "t0", wait: 0 },
        { name: "t2", wait: 2000 },
        { name: "t5", wait: 3000 },
        { name: "t10", wait: 5000 },
        { name: "t20", wait: 10000 },
      ]
    : [
        { name: "t0", wait: 0 },
        { name: "t2", wait: 2000 },
        { name: "t5", wait: 3000 },
        { name: "t10", wait: 5000 },
      ];

  for (const mark of marks) {
    if (mark.wait > 0) await page.waitForTimeout(mark.wait);
    const file = path.join(OUT, `demo-${mark.name}-${viewport.width}${suffix}.png`);
    await page.screenshot({ path: file, fullPage: false });
    logLine(`saved ${path.basename(file)}`);

    const riderSrc = await page.locator('[data-testid="demo-rider-frame"] iframe').getAttribute("src");
    const activeStatus = await page
      .locator('[data-testid="demo-ride-status"] [data-state="active"]')
      .first()
      .textContent()
      .catch(() => "");
    const reasoning = await page.locator('[data-testid="demo-reasoning"]').count();
    const phoneBoxes = await page.locator(".demo-phone").evaluateAll((nodes) =>
      nodes.map((node) => {
        const rect = node.getBoundingClientRect();
        return {
          top: Math.round(rect.top),
          bottom: Math.round(rect.bottom),
          height: Math.round(rect.height),
          clipped: rect.bottom > window.innerHeight - 2 || rect.top < 40,
        };
      }),
    );
    logLine(
      `${mark.name}: riderSrc=${riderSrc || ""} status=${(activeStatus || "").trim()} reasoning=${reasoning} phones=${JSON.stringify(phoneBoxes)}`,
    );
  }
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: VIEWPORTS[0],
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

  for (const viewport of VIEWPORTS) {
    await shootRun(page, viewport, { autoPlay: false });
  }

  // One auto-play pass at 1440 for the t+20s acceptance shot.
  await shootRun(page, VIEWPORTS[0], { autoPlay: true });

  if (errors.length) logLine(`console errors: ${errors.length}`);
  else logLine("console errors: 0");

  await browser.close();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
