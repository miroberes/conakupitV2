import { test, expect } from "@playwright/test";
import { ALICE, login, assertWithinViewport } from "./helpers.js";

test.describe("delete confirmation and catalog prompt", () => {
  test("both dialogs stay fully on-screen regardless of scroll position, and never appear at the same time", async ({
    page,
  }, testInfo) => {
    await login(page, ALICE);
    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    // pad the list out so there's real scroll distance to test against;
    // each fresh item triggers (and immediately dismisses) a save-to-catalog
    // prompt, since none of them match anything in alice's catalog. Skipping
    // leaves each item uncategorized and out of the catalog, same as an
    // item imported by the conakupit->v2 migration script would be.
    for (let i = 0; i < 10; i += 1) {
      await page
        .getByRole("button", { name: "Pridať novú položku do zoznamu" })
        .click();
      await page.fill("textarea", `Padding item ${i}`);
      await page.click('button:has-text("Pridať")');
      await page.getByRole("button", { name: "Preskočiť" }).click();
    }

    // scroll to the bottom before triggering the delete confirmation
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));

    // delete one of the padding items specifically (not just "the last
    // delete button on the page") - items are grouped by category and
    // sorted alphabetically, so the very last row on the page is Alice's
    // pre-existing, already-catalogued "Chlieb", which wouldn't re-offer
    // the save-to-catalog prompt this test needs to trigger below.
    const paddingRow = page
      .locator("text=Padding item 9")
      .locator("xpath=../..");
    await paddingRow.getByRole("button", { name: "delete list item" }).click();

    const confirmDialog = page.getByText(/Naozaj chcete zmazať/);
    await expect(confirmDialog).toBeVisible();
    assertWithinViewport(page, await confirmDialog.boundingBox());

    await page.screenshot({
      path: `e2e/screenshots/${testInfo.project.name}-delete-confirm-overlay.png`,
    });

    await page.getByRole("button", { name: "Zmazať", exact: true }).click();

    // the deleted item was uncategorized and never made it into the
    // catalog, so deleting it re-offers the save-to-catalog prompt; the
    // delete confirmation must already be gone by the time it appears.
    await expect(confirmDialog).toHaveCount(0);

    const catalogPrompt = page.getByText(/do katalógu\?/);
    await expect(catalogPrompt).toBeVisible();
    assertWithinViewport(page, await catalogPrompt.boundingBox());

    await page.screenshot({
      path: `e2e/screenshots/${testInfo.project.name}-catalog-prompt-overlay.png`,
    });

    await page.getByRole("button", { name: "Preskočiť" }).click();
    await expect(catalogPrompt).toHaveCount(0);
  });
});
