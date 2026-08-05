import { test, expect } from "@playwright/test";
import { openNav } from "./helpers.js";

const LIGHT_BG = "rgb(250, 250, 249)"; // theme.colors.light.bg #fafaf9
const DARK_BG = "rgb(23, 24, 26)"; // theme.colors.dark.bg #17181a

function bodyBackground(page) {
  return page.evaluate(() => getComputedStyle(document.body).backgroundColor);
}

async function themeToggle(page) {
  await openNav(page);
  return page.getByRole("switch", { name: "Motív" });
}

test.describe("theme switch flow", () => {
  test("follows the OS scheme by default, and toggling overrides it and persists", async ({
    page,
  }, testInfo) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/");
    await expect(page.getByText("Pre prístup k zoznamom")).toBeVisible();

    expect(await bodyBackground(page)).toBe(DARK_BG);

    await page.screenshot({
      path: `e2e/screenshots/${testInfo.project.name}-theme-system-dark.png`,
    });

    // toggle to light while the OS still prefers dark
    await (await themeToggle(page)).click();

    expect(await bodyBackground(page)).toBe(LIGHT_BG);

    await page.screenshot({
      path: `e2e/screenshots/${testInfo.project.name}-theme-forced-light.png`,
    });

    // the override survives a reload, still ignoring the OS dark preference
    await page.reload();
    await expect(page.getByText("Pre prístup k zoznamom")).toBeVisible();
    expect(await bodyBackground(page)).toBe(LIGHT_BG);

    // toggling again switches to dark
    await (await themeToggle(page)).click();

    expect(await bodyBackground(page)).toBe(DARK_BG);
  });
});
