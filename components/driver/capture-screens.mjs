import { chromium, devices } from "@playwright/test";
import fs from "fs";
import path from "path";
import { DatabaseSync } from "node:sqlite";

const BASE = process.env.BASE_URL || "http://127.0.0.1:4733";
const OUT = path.resolve("shots/t3");
const DB = process.env.LONG_WAY_DB_PATH || "/tmp/lw-t3-robotaxi/rides.db";

fs.mkdirSync(OUT, { recursive: true });

function injectSuggestion(rideId, text) {
  const db = new DatabaseSync(DB);
  const row = db.prepare("SELECT suggestions FROM rides WHERE id = ?").get(rideId);
  const current = row?.suggestions ? JSON.parse(row.suggestions) : [];
  const next = [
    ...current.filter((item) => item.status !== "open"),
    {
      id: `s_demo_${Date.now().toString(36)}`,
      text,
      status: "open",
      createdAt: new Date().toISOString(),
    },
  ];
  db.prepare("UPDATE rides SET suggestions = ?, updated_at = ? WHERE id = ?").run(
    JSON.stringify(next),
    new Date().toISOString(),
    rideId,
  );
  db.close();
}

async function shot(page, name) {
  const file = path.join(OUT, name);
  await page.screenshot({ path: file, fullPage: false });
  console.log(file);
}

async function runMobile() {
  const browser = await chromium.launch();
  const context = await browser.newContext({
    ...devices["iPhone 12"],
    viewport: { width: 390, height: 844 },
    colorScheme: "dark",
  });
  const page = await context.newPage();

  await page.goto(`${BASE}/driver`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="driver-console"]');
  // Prefer scenic ride r_100 if visible
  const scenic = page.getByRole("button", { name: "r_100" });
  if (await scenic.count()) await scenic.click();
  await page.waitForTimeout(400);
  await shot(page, "D1-queue-390.png");

  await page.getByTestId("on-my-way").click();
  await page.waitForSelector('[data-testid="driver-in-ride"]', { timeout: 8000 });
  await page.waitForSelector('[data-testid="driver-route-map"]');
  await page.waitForTimeout(2000);
  await shot(page, "D2-in-ride-390.png");

  injectSuggestion("r_100", "Rider asked for more nature along Huron River Drive.");
  await page.waitForSelector('[data-testid="take-this-way"]', { timeout: 5000 });
  await page.waitForTimeout(400);
  await shot(page, "D3-take-this-way-390.png");

  await page.getByTestId("take-it").click();
  await page.waitForTimeout(600);
  await shot(page, "D2-after-take-390.png");

  const complete = page.getByTestId("complete-ride");
  if (await complete.isEnabled()) {
    await complete.click();
    await page.waitForSelector('[data-testid="driver-complete"]', { timeout: 5000 });
    await shot(page, "D4-complete-390.png");
  }

  // Reset path via next and robotaxi
  await page.goto(`${BASE}/driver`, { waitUntil: "networkidle" });
  await page.getByTestId("robotaxi-toggle").click();
  await page.waitForSelector('[data-testid="fleet-console"]');
  await page.waitForTimeout(1000);
  await shot(page, "X1-robotaxi-toggle-390.png");
  await shot(page, "X2-fleet-390.png");

  await page.getByTestId("open-copilot").click();
  await page.waitForSelector('[data-testid="robotaxi-copilot"]');
  await page.getByTestId("change-route").click();
  await page.waitForSelector('[data-testid="robotaxi-countdown"]');
  await page.waitForTimeout(400);
  await shot(page, "X3-countdown-390.png");
  await page.waitForSelector('[data-testid="robotaxi-announce"]', { timeout: 6000 });
  await page.waitForTimeout(500);
  await shot(page, "X3-after-auto-take-390.png");

  await browser.close();
}

async function runDesktop() {
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    colorScheme: "dark",
  });
  const page = await context.newPage();
  await page.goto(`${BASE}/driver`, { waitUntil: "networkidle" });
  await page.waitForSelector('[data-testid="driver-console"]');
  await shot(page, "D1-queue-1440.png");
  await page.getByTestId("robotaxi-toggle").click();
  await page.waitForSelector('[data-testid="fleet-console"]');
  await page.waitForTimeout(1500);
  await shot(page, "X2-fleet-1440.png");
  await browser.close();
}

await runMobile();
await runDesktop();
console.log("done");
