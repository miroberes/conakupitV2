import { test, expect } from "@playwright/test";
import { ALICE, login } from "./helpers.js";

test.describe("clear done items", () => {
  test("clears every deletable done item and skips the catalog-save prompt", async ({
    page,
  }) => {
    await login(page, ALICE);
    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    // Chlieb is already categorized ("Pekáreň") in the seeded catalog, so
    // marking it done never opens the save-to-catalog prompt — only
    // Vajcia (uncategorized) does.
    const chliebRow = page.locator("text=Chlieb").locator("xpath=../..");
    await chliebRow
      .getByRole("checkbox", { name: "mark list item as done" })
      .click();

    const vajciaRow = page.locator("text=Vajcia").locator("xpath=../..");
    await vajciaRow
      .getByRole("checkbox", { name: "mark list item as done" })
      .click();
    await page.getByRole("button", { name: "Preskočiť" }).click();

    await page
      .getByRole("button", { name: "Vymazať dokončené položky" })
      .click();

    const confirmDialog = page.getByText(/Naozaj chcete zmazať/);
    await expect(confirmDialog).toBeVisible();
    await expect(
      page.getByText("Počet položiek na zmazanie: 3"),
    ).toBeVisible();
    // Mlieko is done from the seed data but its list item was never linked
    // to its catalog category (only its text matches a catalog entry), so
    // it also counts as "not catalogued" here alongside the uncategorized
    // Vajcia — only Chlieb (categoryId set to its catalog category) doesn't.
    await expect(
      page.getByText(
        /Položky, ktoré ešte nie sú vo vašom katalógu: Mlieko, Vajcia\./,
      ),
    ).toBeVisible();

    await page.getByRole("button", { name: "Zmazať", exact: true }).click();

    await expect(page.getByText("Chlieb", { exact: true })).toHaveCount(0);
    await expect(page.getByText("Vajcia", { exact: true })).toHaveCount(0);
    await expect(page.getByText("Mlieko", { exact: true })).toHaveCount(0);
    await expect(page.getByPlaceholder("Kategória")).toHaveCount(0);
    await expect(page.getByText(/do katalógu\?/)).toHaveCount(0);
  });
});
