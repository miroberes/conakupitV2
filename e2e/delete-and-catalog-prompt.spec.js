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
    // prompt, since none of them match anything in alice's catalog.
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

    const deleteButtons = page.getByRole("button", { name: "delete list item" });
    await deleteButtons.last().click();

    const confirmDialog = page.getByText(/Naozaj chcete zmazať/);
    await expect(confirmDialog).toBeVisible();
    assertWithinViewport(page, await confirmDialog.boundingBox());

    await page.screenshot({
      path: `e2e/screenshots/${testInfo.project.name}-delete-confirm-overlay.png`,
    });

    await page.getByRole("button", { name: "Zmazať", exact: true }).click();

    // deleting an already-catalogued item no longer triggers a save prompt.
    await expect(confirmDialog).toHaveCount(0);

    // trigger the catalog prompt by adding one more fresh item instead.
    await page
      .getByRole("button", { name: "Pridať novú položku do zoznamu" })
      .click();
    await page.fill("textarea", "Nová položka");
    await page.click('button:has-text("Pridať")');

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
