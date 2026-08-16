import { test, expect } from "@playwright/test";
import { ALICE, login } from "./helpers.js";

test.describe("list item search", () => {
  test("filters items by text and by category name, and restores prior collapse state on clear", async ({
    page,
  }) => {
    await login(page, ALICE);
    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    // Collapse the "Pekáreň" category (contains Chlieb) before searching.
    await page.getByRole("button", { name: /^Pekáreň/ }).click();
    await expect(page.getByText("Chlieb", { exact: true })).toHaveCount(0);

    await page.getByRole("button", { name: "Hľadať v zozname" }).click();
    await page.getByPlaceholder("Hľadať položku...").fill("Vajcia");

    await expect(page.getByText("Vajcia", { exact: true })).toBeVisible();
    await expect(page.getByText("Chlieb", { exact: true })).toHaveCount(0);
    await expect(page.getByText("Mlieko", { exact: true })).toHaveCount(0);

    // Searching by category name surfaces every item in it, including the
    // manually collapsed "Pekáreň" category.
    await page.getByPlaceholder("Hľadať položku...").fill("Pekáreň");
    await expect(page.getByText("Chlieb", { exact: true })).toBeVisible();
    await expect(page.getByText("Vajcia", { exact: true })).toHaveCount(0);

    // Closing search (same icon) clears the query and restores the prior
    // manual collapse of "Pekáreň".
    await page.getByRole("button", { name: "Hľadať v zozname" }).click();

    await expect(page.getByText("Vajcia", { exact: true })).toBeVisible();
    await expect(page.getByText("Chlieb", { exact: true })).toHaveCount(0);
  });
});
