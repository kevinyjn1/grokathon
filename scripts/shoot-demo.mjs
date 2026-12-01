import { chromium } from "@playwright/test";
import fs from "fs";
import path from "path";

const BASE = process.env.SHOOT_BASE || "http://127.0.0.1:4740";
const OUT = "/Users/kevinna/grokathon/sim/round-3/agent-shots-demo";
const LOG = path.join(OUT, "console.log");

const VIEWPORTS = [
  { width: 1280, height: 800 },
  { width: 1440, height: 900 },
  { width: 1600, height: 1000 },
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
        { name: "t6", wait: 4000 },
        { name: "t12", wait: 6000 },
        { name: "t25", wait: 13000 },
      ]
    : [
        { name: "t0", wait: 0 },
        { name: "t2", wait: 2000 },
        { name: "t6", wait: 4000 },
        { name: "t12", wait: 6000 },
      ];

  for (const mark of marks) {
    if (mark.wait > 0) await page.waitForTimeout(mark.wait);
    const file = path.join(OUT, `demo-${mark.name}-${viewport.width}${suffix}.png`);
    await page.screenshot({ path: file, fullPage: false });
    logLine(`saved ${path.basename(file)}`);

    const riderSrc = await page.locator('[data-testid="demo-rider-frame"] iframe').getAttribute("src");
    const driverSrc = await page.locator('[data-testid="demo-driver-frame"] iframe').getAttribute("src");
    const activeStatus = await page
      .locator('[data-testid="demo-ride-status"] [data-state="active"]')
      .first()
      .textContent()
      .catch(() => "");
    const assignStep = await page
      .locator(".demo-workflow:nth-child(2) .demo-step-label")
      .nth(2)
      .textContent()
      .catch(() => "");
    const scroll = await page.evaluate(() => ({
      doc: document.documentElement.scrollHeight,
      inner: window.innerHeight,
      mapVisible: (() => {
        const map = document.querySelector(".demo-live-map");
        if (!map) return false;
        const style = window.getComputedStyle(map);
        return style.display !== "none" && map.getBoundingClientRect().height > 0;
      })(),
      mapBottom: (() => {
        const map = document.querySelector(".demo-live-map");
        if (!map) return null;
        const style = window.getComputedStyle(map);
        if (style.display === "none") return null;
        return Math.round(map.getBoundingClientRect().bottom);
      })(),
      doneClipped: (() => {
        const pills = [...document.querySelectorAll(".demo-ride-pill")];
        const done = pills.find((p) => /Done/i.test(p.textContent || ""));
        const track = document.querySelector(".demo-ride-track");
        if (!done || !track) return null;
        const r = done.getBoundingClientRect();
        const tr = track.getBoundingClientRect();
        return r.right > tr.right + 1;
      })(),
      duties: [...document.querySelectorAll("[data-testid='demo-driver-toggle']")].map((row) => ({
        id: row.getAttribute("data-driver"),
        active: row.querySelector("[data-active='true']")?.textContent?.trim(),
      })),
    }));
    logLine(
      `${mark.name}: rider=${riderSrc || ""} driver=${driverSrc || ""} assign=${(assignStep || "").trim()} status=${(activeStatus || "").trim()} ${JSON.stringify(scroll)}`,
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
  for (const viewport of VIEWPORTS) {
    await shootRun(page, viewport, { autoPlay: true });
  }

  if (errors.length) logLine(`console errors: ${errors.length}`);
  else logLine("console errors: 0");

  await browser.close();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
