import { test, expect } from "@playwright/test";
import { ALICE, login } from "./helpers.js";

async function openNakup(page) {
  await login(page, ALICE);
  await page.click("text=Nákup");
  await page.waitForSelector("text=Chlieb");
}

async function openAddForm(page) {
  await page
    .getByRole("button", { name: "Pridať novú položku do zoznamu" })
    .click();
}

test.describe("add multiple items at once", () => {
  test("blocks the whole batch when one line duplicates an existing item", async ({
    page,
  }) => {
    await openNakup(page);
    await openAddForm(page);

    await page.fill("textarea", "Maslo\nChlieb\nVajcia");
    await page.getByRole("button", { name: "Pridať", exact: true }).click();

    await expect(
      page.getByText('Riadok "Chlieb" sa už v zozname nachádza.'),
    ).toBeVisible();
    // Not `getByText("Maslo")).toHaveCount(0)`: React renders a controlled
    // <textarea>'s value as a child text node, so the still-open textarea
    // (value "Maslo\nChlieb\nVajcia") itself matches that locator — the
    // assertion would always find 1 match regardless of whether an item
    // was created. Assert on the checkbox count instead: the list started
    // with exactly 3 items (Mlieko, Chlieb, Vajcia per the mock seed), so
    // an unchanged count proves nothing was created.
    await expect(
      page.getByRole("checkbox", { name: "mark list item as done" }),
    ).toHaveCount(3);
    await expect(page.locator("textarea")).toHaveValue(
      "Maslo\nChlieb\nVajcia",
    );
  });

  test("adds a clean multi-line batch end-to-end via the review modal", async ({
    page,
  }) => {
    await openNakup(page);
    await openAddForm(page);

    await page.fill("textarea", "Syr\nRožky");
    await page.getByRole("button", { name: "Pridať", exact: true }).click();

    await expect(
      page.getByRole("heading", { name: "Priradiť kategórie novým položkám" }),
    ).toBeVisible();
    await expect(page.getByText(/Syr/)).toBeVisible();
    await expect(page.getByText(/Rožky/)).toBeVisible();

    await page.getByPlaceholder("Kategória").fill("Pekáreň");
    await page.getByRole("button", { name: "Pridať", exact: true }).click();

    await expect(
      page.getByRole("heading", { name: "Priradiť kategórie novým položkám" }),
    ).toHaveCount(0);
    await expect(page.getByText("Syr")).toBeVisible();
    await expect(page.getByText("Rožky")).toBeVisible();
  });

  test("confirming a batch under a brand-new category name creates exactly one catalog category, not one per unmatched line (regression: issue #192 review finding 1)", async ({
    page,
  }) => {
    await openNakup(page);
    await openAddForm(page);

    // "Lupienky", "Rožok", "Džem" aren't in Alice's catalog yet, so all 3
    // land in the "unmatched" bucket of the batch review modal.
    await page.fill("textarea", "Lupienky\nRožok\nDžem");
    await page.getByRole("button", { name: "Pridať", exact: true }).click();

    await expect(
      page.getByRole("heading", { name: "Priradiť kategórie novým položkám" }),
    ).toBeVisible();

    await page.getByPlaceholder("Kategória").fill("Raňajky");
    await page.getByRole("button", { name: "Pridať", exact: true }).click();

    await expect(
      page.getByRole("heading", { name: "Priradiť kategórie novým položkám" }),
    ).toHaveCount(0);

    // The list items themselves always land under a single, correctly
    // pre-resolved category id even under the pre-fix bug (see finding 1's
    // writeup), so the regression is only visible in the *catalog*: a
    // duplicate-category bug creates one "Raňajky" category doc per
    // unmatched line (3 here) because each per-line catalog write
    // re-resolves the category name against a stale categories snapshot.
    // Open the manage-catalog view and assert only one "Raňajky" heading
    // exists there, with all 3 items grouped under it.
    await page.getByLabel("Vybrať z katalógu").click();
    await page.getByText("Spravovať katalóg").click();
    const manageDialog = page
      .getByRole("heading", { name: "Spravovať katalóg" })
      .locator("xpath=..");
    await manageDialog.getByText(/^Môj katalóg/).click();

    await expect(
      manageDialog.getByRole("button", { name: /^Raňajky/ }),
    ).toHaveCount(1);
    await expect(
      manageDialog.getByRole("button", { name: /^Raňajky \(3\)/ }),
    ).toBeVisible();
  });
});
