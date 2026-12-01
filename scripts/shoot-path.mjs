import { chromium } from "@playwright/test";
import fs from "fs";
import path from "path";

const BASE = process.env.SHOOT_BASE || "http://127.0.0.1:4740";
const OUT = process.env.SHOOT_OUT || "/Users/kevinna/grokathon/sim/round-5/path";
const LOG = path.join(OUT, "console.log");

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(LOG, "");

function logLine(line) {
  fs.appendFileSync(LOG, `${line}\n`);
  console.log(line);
}

async function settle(page, ms = 800) {
  await page.waitForTimeout(ms);
}

async function shot(page, name) {
  const file = path.join(OUT, `${name}.png`);
  await page.screenshot({ path: file, fullPage: false });
  logLine(`saved ${name}.png`);
}

async function phonePath(browser) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  page.on("console", (msg) => {
    if (msg.type() === "error") logLine(`[phone console.error] ${msg.text()}`);
  });
  page.on("pageerror", (err) => logLine(`[phone pageerror] ${err.message}`));
  page.on("response", (res) => {
    const url = res.url();
    if (res.status() >= 400 && url.includes("127.0.0.1:4740") && !url.includes("favicon")) {
      logLine(`[phone HTTP ${res.status()}] ${url}`);
    }
  });

  // Booking: Union → North Campus, default Arb & River
  await page.goto(`${BASE}/ride?new=1&shoot=1`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await settle(page, 600);
  await page.getByTestId("to-input").click();
  await page.getByTestId("to-input").fill("North");
  await settle(page, 400);
  await page.locator('[data-testid="place-option"][data-place-id="pierpont"]').click();
  await page.waitForSelector('[data-testid="route-option"]', { timeout: 20000 });
  await settle(page, 1500);

  const selected = await page.locator('[data-testid="route-option"]').evaluateAll((nodes) =>
    nodes.map((node) => ({
      id: node.getAttribute("data-route-id"),
      kind: node.getAttribute("data-route-kind"),
      text: node.textContent?.replace(/\s+/g, " ").trim() ?? "",
      border: getComputedStyle(node).borderColor,
    })),
  );
  logLine(`[phone] options: ${JSON.stringify(selected)}`);
  await shot(page, "booking-arb");

  // More nature → River Road within 300ms
  const before = Date.now();
  await page.locator('[data-testid="mood-chip"][data-mood="nature"]').click();
  await page.waitForFunction(
    () => {
      const cards = [...document.querySelectorAll('[data-testid="route-option"]')];
      const river = cards.find((node) => node.getAttribute("data-route-id") === "huron-river-drive");
      if (!river) return false;
      const style = getComputedStyle(river);
      return style.borderColor.includes("245") || style.borderColor.includes("245, 181, 68");
    },
    { timeout: 2000 },
  );
  logLine(`[phone] more-nature redraw ms=${Date.now() - before}`);
  await settle(page, 400);
  await shot(page, "after-more-nature");

  // Play the drive (headless path shot; headed verify is separate)
  await page.getByTestId("play-drive").click();
  await page.waitForSelector('[data-testid="drive-player"]', { timeout: 10000 });
  await settle(page, 3000);
  await shot(page, "play-drive");
  await page.locator('[data-testid="flythrough-close"], [data-testid="drive-player-close"]').first().click();
  await settle(page, 400);

  // Confirm ride
  await page.getByTestId("confirm-ride").click();
  await page.waitForURL(/ride\?id=/, { timeout: 20000 });
  await settle(page, 1000);
  const rideUrl = page.url();
  const rideId = new URL(rideUrl).searchParams.get("id");
  logLine(`[phone] rideId=${rideId}`);

  // Driver accept
  const driver = await context.newPage();
  driver.on("console", (msg) => {
    if (msg.type() === "error") logLine(`[driver console.error] ${msg.text()}`);
  });
  await driver.goto(`${BASE}/driver?id=${rideId}&shoot=1`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await settle(driver, 1200);
  const accept = driver.getByTestId("accept-ride");
  await accept.waitFor({ state: "visible", timeout: 15000 });
  await accept.scrollIntoViewIfNeeded();
  await settle(driver, 400);
  await shot(driver, "driver-accept");
  await accept.click();
  await settle(driver, 800);

  // Rider More nature mid-ride (ensure Take it)
  await page.bringToFront();
  const mood = page.getByTestId("ride-mood-nature");
  if (await mood.count()) {
    await mood.click();
    await settle(page, 800);
  }

  await driver.bringToFront();
  await driver.waitForSelector('[data-testid="take-it"]', { timeout: 15000 });
  const brief = await driver.locator("section").innerText().catch(() => "");
  logLine(`[driver] brief after nature: ${brief.replace(/\s+/g, " ").slice(0, 240)}`);
  await shot(driver, "take-it");
  await driver.getByTestId("take-it").click();
  await settle(driver, 600);

  // Arrived → Start ride for car motion (35s ease-in-out, then hold)
  const startedAt = Date.now();
  await fetch(`${BASE}/api/rides/${rideId}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action: "arrived" }),
  }).catch(() => null);
  await fetch(`${BASE}/api/rides/${rideId}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action: "start" }),
  }).catch(() => null);
  await page.bringToFront();
  await page.reload({ waitUntil: "domcontentloaded" });
  const wait12 = Math.max(0, 12000 - (Date.now() - startedAt));
  await settle(page, wait12);
  await shot(page, "riding-12s");
  const wait29 = Math.max(0, 29000 - (Date.now() - startedAt));
  await settle(page, wait29);
  const status = await page.getByTestId("ride-status").textContent().catch(() => "");
  logLine(`[phone] arriving status: ${status?.trim()}`);
  await shot(page, "arriving-eta");
  const wait40 = Math.max(0, 40000 - (Date.now() - startedAt));
  await settle(page, wait40);
  await shot(page, "riding-40s");

  await fetch(`${BASE}/api/rides/${rideId}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action: "complete" }),
  }).catch(() => null);
  await settle(page, 800);
  await page.goto(`${BASE}/postcard/${rideId}?shoot=1`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await settle(page, 1500);
  const title = await page.getByTestId("postcard-title").textContent().catch(() => "");
  logLine(`[phone] postcard title: ${title?.trim()}`);
  await shot(page, "postcard");

  await context.close();
  return rideId;
}

async function demoPath(browser) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  page.on("console", (msg) => {
    if (msg.type() === "error") logLine(`[demo console.error] ${msg.text()}`);
  });
  page.on("pageerror", (err) => logLine(`[demo pageerror] ${err.message}`));
  page.on("response", (res) => {
    const url = res.url();
    if (res.status() >= 400 && url.includes("127.0.0.1:4740") && !url.includes("favicon")) {
      logLine(`[demo HTTP ${res.status()}] ${url}`);
    }
  });

  // Seed a leftover Kerrytown ride, then Reset must clear it.
  await fetch(`${BASE}/api/rides/book`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      pickupId: "kerrytown",
      destinationId: "stadium",
      option: {
        id: "fastest",
        kind: "fastest",
        title: "Fastest",
        reason: "Straight there.",
        durationMinutes: 8,
        extraMinutes: 0,
        routeId: "fuller-direct",
        polyline: [
          [42.28, -83.74],
          [42.27, -83.74],
        ],
        tags: ["direct"],
        waypoints: [],
      },
    }),
  }).catch((err) => logLine(`[demo] seed leftover failed: ${err?.message || err}`));

  await page.goto(`${BASE}/demo?shoot=1`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForSelector('[data-testid="demo-run"]', { timeout: 30000 });
  await settle(page, 800);
  await page.locator('[data-testid="demo-reset"]').click({ force: true });
  await settle(page, 1200);
  await shot(page, "demo-idle");

  const auto = page.locator('[data-testid="demo-autoplay"] input');
  if (!(await auto.isChecked())) await auto.check();

  await page.click('[data-testid="demo-run"]');
  await page.waitForFunction(
    () => Boolean(document.querySelector('[data-testid="demo-reasoning"]')),
    { timeout: 20000 },
  );
  await settle(page, 1200);
  const why = await page.locator(".demo-reasoning-why").textContent().catch(() => "");
  const selected = await page.locator('.demo-reasoning-list li[data-selected="true"]').textContent().catch(() => "");
  logLine(`[demo] arb why=${why?.trim()} selected=${selected?.replace(/\s+/g, " ").trim()}`);
  await shot(page, "demo-arb");

  // Wait for More nature auto step (~3s) → River Road
  await page.waitForFunction(
    () => {
      const selected = document.querySelector('.demo-reasoning-list li[data-selected="true"]');
      return selected?.textContent?.includes("River Road");
    },
    { timeout: 12000 },
  );
  await settle(page, 800);
  const driverFrame = page.frameLocator('iframe[title="Driver phone"]');
  const driverText = await driverFrame.locator("body").innerText().catch(() => "");
  logLine(`[demo] driver after river: ${driverText.replace(/\s+/g, " ").slice(0, 280)}`);
  await shot(page, "demo-river");

  // Wait through Accept / Take it / Riding → Done
  await page.waitForFunction(
    () => {
      const pills = [...document.querySelectorAll('[data-testid="demo-ride-status"] [data-state="active"]')];
      return pills.some((node) => /Done/i.test(node.textContent || ""));
    },
    { timeout: 45000 },
  );
  await settle(page, 1500);
  await shot(page, "demo-done");

  // Second ride → Robotaxi Y-14 Busy
  await page.waitForFunction(
    () => {
      const row = document.querySelector('[data-testid="demo-driver-toggle"][data-driver="y14"]');
      const busy = row?.querySelector('[data-active="true"]');
      return busy && /Busy/i.test(busy.textContent || "");
    },
    { timeout: 20000 },
  );
  await settle(page, 1000);
  await shot(page, "demo-robotaxi-next");

  await context.close();
}

async function headedPlayDrive(browser) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  await page.goto(`${BASE}/ride?new=1&shoot=1`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await settle(page, 600);
  await page.getByTestId("to-input").click();
  await page.getByTestId("to-input").fill("North");
  await settle(page, 400);
  await page.locator('[data-testid="place-option"][data-place-id="pierpont"]').click();
  await page.waitForSelector('[data-testid="route-option"]', { timeout: 20000 });
  await settle(page, 1200);
  await page.locator('[data-testid="mood-chip"][data-mood="nature"]').click();
  await settle(page, 800);
  // Give preload a moment before Play.
  await settle(page, 2500);
  await page.getByTestId("play-drive").click();
  await page.waitForSelector('[data-testid="drive-player"]', { timeout: 10000 });
  await settle(page, 10000);
  await shot(page, "play-drive-headed");
  const closes = await page.locator('[data-testid="flythrough-close"], [data-testid="drive-player-close"]').count();
  const loading = await page.locator(".flythrough__loading-label").count();
  logLine(`[headed] closeButtons=${closes} loadingLabelsVisible=${loading}`);
  await context.close();
}

async function main() {
  const headedOnly = process.argv.includes("--headed-play");
  const skipHeaded = process.argv.includes("--skip-headed");
  logLine(`shoot-path base=${BASE} out=${OUT}`);

  if (headedOnly) {
    const browser = await chromium.launch({ headless: false });
    try {
      await headedPlayDrive(browser);
    } finally {
      await browser.close();
    }
    logLine("done");
    return;
  }

  const browser = await chromium.launch({ headless: true });
  try {
    await phonePath(browser);
    await demoPath(browser);
  } finally {
    await browser.close();
  }

  if (!skipHeaded) {
    const headed = await chromium.launch({ headless: false });
    try {
      await headedPlayDrive(headed);
    } catch (error) {
      logLine(`[headed] failed: ${error?.message || error}`);
    } finally {
      await headed.close();
    }
  }

  logLine("done");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
