import { chromium } from "@playwright/test";
import fs from "fs";
import path from "path";

const BASE = process.env.SHOOT_BASE || "http://127.0.0.1:4740";
const OUT = "/Users/kevinna/grokathon/sim/round-1/agent-shots";
const LOG = path.join(OUT, "console.log");

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(LOG, "");

function withShoot(path) {
  return path.includes("?") ? `${path}&shoot=1` : `${path}?shoot=1`;
}

const shots = [
  { name: "home", path: "/" },
  { name: "ride-new", path: "/ride?new=1" },
  { name: "ride", path: "/ride?id=r_100" },
  { name: "driver", path: "/driver" },
  { name: "postcard", path: "/postcard/r_100" },
  { name: "ops", path: "/ops" },
  { name: "robotaxi", path: "/robotaxi" },
].map((shot) => ({ ...shot, path: withShoot(shot.path) }));

const viewports = [
  { name: "390", width: 390, height: 844, deviceScaleFactor: 2 },
  { name: "1280", width: 1280, height: 800, deviceScaleFactor: 1 },
];

function logLine(line) {
  fs.appendFileSync(LOG, `${line}\n`);
  console.log(line);
}

async function settle(page) {
  await page.waitForTimeout(1200);
  await page.evaluate(async () => {
    const imgs = [...document.images];
    await Promise.all(
      imgs.map((img) =>
        img.complete
          ? Promise.resolve()
          : new Promise((resolve) => {
              img.addEventListener("load", resolve, { once: true });
              img.addEventListener("error", resolve, { once: true });
            }),
      ),
    );
  });
  await page.waitForTimeout(400);
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  for (const viewport of viewports) {
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      deviceScaleFactor: viewport.deviceScaleFactor,
    });
    const page = await context.newPage();
    page.on("console", (msg) => {
      if (msg.type() === "error") logLine(`[console.error] ${viewport.name} ${msg.text()}`);
    });
    page.on("pageerror", (err) => logLine(`[pageerror] ${viewport.name} ${err.message}`));

    for (const shot of shots) {
      const url = `${BASE}${shot.path}`;
      logLine(`shoot ${shot.name}-${viewport.name} ${url}`);
      try {
        await page.goto(url, { waitUntil: "networkidle", timeout: 45000 });
        await settle(page);
        const file = path.join(OUT, `${shot.name}-${viewport.name}.png`);
        await page.screenshot({ path: file, fullPage: false });
        logLine(`saved ${file}`);
      } catch (error) {
        logLine(`[fail] ${shot.name}-${viewport.name} ${error instanceof Error ? error.message : String(error)}`);
      }
    }

    // Booking flow extras on phone
    if (viewport.name === "390") {
      try {
        await page.goto(`${BASE}/ride?new=1&shoot=1`, { waitUntil: "networkidle", timeout: 45000 });
        await settle(page);
        await page.getByTestId("to-input").click();
        await page.getByTestId("to-input").fill("North");
        await page.waitForTimeout(300);
        await page.locator('[data-testid="place-option"][data-place-id="pierpont"]').click();
        await page.waitForTimeout(2500);
        await page.screenshot({ path: path.join(OUT, "ride-planned-390.png"), fullPage: false });
        logLine("saved ride-planned-390");
        const confirm = page.getByTestId("confirm-ride");
        if (await confirm.count()) {
          await confirm.click();
          await page.waitForURL(/ride\?id=/, { timeout: 15000 });
          await settle(page);
          await page.screenshot({ path: path.join(OUT, "ride-booked-390.png"), fullPage: false });
          const mood = page.getByTestId("ride-mood-nature");
          if (await mood.count()) {
            await mood.click();
            await page.waitForTimeout(1200);
            await page.screenshot({ path: path.join(OUT, "ride-nature-390.png"), fullPage: false });
          }
        }
      } catch (error) {
        logLine(`[fail] booking-flow ${error instanceof Error ? error.message : String(error)}`);
      }
    }

    await context.close();
  }
  await browser.close();
  logLine("done");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
