import { chromium } from "@playwright/test";
import fs from "fs";
import path from "path";

const BASE = process.env.SHOOT_BASE || "http://127.0.0.1:4740";
const OUT = process.env.SHOOT_OUT || "/Users/kevinna/grokathon/sim/round-6/path";
const LOG = path.join(OUT, "console.txt");

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(LOG, "");

const errors = [];

function logLine(line) {
  fs.appendFileSync(LOG, `${line}\n`);
  console.log(line);
}

function noteError(line) {
  errors.push(line);
  logLine(line);
}

function isNoise(line) {
  // Allowed notes: hydration and third-party tile fetches. Everything else counts.
  if (/hydration|Hydration|Warning: Text content did not match/i.test(line)) return true;
  if (/maps\.googleapis|googleapis\.com\/maps|Google Maps/i.test(line)) return true;
  if (/ERR_NETWORK_IO_SUSPENDED/i.test(line)) return true;
  return false;
}

async function settle(page, ms = 800) {
  await page.waitForTimeout(ms);
}

async function shot(page, name) {
  const file = path.join(OUT, `${name}.png`);
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      await page.screenshot({ path: file, fullPage: false });
      logLine(`saved ${name}.png`);
      return;
    } catch (error) {
      logLine(`[shot] ${name} attempt ${attempt + 1} failed: ${error?.message || error}`);
    }
    await settle(page, 500);
  }
  throw new Error(`screenshot failed: ${name}`);
}

async function readDemoRideId(page) {
  return page.evaluate(async () => {
    const res = await fetch("/api/demo/state", { cache: "no-store" });
    const json = await res.json();
    return json.rideId || null;
  });
}

/** Same beat sequence as demo-console Auto-play (StoryBoard has no checkbox). */
async function autoPlayBeats(page, rideId) {
  const sleep = (ms) => page.waitForTimeout(ms);

  await page.evaluate(async (id) => {
    await fetch(`/api/rides/${id}/mood`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ mood: "nature" }),
    });
  }, rideId);
  await sleep(3000);

  await page.evaluate(async (id) => {
    await fetch(`/api/rides/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "accept" }),
    });
  }, rideId);
  await sleep(3000);

  await page.evaluate(async (id) => {
    const res = await fetch(`/api/rides/${id}`, { cache: "no-store" });
    const json = await res.json();
    const open = json.ride?.suggestions?.find((item) => item.status === "open");
    if (open) {
      await fetch(`/api/rides/${id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "accept-change", suggestionId: open.id }),
      });
    }
  }, rideId);
  await sleep(3000);

  for (const action of ["arrived", "start", "complete"]) {
    await page.evaluate(async ({ id, action }) => {
      await fetch(`/api/rides/${id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action }),
      });
    }, { id: rideId, action });
    await sleep(3000);
  }
}

async function attachConsole(page, tag) {
  page.on("console", (msg) => {
    if (msg.type() === "error") noteError(`[${tag} console.error] ${msg.text()}`);
  });
  page.on("pageerror", (err) => {
    noteError(`[${tag} pageerror] ${err.message}`);
  });
}

async function issueCount(frameOrPage) {
  return frameOrPage.evaluate(() => {
    const portals = [...document.querySelectorAll("nextjs-portal")];
    let count = 0;
    let error = false;
    for (const portal of portals) {
      const root = portal.shadowRoot;
      if (!root) continue;
      const badge = root.querySelector("[data-next-badge]");
      if (badge?.getAttribute("data-error") === "true") error = true;
      const issues = root.querySelector("[data-issues-count]");
      const text = (issues?.textContent || "").trim();
      const n = Number.parseInt(text, 10);
      if (Number.isFinite(n)) count = Math.max(count, n);
    }
    return { count, error };
  }).catch(() => ({ count: -1, error: false }));
}

async function main() {
  logLine(`shoot-round6 base=${BASE} out=${OUT}`);
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  await attachConsole(page, "demo");

  await page.goto(`${BASE}/demo?shoot=1`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForSelector('[data-testid="demo-run"]', { timeout: 30000 });
  await settle(page, 800);

  await page.locator('[data-testid="demo-reset"]').click({ force: true });
  await settle(page, 1200);

  const auto = page.locator('[data-testid="demo-autoplay"] input');
  if (await auto.count()) {
    if (!(await auto.isChecked())) await auto.check();
    logLine("autoplay: checkbox enabled");
  } else {
    logLine("autoplay: StoryBoard — driving beats via API");
  }

  await page.click('[data-testid="demo-run"]');
  await page.waitForFunction(
    async () => {
      const res = await fetch("/api/demo/state", { cache: "no-store" });
      const json = await res.json();
      return Boolean(json.rideId);
    },
    { timeout: 20000 },
  );
  await settle(page, 2000);

  const rideId = await readDemoRideId(page);
  logLine(`rideId=${rideId}`);

  // River / arb shot once reasoning or ride label is live
  await settle(page, 1000);
  await shot(page, "demo-river");

  if (!(await auto.count())) {
    await autoPlayBeats(page, rideId);
  } else {
    await page.waitForFunction(
      () => {
        const pills = [...document.querySelectorAll('[data-testid="demo-ride-status"] [data-state="active"], [data-testid="demo-ride-status"] [data-state="done"], [data-testid="demo-ride-status"] span')];
        return pills.some((node) => /Done/i.test(node.textContent || "") && (node.getAttribute("data-state") === "active" || node.getAttribute("data-state") === "done"));
      },
      { timeout: 45000 },
    );
    await settle(page, 1500);
  }

  // Done beat
  await page.waitForFunction(
    () => {
      const nodes = [...document.querySelectorAll('[data-testid="demo-ride-status"] [data-state="active"], [data-testid="demo-ride-status"] [data-state="done"]')];
      return nodes.some((node) => /Done/i.test(node.textContent || ""));
    },
    { timeout: 20000 },
  );
  await settle(page, 1500);

  const driverFrame = page.frameLocator('iframe[title="demo-driver-frame"]');
  const riderFrame = page.frameLocator('iframe[title="demo-rider-frame"]');
  const driverText = (await driverFrame.locator('[data-testid="driver-console"]').innerText().catch(() => "")).replace(/\s+/g, " ");
  const riderText = (await riderFrame.locator("body").innerText().catch(() => "")).replace(/\s+/g, " ");
  const acceptCount = await driverFrame.locator('[data-testid="accept-ride"]').count();
  const doneHeadline = await driverFrame.locator('[data-testid="driver-done"]').count();
  logLine(`done driver: ${driverText.slice(0, 280)}`);
  logLine(`done rider: ${riderText.slice(0, 280)}`);
  logLine(`done acceptCount=${acceptCount} driverDone=${doneHeadline}`);

  const hostIssues = await issueCount(page);
  logLine(`host issues=${JSON.stringify(hostIssues)}`);
  for (const frame of page.frames()) {
    if (!/\/(ride|driver)/.test(frame.url())) continue;
    const info = await issueCount(frame);
    logLine(`frame issues url=${frame.url()} ${JSON.stringify(info)}`);
  }

  await shot(page, "demo-done");

  // Robotaxi next
  await page.evaluate(async () => {
    await fetch("/api/demo/run", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ preferRobotaxi: true }),
    });
  });
  await settle(page, 3500);

  const nextRider = (await riderFrame.locator("body").innerText().catch(() => "")).replace(/\s+/g, " ");
  const nextDriver = (await driverFrame.locator('[data-testid="driver-console"]').innerText().catch(() => "")).replace(/\s+/g, " ");
  logLine(`robotaxi rider: ${nextRider.slice(0, 280)}`);
  logLine(`robotaxi driver: ${nextDriver.slice(0, 280)}`);
  await shot(page, "demo-robotaxi-next");

  await browser.close();

  const counted = errors.filter((line) => !isNoise(line));
  for (const line of errors) {
    if (isNoise(line)) logLine(`[noise-ignored] ${line}`);
  }
  logLine(`errorCount=${counted.length}`);
  if (counted.length) {
    logLine("remaining errors:");
    for (const line of counted) logLine(`  ${line}`);
    process.exitCode = 1;
  } else {
    logLine("ok");
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
