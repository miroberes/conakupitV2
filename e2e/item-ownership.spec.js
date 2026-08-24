// e2e/item-ownership.spec.js
import { test, expect } from "@playwright/test";
import { ALICE, BOB, login, openNav, skipCategoryAssignment } from "./helpers.js";

test.describe("shared-list item ownership", () => {
  test("a non-owner member can add items and mark any item done/undone, but cannot edit, delete, or move (only copy) an item they didn't create", async ({
    page,
  }) => {
    await login(page, BOB);
    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    // Bob can add a fresh item
    await page.getByRole("button", { name: "Pridať novú položku do zoznamu" }).click();
    await page.fill("textarea", "Bobova položka");
    await page.click('button:has-text("Pridať")');
    await skipCategoryAssignment(page);
    await expect(page.getByText("Bobova položka")).toBeVisible();

    // Bob can mark Alice's pre-existing "Chlieb" item done
    const chliebRow = page.locator("text=Chlieb").locator("xpath=../..");
    await chliebRow
      .getByRole("checkbox", { name: "mark list item as done" })
      .click();

    // "Chlieb" has a categoryId but isn't yet catalogued from Bob's
    // perspective, so marking it done offers to save it to the catalog;
    // dismiss it before continuing.
    await expect(page.getByText(/do katalógu\?/)).toBeVisible();
    await page.getByRole("button", { name: "Preskočiť" }).click();

    // Bob has no delete button on Alice's item
    await expect(
      chliebRow.getByRole("button", { name: "delete list item" }),
    ).toHaveCount(0);

    // Bob can still open the item (issue #233: locked-for-edit items must
    // stay reachable for copy/move), but the text is read-only, there's no
    // move-to-category button, and in the copy/move-to-list picker only
    // Copy is enabled (Move would delete Alice's item, which Bob can't do).
    await page.locator("text=Chlieb").first().click();
    await expect(page.getByRole("textbox")).toHaveAttribute("readonly", "");
    await expect(
      page.getByRole("button", { name: "presunúť položku do inej kategórie" }),
    ).toHaveCount(0);
    await page
      .getByRole("button", { name: "Kopírovať alebo presunúť do iného zoznamu" })
      .click();
    await page.getByRole("button", { name: "Drogéria" }).click();
    await expect(
      page.getByRole("button", { name: "Kopírovať", exact: true }),
    ).toBeEnabled();
    await expect(
      page.getByRole("button", { name: "Presunúť", exact: true }),
    ).toBeDisabled();
    await page.getByRole("button", { name: "Zatvoriť" }).click();

    // Bob does have full control over his own new item
    const bobRow = page.locator("text=Bobova položka").locator("xpath=../..");
    await expect(
      bobRow.getByRole("button", { name: "delete list item" }),
    ).toBeVisible();
  });

  test("the list owner retains delete on an item a shared member created", async ({
    page,
  }) => {
    // Bob (member) adds an item first
    await login(page, BOB);
    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");
    await page.getByRole("button", { name: "Pridať novú položku do zoznamu" }).click();
    await page.fill("textarea", "Položka od Boba");
    await page.click('button:has-text("Pridať")');
    await skipCategoryAssignment(page);
    await expect(page.getByText("Položka od Boba")).toBeVisible();

    // Alice (owner) logs in and can delete it. Switch users via in-app
    // navigation rather than calling login() again: login() does a full
    // page.goto("/login"), which in mock mode both re-seeds the in-memory
    // store (wiping "Položka od Boba") and races the just-restored bob
    // session against the fresh login form. A same-page logout + client-side
    // navigation avoids both.
    await openNav(page);
    await page.getByRole("button", { name: /^bob/ }).click();
    // Logout lives on the profile page, not directly in the user menu
    // (see commit c071774) - follow the "Profil" link there first.
    await page.getByRole("link", { name: "Profil" }).click();
    await page.waitForURL("**/profile");
    await page.getByRole("button", { name: "Odhlásiť" }).click();
    await page.waitForURL("**/");
    await page.getByRole("link", { name: "Prihlásenie" }).click();
    await page.getByPlaceholder("e-mailová adresa").fill(ALICE.email);
    await page.getByPlaceholder("heslo").fill(ALICE.password);
    await page.getByRole("button", { name: "Prihlásenie" }).click();
    await page.waitForURL("**/list-editor");
    await page.getByText("Moje zoznamy").waitFor();

    await page.click("text=Nákup");
    await page.waitForSelector("text=Položka od Boba");

    const row = page.locator("text=Položka od Boba").locator("xpath=../..");
    await row.getByRole("button", { name: "delete list item" }).click();
    await page.getByRole("button", { name: "Zmazať", exact: true }).click();

    // the deleted item was uncategorized and never made it into the
    // catalog, so deleting it re-offers the save-to-catalog prompt.
    await expect(page.getByText(/do katalógu\?/)).toBeVisible();
    await page.getByRole("button", { name: "Preskočiť" }).click();

    await expect(page.getByText("Položka od Boba")).toHaveCount(0);
  });

  test("toggling an item done as Bob (non-owner) makes his nickname appear in the history log", async ({
    page,
  }) => {
    await login(page, BOB);
    await page.click("text=Nákup");
    await page.waitForSelector("text=Vajcia");

    const vajciaRow = page.locator("text=Vajcia").locator("xpath=../../..");
    await vajciaRow
      .getByRole("checkbox", { name: "mark list item as done" })
      .click();

    // "Vajcia" has no categoryId, so marking it done offers to assign one
    // first; dismiss it to get back to the row without persisting a category
    // (Bob isn't the item's creator or the list owner, so it wouldn't stick
    // to the shared item anyway).
    await skipCategoryAssignment(page);

    const historyToggle = vajciaRow.getByRole("button", {
      name: "zobraziť históriu položky",
    });
    await expect(historyToggle).toBeVisible();
    await historyToggle.click();

    await expect(vajciaRow.getByText(/^bob/)).toBeVisible();
  });
});

test.describe("solo (non-shared) list item history", () => {
  test("never shows the history affordance, even after toggling items done/undone", async ({
    page,
  }) => {
    await login(page, BOB);
    await page.click("text=Drogéria");
    await page.waitForSelector("text=Zubná pasta");

    const toothpasteRow = page
      .locator("text=Zubná pasta")
      .locator("xpath=../..");
    await toothpasteRow
      .getByRole("checkbox", { name: "mark list item as done" })
      .click();

    // "Zubná pasta" has no categoryId on Bob's solo list, so marking it done
    // offers to assign one first; dismiss it before continuing.
    await skipCategoryAssignment(page);

    // Toggle it back off too, to exercise the undoneBy path as well.
    await toothpasteRow
      .getByRole("checkbox", { name: "mark list item as done" })
      .click();

    await expect(
      page.getByRole("button", { name: "zobraziť históriu položky" }),
    ).toHaveCount(0);
  });
});
