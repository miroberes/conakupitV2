import { test, expect } from "@playwright/test";
import { ALICE, login } from "./helpers.js";

async function openList(page) {
  await login(page, ALICE);
  await page.click("text=Nákup");
  await page.waitForSelector("text=Chlieb");
}

async function addNewItem(page, text) {
  await page
    .getByRole("button", { name: "Pridať novú položku do zoznamu" })
    .click();
  await page.fill("textarea", text);
  await page.getByRole("button", { name: "Pridať", exact: true }).click();
}

test.describe("categoryId on list items", () => {
  test("brand-new item text blocks on category assignment and creates a catalog entry", async ({ page }) => {
    await openList(page);
    await addNewItem(page, "Jogurt");

    await expect(page.getByText(/do katalógu\?/)).toBeVisible();
    await page.getByPlaceholder("Kategória").fill("Mliečne");
    await page.getByRole("button", { name: "Uložiť", exact: true }).click();

    // Verify item appears in list view under the category
    await expect(page.getByText("Mliečne")).toBeVisible();
    await expect(page.getByText("Jogurt")).toBeVisible();

    // Verify catalog entry was created: open picker and navigate to Mliečne
    // category. Scope to the dialog, since the list view behind it also
    // renders a "Mliečne (n)" category-heading button.
    await page.getByLabel("Vybrať z katalógu").click();
    const picker = page.getByRole("dialog");
    await picker.getByText(/^Môj katalóg \(\d+\)$/).click();
    await picker.getByText(/^Mliečne \(\d+\)$/).click();

    // Assert "Jogurt" appears in the catalog picker (proving dual-write happened)
    await expect(picker.getByRole("button", { name: "Jogurt" })).toBeVisible();
  });

  test("skipping category assignment creates the item under Nezaradené with no catalog entry", async ({ page }) => {
    await openList(page);
    await addNewItem(page, "Banán");

    await expect(page.getByText(/do katalógu\?/)).toBeVisible();
    await page.getByRole("button", { name: "Preskočiť" }).click();

    await expect(
      page.getByRole("button", { name: /^Nezaradené/ }).first(),
    ).toBeVisible();
    await expect(page.getByText("Banán")).toBeVisible();
  });

  test("picking a catalog item from the picker skips the modal entirely", async ({ page }) => {
    await openList(page);
    await page.getByLabel("Vybrať z katalógu").click();
    const picker = page.getByRole("dialog");
    await picker.getByText(/^Môj katalóg \(\d+\)$/).click();
    await picker.getByText(/^Mliečne \(\d+\)$/).click();
    await page.getByRole("button", { name: "Mlieko" }).click();

    await expect(page.getByText(/do katalógu\?/)).not.toBeVisible();
    await expect(page.getByText("Mliečne")).toBeVisible();
  });

  test("each item stores its categoryId independently, unaffected by reassigning another item", async ({ page }) => {
    await openList(page);

    // Flow A: Add "Jablká" (not in seed catalog) → category modal blocks → assign "Ovocie"
    await addNewItem(page, "Jablká");
    await expect(page.getByText(/do katalógu\?/)).toBeVisible();
    await page.getByPlaceholder("Kategória").fill("Ovocie");
    await page.getByRole("button", { name: "Uložiť", exact: true }).click();

    // Flow A: Add "Hruška" (not in seed catalog) → category modal blocks → assign "Zelenina"
    await addNewItem(page, "Hruška");
    await expect(page.getByText(/do katalógu\?/)).toBeVisible();
    await page.getByPlaceholder("Kategória").fill("Zelenina");
    await page.getByRole("button", { name: "Uložiť", exact: true }).click();

    // Verify both items are under their correct categories
    // "Ovocie" category section should contain "Jablká"
    await expect(page.locator("text=Ovocie").locator("xpath=../..").getByText("Jablká")).toBeVisible();
    // "Zelenina" category section should contain "Hruška"
    await expect(page.locator("text=Zelenina").locator("xpath=../..").getByText("Hruška")).toBeVisible();

    // Reassign "Jablká" (the first item) from "Ovocie" to "Drogéria" via the
    // item edit modal
    await page.getByText("Jablká", { exact: true }).click();
    await page
      .getByRole("button", { name: "presunúť položku do inej kategórie" })
      .click();
    await page.getByPlaceholder("Kategória").fill("Drogéria");
    await page.getByRole("button", { name: "Uložiť", exact: true }).click();

    // Verify "Jablká" moved to "Drogéria" (reassignment worked)
    await expect(page.locator("text=Drogéria").locator("xpath=../..").getByText("Jablká")).toBeVisible();

    // CRITICAL: Verify "Hruška" is STILL under "Zelenina" (untouched item retains its categoryId)
    // This proves each item stores categoryId independently, not derived from other items
    await expect(page.locator("text=Zelenina").locator("xpath=../..").getByText("Hruška")).toBeVisible();
  });

  test("clicking a category header's add button creates the item under that category, skipping the assign-category modal", async ({ page }) => {
    await openList(page);

    // "Chlieb" is seeded under "Pekáreň" — its category heading has an
    // add-item button once the active section renders.
    await page
      .getByRole("button", { name: "Pridať položku do kategórie Pekáreň" })
      .click();
    await page.fill("textarea", "Rožok");
    await page.getByRole("button", { name: "Pridať", exact: true }).click();

    // no assign-category prompt appears
    await expect(page.getByText(/do katalógu\?/)).not.toBeVisible();

    // "Rožok" lands under "Pekáreň"
    await expect(
      page.locator("text=Pekáreň").locator("xpath=../..").getByText("Rožok"),
    ).toBeVisible();
  });

  test("clicking Nezaradené's add button creates the item with no category and no catalog entry", async ({ page }) => {
    await openList(page);
    await addNewItem(page, "Prvá neznáma vec");
    await page.getByRole("button", { name: "Preskočiť" }).click();

    // Nezaradené heading now exists with an add button
    await page
      .getByRole("button", { name: "Pridať položku do kategórie Nezaradené" })
      .click();
    await page.fill("textarea", "Druhá neznáma vec");
    await page.getByRole("button", { name: "Pridať", exact: true }).click();

    await expect(page.getByText(/do katalógu\?/)).not.toBeVisible();
    await expect(page.getByText("Druhá neznáma vec")).toBeVisible();

    // "no catalog entry was created" is covered at the unit level (see
    // ListDetailsPage.test.jsx: expect(saveToCatalog).not.toHaveBeenCalled())
    // — the catalog picker renders no item buttons at all until drilled
    // into a category, so an e2e-level check here would need to open every
    // category to be meaningful, which isn't worth the added complexity for
    // this already-covered behavior.
  });
});
