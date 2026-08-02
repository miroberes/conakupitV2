import { test, expect } from "@playwright/test";
import { ALICE, login } from "./helpers.js";

test.describe("catalog cross-user privacy", () => {
  test("alice does not see bob's private catalog in chip suggestions", async ({ page }) => {
    await login(page, ALICE);
    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    await page
      .getByRole("button", { name: "Pridať novú položku do zoznamu" })
      .click();
    await page.fill("textarea", "Svie");

    await expect(page.getByRole("button", { name: "Sviečka" })).not.toBeVisible();
  });
});
