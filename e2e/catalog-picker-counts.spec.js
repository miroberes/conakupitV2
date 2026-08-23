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

    // Open the "select item from catalog" modal. Scope subsequent queries to
    // the dialog itself, since the list view behind it renders its own
    // category-heading buttons with the same "Name (n)" pattern.
    await page.getByLabel("Vybrať z katalógu").click();
    const picker = page.getByRole("dialog");

    // Expand "Môj katalóg" section
    await picker.getByText(catalogSectionPattern("Môj katalóg")).click();

    // Each category should show a count, e.g., "Pekáreň (n items)"
    // "Pekáreň" has seeded items including "Chlieb"
    await expect(picker.getByText(categoryPattern("Pekáreň"))).toBeVisible();

    // "Mliečne" is also a seeded category
    await expect(picker.getByText(categoryPattern("Mliečne"))).toBeVisible();
  });

  test("search filters the picker to a flat list by item-text substring, and picking a result adds it to the list", async ({
    page,
  }) => {
    await login(page, ALICE);
    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    await page.getByLabel("Vybrať z katalógu").click();
    const picker = page.getByRole("dialog");

    await picker.getByPlaceholder("Hľadať v katalógu").fill("M");

    // Both "Mlieko" and "Maslo" begin with "M" - the accordion is replaced
    // by a flat list while searching.
    await expect(picker.getByText("Mlieko")).toBeVisible();
    await expect(picker.getByText("Maslo")).toBeVisible();
    await expect(picker.getByText("Chlieb")).toHaveCount(0);
    await expect(
      picker.getByText(catalogSectionPattern("Môj katalóg")),
    ).toHaveCount(0);

    // The owning category's name alone no longer matches - searching it
    // yields no results, even though it's the category "Mlieko"/"Maslo"
    // belong to.
    await picker.getByPlaceholder("Hľadať v katalógu").fill("Mliečne");
    await expect(picker.getByText("Mlieko")).toHaveCount(0);
    await expect(picker.getByText("Maslo")).toHaveCount(0);

    await picker.getByPlaceholder("Hľadať v katalógu").fill("Maslo");
    await picker.getByText("Maslo").click();

    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByText("Maslo")).toBeVisible();
  });
});
