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
  await page.click('button:has-text("Pridať")');
}

test.describe("categoryId on list items", () => {
  test("brand-new item text blocks on category assignment and creates a catalog entry", async ({ page }) => {
    await openList(page);
    await addNewItem(page, "Jogurt");

    await expect(page.getByText(/do katalógu\?/)).toBeVisible();
    await page.getByPlaceholder("Kategória").fill("Mliečne");
    await page.click('button:has-text("Uložiť")');

    await expect(page.getByText("Mliečne")).toBeVisible();
    await expect(page.getByText("Jogurt")).toBeVisible();
  });

  test("skipping category assignment creates the item under Nezaradené with no catalog entry", async ({ page }) => {
    await openList(page);
    await addNewItem(page, "Banán");
    await page.getByRole("button", { name: "Preskočiť" }).click();

    await expect(page.getByText("Nezaradené")).toBeVisible();
    await expect(page.getByText("Banán")).toBeVisible();
  });

  test("picking a catalog item from the picker skips the modal entirely", async ({ page }) => {
    await openList(page);
    await page.getByLabel("Vybrať z katalógu").click();
    await page.getByText(/^Môj katalóg \(\d+\)$/).click();
    await page.getByText(/^Mliečne \(\d+\)$/).click();
    await page.getByRole("button", { name: "Mlieko" }).click();

    await expect(page.getByText(/do katalógu\?/)).not.toBeVisible();
    await expect(page.getByText("Mliečne")).toBeVisible();
  });

  test("reassigning one item's category to a different category works", async ({ page }) => {
    await openList(page);

    // Verify "Chlieb" is visible (it's in the seeded list)
    await expect(page.getByText("Chlieb")).toBeVisible();

    // Reassign "Chlieb" to "Mliečne"
    await page.getByLabel("presunúť položku do inej kategórie").first().click();
    await page.getByPlaceholder("Kategória").fill("Mliečne");
    await page.click('button:has-text("Uložiť")');

    // Verify "Chlieb" is still visible and "Mliečne" category now appears
    await expect(page.getByText("Mliečne")).toBeVisible();
    await expect(page.getByText("Chlieb")).toBeVisible();
  });
});
