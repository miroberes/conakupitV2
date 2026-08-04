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

  test("tapping an item name to edit it does not trigger a font-size below the no-zoom threshold", async ({
    page,
  }) => {
    await login(page, ALICE);
    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    await page.locator("text=Chlieb").first().click();
    const textarea = page.locator("textarea");
    await expect(textarea).toBeVisible();

    // mobile Safari auto-zooms the page on focus for any text input whose
    // computed font-size is below 16px, and — in this standalone PWA,
    // with no browser chrome to pinch back out — that zoom can persist
    // after the field blurs. 16px is the threshold that avoids it.
    const fontSize = await textarea.evaluate(
      (el) => getComputedStyle(el).fontSize,
    );
    expect(parseFloat(fontSize)).toBeGreaterThanOrEqual(16);
  });

  test("the item edit form renders as a modal dialog and does not affect the background page width", async ({
    page,
  }) => {
    await login(page, ALICE);
    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    const before = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));

    await page.locator("text=Chlieb").first().click();
    await expect(page.getByRole("dialog")).toBeVisible();

    const whileOpen = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(whileOpen).toEqual(before);

    await page.getByRole("button", { name: "Zrušiť" }).click();
    await expect(page.getByRole("dialog")).not.toBeVisible();

    const after = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(after).toEqual(before);
  });
});
