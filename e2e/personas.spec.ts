import { expect, test, type Page } from "@playwright/test";
import fs from "fs";

const shots = "/opt/cursor/artifacts";

async function shot(page: Page, name: string) {
  fs.mkdirSync(shots, { recursive: true });
  await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
}

async function send(page: Page, text: string) {
  await page.getByLabel("Message").fill(text);
  await page.getByRole("button", { name: "Send" }).click();
}

test.describe.serial("concierge personas", () => {
  test("sad student to Ross, then more nature", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/ride?new=1");
    await send(page, "i feel so sad");
    await expect(page.getByText(/sorry today was heavy/i)).toBeVisible();
    await expect(page.getByText("Where are you headed?")).toHaveCount(0);
    await shot(page, "01-sad-mobile");

    await send(page, "i want to go to ross building");
    await expect(page.getByText(/Ross School of Business/).first()).toBeVisible();
    await expect(page.getByText(/Hill Street Historic|The River Road|Arb & River/).first()).toBeVisible();
    await expect(page.locator("[data-road-line='true']")).toBeVisible();
    await shot(page, "02-ross-mobile");

    await page.getByRole("button", { name: "More nature" }).click();
    await expect(page.getByText(/Huron River Drive/).first()).toBeVisible();
    await expect(page.locator(".scenic-label").first()).toBeVisible();
    await shot(page, "03-more-nature-mobile");

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.getByRole("button", { name: "Settings" }).click();
    await page.getByRole("radio", { name: "Light" }).click();
    await page.keyboard.press("Escape");
    await shot(page, "04-ross-desktop-light");
    await page.getByRole("button", { name: "Settings" }).click();
    await page.getByRole("radio", { name: "Dark" }).click();
    await page.keyboard.press("Escape");
    await shot(page, "05-ross-desktop-dark");
  });

  test("anxious rider wants quiet and skips downtown", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/ride?new=1");
    await send(page, "I'm anxious. Somewhere quiet, not downtown. Kerrytown.");
    await expect(page.getByText(/lot to carry/i).first()).toBeVisible();
    await expect(page.getByText("Kerrytown").first()).toBeVisible();
    await expect(page.getByText("South Main Street")).toHaveCount(0);
    await shot(page, "06-anxious-mobile");
    await page.setViewportSize({ width: 1280, height: 800 });
    await shot(page, "07-anxious-desktop");
  });

  test("unsafe rider gets a direct ride and no upsell", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/ride?new=1");
    await send(page, "i don't feel safe");
    await expect(page.getByRole("heading", { name: "Union Direct" })).toBeVisible();
    await expect(page.getByText("No soundtrack", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "More nature" })).toHaveCount(0);
    await shot(page, "08-unsafe-mobile");
    await page.setViewportSize({ width: 1280, height: 800 });
    await shot(page, "09-unsafe-desktop");
  });

  test("returning rider is greeted, then the driver takes a changed plan", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/ride?new=1");
    await send(page, "i feel so sad");
    await send(page, "ross school of business");
    await expect(page.getByRole("heading", { name: /Hill Street Historic|The quiet way|The River Road/ })).toBeVisible();
    const rideUrl = page.url();

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/drive");
    await page.getByRole("button", { name: /Ross School of Business/ }).first().click();
    await page.getByRole("button", { name: "Accept" }).click();
    await expect(page.getByRole("button", { name: "Accepted" })).toBeVisible();
    await shot(page, "10-driver-accepted");

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(rideUrl);
    await page.getByRole("button", { name: "More nature" }).click();
    await expect(page.getByText(/Huron River Drive/).first()).toBeVisible();
    await shot(page, "11-rider-replans");

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/drive");
    await page.getByRole("button", { name: /Ross School of Business/ }).first().click();
    await expect(page.getByText(/Huron River Drive/).first()).toBeVisible();
    await shot(page, "12-driver-suggestion");
    await page.getByRole("button", { name: "Take this way" }).click();
    await expect(page.getByRole("button", { name: "Take this way" })).toHaveCount(0);
    await shot(page, "13-driver-took-the-way");

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/ride?new=1");
    await expect(page.getByText(/Welcome back. Back to the Arb/)).toBeVisible();
    await shot(page, "14-welcome-back");
  });
});