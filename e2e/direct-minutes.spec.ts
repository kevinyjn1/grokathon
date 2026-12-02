import { expect, test } from "@playwright/test";

const PLACES = ["ross", "pierpont", "gallup", "kerrytown"];

test("picking a destination twenty times never sticks on the direct drive", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/phone");
  await expect(page.getByTestId("place-option").first()).toBeVisible();

  for (let pick = 0; pick < 20; pick += 1) {
    const back = page.getByTestId("back");
    if ((await back.count()) > 0) await back.click();
    const id = PLACES[pick % PLACES.length];
    await page.locator(`[data-testid="place-option"][data-place-id="${id}"]`).click();
    const chip = page.getByTestId("spare-chip").first();
    await expect(chip).toBeEnabled({ timeout: 4000 });
    await expect(page.getByTestId("spare-question")).not.toHaveText("Checking the direct drive.");
    await expect(page.getByTestId("direct-retry")).toHaveCount(0);
  }
});
