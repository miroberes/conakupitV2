import { test, expect } from "@playwright/test";
import { ALICE, login } from "./helpers.js";

function catalogSectionPattern(name) {
  return new RegExp(`^${name} \\(\\d+\\)$`);
}

function categoryPattern(name) {
  return new RegExp(`^${name} \\(\\d+\\)$`);
}

test.describe("catalog picker modal counts", () => {
  test("catalog section shows count of categories after its name", async ({
    page,
  }) => {
    await login(page, ALICE);
    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    // Open the "select item from catalog" modal
    await page.getByLabel("Vybrať z katalógu").click();

    // "Môj katalóg" should show a count like "Môj katalóg (3)"
    // Alice's seeded categories are: Mliečne, Pekáreň, Drogéria
    await expect(
      page.getByText(catalogSectionPattern("Môj katalóg")),
    ).toBeVisible();
  });

  test("category headings show count of items after category name", async ({
    page,
  }) => {
    await login(page, ALICE);
    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    // Open the "select item from catalog" modal
    await page.getByLabel("Vybrať z katalógu").click();

    // Expand "Môj katalóg" section
    await page.getByText(catalogSectionPattern("Môj katalóg")).click();

    // Each category should show a count, e.g., "Pekáreň (n items)"
    // "Pekáreň" has seeded items including "Chlieb"
    await expect(
      page.getByText(categoryPattern("Pekáreň")),
    ).toBeVisible();

    // "Mliečne" is also a seeded category
    await expect(
      page.getByText(categoryPattern("Mliečne")),
    ).toBeVisible();
  });
});
