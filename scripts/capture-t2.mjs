import { chromium } from "@playwright/test";
import fs from "fs";
import path from "path";

const base = "http://127.0.0.1:4732";
const out = path.resolve("shots");
fs.mkdirSync(out, { recursive: true });

async function shot(page, name) {
  const file = path.join(out, `${name}.png`);
  await page.screenshot({ path: file, fullPage: false });
  console.log("wrote", file);
}

async function send(page, text) {
  await page.getByLabel("Message").fill(text);
  await page.getByRole("button", { name: /Plan a ride|Send/ }).click();
}

const browser = await chromium.launch();
const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: "dark" });
const page = await mobile.newPage();

await page.goto(`${base}/ride?new=1`);
await page.waitForTimeout(800);
await shot(page, "r1-home-new");

await page.evaluate(() => {
  localStorage.setItem(
    "long-way-rider",
    "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
  );
});
await page.goto(`${base}/`);
await page.goto(`${base}/ride?new=1`);
await page.waitForTimeout(600);
await shot(page, "r1-home-returning-attempt");

await send(page, "i feel so sad");
await page.waitForTimeout(700);
await send(page, "Ross School of Business");
await page.waitForTimeout(1200);
await shot(page, "r2-ross-hill-street");

for (const routeName of ["The River Road", "Arb & River", "Main Street Lights", "Hill Street Historic", "Geddes & Dixboro Loop"]) {
  // open home and use scenic maps already on marketing page for route verification
}
await page.goto(`${base}/`);
await page.waitForTimeout(1500);
await shot(page, "home-five-routes");

await page.goto(`${base}/ride?new=1`);
await send(page, "North Campus");
await page.waitForTimeout(1000);
await send(page, "15");
await page.waitForTimeout(800);
await send(page, "silence");
await page.waitForTimeout(1500);
await shot(page, "r2-north-campus");

const moreNature = page.getByRole("button", { name: "More nature" });
if (await moreNature.count()) {
  await shot(page, "r3-before-more-nature");
  await moreNature.click();
  await page.waitForTimeout(900);
  await shot(page, "r3-after-more-nature");
  // flicker samples
  await page.waitForTimeout(400);
  await shot(page, "map-stable-1");
  await page.waitForTimeout(400);
  await shot(page, "map-stable-2");
  await page.waitForTimeout(400);
  await shot(page, "map-stable-3");
}

const start = page.getByRole("button", { name: "Start this ride" });
if (await start.count()) {
  await start.click();
  await page.waitForTimeout(500);
  await shot(page, "r3-in-ride");
}

await page.goto(`${base}/drive`);
await page.waitForTimeout(1000);
await shot(page, "drive-dark");

await page.goto(`${base}/ride?id=r_100`);
await page.waitForTimeout(1000);
await shot(page, "demo-ride");

await page.goto(`${base}/postcard/r_100`);
await page.waitForTimeout(800);
await shot(page, "r5-postcard");

// theme settings via Settings
await page.goto(`${base}/ride?new=1`);
await page.getByRole("button", { name: "Settings" }).click();
await page.waitForTimeout(300);
await shot(page, "r6-settings-dark");
await page.getByRole("radio", { name: "Light" }).click();
await page.waitForTimeout(300);
await shot(page, "r6-settings-light");
await page.getByRole("radio", { name: "Dark" }).click();
await page.keyboard.press("Escape");

// desktop
const desk = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: "dark" });
const dpage = await desk.newPage();
await dpage.goto(`${base}/ride?new=1`);
await dpage.waitForTimeout(600);
await shot(dpage, "desktop-r1");
await dpage.goto(`${base}/`);
await dpage.waitForTimeout(1200);
await shot(dpage, "desktop-home");

await browser.close();
console.log("done");
