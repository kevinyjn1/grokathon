import { chromium } from "@playwright/test";
import fs from "fs";
import path from "path";

const BASE = "http://127.0.0.1:4731";
const OUT = "/Users/kevinna/grokathon/wt-t1-glide/screenshots/t1-glide";
fs.mkdirSync(OUT, { recursive: true });

const ROUTES = [
  "huron-river-drive",
  "arb-and-river",
  "main-street-lights",
  "washtenaw-hill-burns-park",
  "geddes-dixboro",
];

async function waitPreview(page) {
  await page.waitForSelector("[data-route-preview]", { timeout: 90000 });
}

async function waitFlyover(page) {
  await page.waitForSelector("[data-flyover]", { timeout: 90000 }).catch(() => null);
  await page.waitForTimeout(4000);
  // Give Map3D tiles time after camera hops.
  for (let i = 0; i < 8; i += 1) {
    const mode = await page.getAttribute("[data-route-preview]", "data-preview-mode");
    if (mode === "flyover" || mode === "street" || mode === "fallback") break;
    await page.waitForTimeout(1000);
  }
  await page.waitForTimeout(3000);
}

async function clickPlay(page) {
  const btn = page.locator("[data-preview-play]");
  if (await btn.count()) await btn.click({ timeout: 5000 }).catch(() => {});
}

async function scrub(page, progress) {
  const slider = page.locator('input[aria-label="Route preview"]');
  if (await slider.count()) {
    await slider.evaluate((el, value) => {
      el.value = String(value);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    }, Math.round(progress * 1000));
    await page.waitForTimeout(2500);
  }
}

async function captureRoute(page, routeId) {
  const dir = path.join(OUT, routeId);
  fs.mkdirSync(dir, { recursive: true });

  await page.goto(`${BASE}/preview?route=${routeId}`, { waitUntil: "domcontentloaded", timeout: 90000 });
  await waitPreview(page);
  await waitFlyover(page);
  await clickPlay(page);
  await page.waitForTimeout(1500);

  const mode = await page.getAttribute("[data-route-preview]", "data-preview-mode");
  fs.writeFileSync(path.join(dir, "mode.txt"), mode || "unknown");

  await scrub(page, 0.03);
  await page.waitForTimeout(2500);
  await page.screenshot({ path: path.join(dir, "01-start.png"), fullPage: false });

  await scrub(page, 0.48);
  await page.waitForTimeout(3500);
  await page.screenshot({ path: path.join(dir, "02-mid.png"), fullPage: false });

  await scrub(page, 0.68);
  await page.waitForTimeout(3500);
  await page.screenshot({ path: path.join(dir, "03-sight.png"), fullPage: false });

  const streetBtn = page.getByRole("button", { name: "Street level" });
  if (await streetBtn.count()) {
    await streetBtn.click();
    await page.waitForSelector("[data-street-glide]", { timeout: 20000 }).catch(() => null);
    await page.waitForTimeout(5000);
  } else {
    await scrub(page, 0.4);
    await page.waitForTimeout(3500);
  }
  await page.screenshot({ path: path.join(dir, "04-street.png"), fullPage: false });
}

async function main() {
  const browser = await chromium.launch({
    headless: true,
    args: ["--use-gl=angle", "--ignore-gpu-blocklist", "--enable-webgl"],
  });
  const mobile = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
  });
  const page = await mobile.newPage();

  for (const routeId of ROUTES) {
    console.log("capturing", routeId);
    try {
      await captureRoute(page, routeId);
    } catch (err) {
      console.error("fail", routeId, err);
      fs.writeFileSync(path.join(OUT, `${routeId}-error.txt`), String(err));
    }
  }

  console.log("fallback");
  await page.goto(`${BASE}/preview?route=huron-river-drive&fallback=1`, {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await waitPreview(page);
  await page.waitForTimeout(2000);
  await clickPlay(page);
  await scrub(page, 0.42);
  await page.waitForTimeout(1000);
  await page.screenshot({ path: path.join(OUT, "fallback-2d.png"), fullPage: false });
  await mobile.close();

  const desktop = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    recordVideo: { dir: path.join(OUT, "clips"), size: { width: 390, height: 844 } },
  });
  const desk = await desktop.newPage();
  await desk.setViewportSize({ width: 390, height: 844 });
  console.log("clip");
  await desk.goto(`${BASE}/preview?route=huron-river-drive&autoplay=1`, {
    waitUntil: "domcontentloaded",
    timeout: 90000,
  });
  await waitPreview(desk);
  await waitFlyover(desk);
  await desk.waitForTimeout(4000);
  const video = desk.video();

  await desk.setViewportSize({ width: 1440, height: 900 });
  await desk.goto(`${BASE}/preview?route=huron-river-drive`, {
    waitUntil: "domcontentloaded",
    timeout: 90000,
  });
  await waitPreview(desk);
  await waitFlyover(desk);
  await clickPlay(desk);
  await scrub(desk, 0.45);
  await desk.waitForTimeout(4000);
  await desk.screenshot({ path: path.join(OUT, "desktop-huron-mid.png"), fullPage: false });

  await desktop.close();
  await browser.close();
  if (video) {
    const vpath = await video.path();
    const dest = path.join(OUT, "clips", "huron-glide.webm");
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.renameSync(vpath, dest);
    console.log("video", dest);
  }
  console.log("done");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
