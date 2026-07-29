import { test, expect } from "@playwright/test";
import { openNav } from "./helpers.js";

const LIGHT_BG = "rgb(250, 250, 249)"; // theme.colors.light.bg #fafaf9
const DARK_BG = "rgb(23, 24, 26)"; // theme.colors.dark.bg #17181a

function bodyBackground(page) {
  return page.evaluate(() => getComputedStyle(document.body).backgroundColor);
}

async function openThemeMenu(page) {
  await openNav(page);
  await page.getByRole("button", { name: "Motív" }).click();
}

test.describe("theme switch flow", () => {
  test("follows the OS scheme by default, and an explicit override wins over it", async ({
    page,
  }, testInfo) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/");
    await expect(page.getByText("Pre prístup k zoznamom")).toBeVisible();

    expect(await bodyBackground(page)).toBe(DARK_BG);

    await page.screenshot({
      path: `e2e/screenshots/${testInfo.project.name}-theme-system-dark.png`,
    });

    // override to light while the OS still prefers dark
    await openThemeMenu(page);
    await page.getByText(/^☀️ Svetlý/).click();

    expect(await bodyBackground(page)).toBe(LIGHT_BG);

    await page.screenshot({
      path: `e2e/screenshots/${testInfo.project.name}-theme-forced-light.png`,
    });

    // the override survives a reload, still ignoring the OS dark preference
    await page.reload();
    await expect(page.getByText("Pre prístup k zoznamom")).toBeVisible();
    expect(await bodyBackground(page)).toBe(LIGHT_BG);

    // switching back to "System" re-applies the OS preference (dark)
    await openThemeMenu(page);
    await page.getByText(/^🖥️ Systém/).click();

    expect(await bodyBackground(page)).toBe(DARK_BG);
  });
});
