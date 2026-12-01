import { expect, test, type Page } from "@playwright/test";

function watchConsole(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  return errors;
}

test.describe.serial("the long way", () => {
  test("landing links and the theme control", async ({ page }) => {
    const errors = watchConsole(page);
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Take the long way home." })).toBeVisible();
    await page.getByRole("button", { name: "Settings" }).click();
    await page.getByRole("radio", { name: "Light" }).click();
    await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toBe("light");
    await page.getByRole("radio", { name: "Dark" }).click();
    await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toBe("dark");
    await page.getByRole("radio", { name: "System" }).click();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "Appearance" })).toBeHidden();

    await page.getByRole("link", { name: "Driver board" }).first().click();
    await expect(page).toHaveURL(/\/drive$/);
    await page.goto("/");
    await page.getByRole("link", { name: "Grok activity" }).click();
    await expect(page).toHaveURL(/\/ops$/);
    await page.goto("/");
    await page.getByRole("link", { name: "See the Arboretum ride" }).click();
    await expect(page).toHaveURL(/id=r_100/);
    await page.goto("/");
    await page.getByRole("link", { name: "Book a ride" }).first().click();
    await expect(page).toHaveURL(/\/ride\?new=1/);
    expect(errors).toEqual([]);
  });

  test("seeded ride, preview controls, and composer", async ({ page }) => {
    const errors = watchConsole(page);
    await page.goto("/ride?id=r_100");
    await expect(page.getByRole("heading", { name: "Arboretum" })).toBeVisible();
    await expect(page.locator("[data-route-id='arboretum']")).toBeVisible();
    await page.getByRole("button", { name: "Preview your route" }).click();
    const dialog = page.getByRole("dialog", { name: /Preview Arboretum/ });
    await expect(dialog).toBeVisible();
    await page.getByRole("button", { name: "Pause" }).click();
    await page.getByRole("button", { name: "Play" }).click();
    await page.getByRole("button", { name: "Close" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("button", { name: "Preview your route" })).toBeFocused();

    await page.getByRole("link", { name: "New ride" }).click();
    await expect(page).toHaveURL(/new=1/);
    const send = page.getByRole("button", { name: "Send" });
    await expect(send).toBeDisabled();
    await page.getByLabel("Message").fill("North Campus");
    await expect(send).toBeEnabled();
    await send.click();
    await expect(page.getByText("extra minutes")).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("a sad rider gets Maya, the Arboretum, and Soft Landing", async ({ page }) => {
    await page.goto("/ride?new=1");
    await page.getByRole("button", { name: "Sad, North Campus" }).click();
    await page.getByRole("button", { name: "8 min" }).click();
    await page.getByRole("button", { name: "Silence" }).click();
    await expect(page.getByRole("heading", { name: "Arboretum" })).toBeVisible();
    await expect(page.getByText("Maya", { exact: true })).toBeVisible();
    await expect(page.getByText("Soft Landing", { exact: true })).toBeVisible();
    await expect(page.getByText("$14", { exact: true })).toBeVisible();
    await expect(page.locator("[data-route-id='arboretum']")).toBeVisible();
  });

  test("an unsafe rider jumps the board on a direct ride with no soundtrack", async ({ page }) => {
    await page.goto("/ride?new=1");
    await page.getByRole("button", { name: "I don't feel safe" }).click();
    await expect(page.getByRole("heading", { name: "Union Direct" })).toBeVisible();
    await expect(page.getByText("No soundtrack", { exact: true })).toBeVisible();
    await page.getByRole("link", { name: "Drive" }).click();
    const first = page.locator("main button").first();
    await expect(first).toContainText("Urgent");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Does not feel safe");
    await expect(page.getByText("No soundtrack", { exact: true }).first()).toBeVisible();
  });

  test("driver actions and a shorten redraw the rider map", async ({ page }) => {
    await page.goto("/drive");
    await page.getByRole("button", { name: /r_100/ }).click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Post-exam low");
    await page.getByRole("button", { name: "Shorten" }).click();
    await expect(page.getByRole("heading", { name: "Fuller Direct", level: 2 })).toBeVisible();
    await page.goto("/ride?id=r_100");
    await expect(page.locator("[data-route-id='fuller-direct']")).toBeVisible();

    await page.goto("/drive");
    await page.getByRole("button", { name: /Urgent/ }).first().click();
    await page.getByRole("button", { name: "Accept" }).click();
    await page.getByRole("button", { name: "Start" }).click();
    await expect(page.getByRole("button", { name: "On the way" })).toBeVisible();
    await page.getByRole("button", { name: "Complete" }).click();
    await expect(page.getByRole("button", { name: "Done" })).toBeVisible();

    await page.getByRole("button", { name: "Preview" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.getByRole("button", { name: "Close" }).click();
  });

  test("ops filters and ride links", async ({ page }) => {
    const errors = watchConsole(page);
    await page.goto("/ops");
    await expect(page.getByRole("heading", { name: "The office log" })).toBeVisible();
    await expect(page.getByText("Signed no").first()).toBeVisible();
    await expect(page.getByText(/Followed by/).first()).toBeVisible();
    for (const name of ["Intake", "Dispatch", "Driver", "All"]) {
      await page.getByRole("button", { name, exact: true }).click();
    }
    await page.getByRole("link", { name: "r_100" }).first().click();
    await expect(page).toHaveURL(/id=r_100/);
    expect(errors).toEqual([]);
  });
});
