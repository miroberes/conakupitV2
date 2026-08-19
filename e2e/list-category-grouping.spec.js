import { test, expect } from "@playwright/test";
import { ALICE, BOB, login, skipCategoryAssignment } from "./helpers.js";

test.describe("list view category grouping and reassignment", () => {
  test("adding a fresh item groups it under the picked category once saved", async ({
    page,
  }) => {
    await login(page, ALICE);
    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    await page
      .getByRole("button", { name: "Pridať novú položku do zoznamu" })
      .click();
    await page.fill("textarea", "Jablká");
    await page.click('button:has-text("Pridať")');

    await expect(
      page.getByRole("heading", { name: "Priradiť do kategórie" }),
    ).toBeVisible();
    await page.getByPlaceholder("Kategória").fill("Ovocie");
    await page.getByRole("button", { name: "Uložiť", exact: true }).click();

    // "Jablká" isn't in Alice's catalog yet, so confirming the category
    // above immediately offers to also save it into the catalog; this test
    // only cares about grouping, so skip that second modal.
    await expect(page.getByText(/do katalógu\?/)).toBeVisible();
    await page.getByRole("button", { name: "Preskočiť" }).click();

    // the new "Ovocie" category heading appears, with "Jablká" grouped under it.
    // Category headings render as a "Name (n)" toggle button, not plain text.
    await expect(
      page.getByRole("button", { name: /^Ovocie/ }),
    ).toBeVisible();
    await expect(page.getByText("Jablká")).toBeVisible();
  });

  test("skipping the catalog prompt groups the item under Nezaradené", async ({
    page,
  }) => {
    await login(page, ALICE);
    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    await page
      .getByRole("button", { name: "Pridať novú položku do zoznamu" })
      .click();
    await page.fill("textarea", "Neznáma vec");
    await page.click('button:has-text("Pridať")');

    await skipCategoryAssignment(page);

    await expect(
      page.getByRole("button", { name: /^Nezaradené/ }).first(),
    ).toBeVisible();
    await expect(page.getByText("Neznáma vec")).toBeVisible();
  });

  test("the list owner can reassign an item's category, and the manage dialog reflects it", async ({
    page,
  }) => {
    await login(page, ALICE);
    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    // "Chlieb" is seeded under alice's "Pekáreň" category; open its edit
    // modal and use the move-category button inside it.
    await page.getByText("Chlieb", { exact: true }).click();
    await page
      .getByRole("button", { name: "presunúť položku do inej kategórie" })
      .click();
    // The item edit form's own submit button and the move-category form's
    // submit button are both labeled "Uložiť" and mounted at once — scope
    // to the move-category form specifically (it has role="group" with an
    // aria-label matching its title).
    const moveForm = page.getByRole("group", { name: "Presunúť do kategórie" });
    await moveForm.getByPlaceholder("Kategória").fill("Mliečne");
    await moveForm.getByRole("button", { name: "Uložiť", exact: true }).click();

    // "Chlieb" now groups under "Mliečne" in the list view
    await expect(
      page.locator("text=Mliečne").locator("xpath=../..").getByText("Chlieb"),
    ).toBeVisible();

    // saving the category move returns to the item edit view (it doesn't
    // close the modal outright); dismiss it to get back to the list view.
    await page.getByRole("button", { name: "Zrušiť" }).click();

    // opening the manage dialog reflects the same move. The underlying
    // (still-mounted) list view also has its own "Mliečne" category-heading
    // button, so scope every subsequent query to the manage dialog itself.
    await page.getByLabel("Vybrať z katalógu").click();
    await page.getByText("Spravovať katalóg").click();
    const manageDialog = page
      .getByRole("heading", { name: "Spravovať katalóg" })
      .locator("xpath=..");
    await manageDialog.getByText(/^Môj katalóg/).click();
    await manageDialog.getByRole("button", { name: /^Mliečne/ }).click();
    await expect(manageDialog.getByText("Chlieb")).toBeVisible();
  });

  test("a non-owner shared-list member does not see the reassign-category control", async ({
    page,
  }) => {
    // bob is a member (not owner) of alice's shared list in the seed data;
    // login as bob and switch to that shared list
    await login(page, BOB);
    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    await expect(
      page.getByRole("button", { name: "presunúť položku do inej kategórie" }),
    ).toHaveCount(0);
  });

  test("a non-owner shared-list member sees the owner's assigned category, not Nezaradené", async ({
    page,
  }) => {
    await login(page, BOB);
    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    await expect(
      page.locator("text=Pekáreň").locator("xpath=../..").getByText("Chlieb"),
    ).toBeVisible();
  });

  test("picking a chip suggestion requires manual category assignment, and the item's category stays independently reassignable", async ({
    page,
  }) => {
    await login(page, ALICE);
    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    // "Maslo" is already in alice's catalog under "Mliečne", but not yet
    // on this list; typing a partial match surfaces it as a chip.
    await page
      .getByRole("button", { name: "Pridať novú položku do zoznamu" })
      .click();
    await page.fill("textarea", "Masl");
    await page.getByRole("button", { name: "Maslo", exact: true }).click();

    // picking the chip prefills the name but still requires manual category
    // assignment via the modal (no automatic category inference from catalog match).
    // "Maslo" is already in the catalog, so this flow does not re-save it —
    // the modal shows the assign-only prompt, not the save-to-catalog one.
    await expect(page.getByText(/do kategórie:/)).toBeVisible();
    await page.getByPlaceholder("Kategória").fill("Mliečne");
    await page.getByRole("button", { name: "Uložiť", exact: true }).click();

    // "Maslo" now appears grouped under "Mliečne"
    await expect(
      page.locator("text=Mliečne").locator("xpath=../..").getByText("Maslo"),
    ).toBeVisible();

    // the item can still be reassigned independently, same as a typed item.
    await page.getByText("Maslo", { exact: true }).click();
    await page
      .getByRole("button", { name: "presunúť položku do inej kategórie" })
      .click();
    const moveForm = page.getByRole("group", { name: "Presunúť do kategórie" });
    await moveForm.getByPlaceholder("Kategória").fill("Iné");
    await moveForm.getByRole("button", { name: "Uložiť", exact: true }).click();

    await expect(
      page.locator("text=Iné").locator("xpath=../..").getByText("Maslo"),
    ).toBeVisible();
  });
});
