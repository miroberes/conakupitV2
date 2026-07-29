import { test, expect } from "@playwright/test";
import { openNav } from "./helpers.js";

function assertInViewport(box, viewport) {
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
}

test.describe("language switch flow", () => {
  test("switches the nav language and back, with the dropdown fully on-screen", async ({
    page,
  }, testInfo) => {
    await page.goto("/");
    await expect(page.getByText("Pre prístup k zoznamom")).toBeVisible();

    await openNav(page);
    await page.getByRole("button", { name: "🌐 SK" }).click();

    const englishOption = page.getByRole("button", { name: "English" });
    const slovakOption = page.getByRole("button", { name: "Slovenčina" });
    await expect(englishOption).toBeVisible();

    const viewport = page.viewportSize();
    assertInViewport(await englishOption.boundingBox(), viewport);
    assertInViewport(await slovakOption.boundingBox(), viewport);

    await page.screenshot({
      path: `e2e/screenshots/${testInfo.project.name}-language-dropdown-open.png`,
    });

    await englishOption.click();

    await expect(page.getByText("To access your lists")).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");

    await page.screenshot({
      path: `e2e/screenshots/${testInfo.project.name}-language-switched-en.png`,
    });

    // switch back to Slovak (the mobile side-menu/backdrop from the first
    // openNav is still open at this point - switching language doesn't
    // close it - so we reuse it instead of trying to reopen)
    await page.getByRole("button", { name: "🌐 EN" }).click();
    await page.getByRole("button", { name: "Slovenčina" }).click();

    await expect(page.getByText("Pre prístup k zoznamom")).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "sk");
  });
});
