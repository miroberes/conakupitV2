import { test, expect } from "@playwright/test";
import { ALICE, login } from "./helpers.js";

test.describe("mobile viewport width stays fixed", () => {
  test("a long unbreakable item name does not widen the layout viewport past the device screen", async ({
    page,
  }) => {
    await login(page, ALICE);
    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    const overflowX = await page.evaluate(
      () => getComputedStyle(document.documentElement).overflowX,
    );
    expect(overflowX).toBe("hidden");

    const before = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(before.scrollWidth).toBeLessThanOrEqual(before.innerWidth);

    await page
      .getByRole("button", { name: "Pridať novú položku do zoznamu" })
      .click();
    await page.fill("textarea", "a".repeat(80));
    await page.click('button:has-text("Pridať")');
    await page.getByRole("button", { name: "Preskočiť" }).click();
    await expect(page.getByText("a".repeat(80))).toBeVisible();

    const after = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(after.innerWidth).toBe(before.innerWidth);
    expect(after.scrollWidth).toBeLessThanOrEqual(after.innerWidth);

    const item = await page.getByText("a".repeat(80)).evaluate((el) => ({
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
    }));
    expect(item.scrollWidth).toBeLessThanOrEqual(item.clientWidth);
  });
});
