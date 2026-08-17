import { test, expect } from "@playwright/test";
import { ADMIN, ALICE, BOB, login } from "./helpers.js";

// Category and catalog-section headings show a "(n)" count suffix, so
// exact-text matches need to tolerate it instead of hardcoding a number.
function headingPattern(name) {
  return new RegExp(`^${name} \\(\\d+\\)$`);
}

// Scopes down from a category's heading text to its row, so an action
// button (e.g. "pridať položku do kategórie") that appears identically on
// every manageable category can be targeted unambiguously.
function categoryRow(page, name) {
  return page.getByText(headingPattern(name)).locator("xpath=../..");
}

// Scopes queries to the "Spravovať katalóg" dialog, since some category
// names (e.g. "Drogéria") collide with seeded shopping-list names that
// stay present in the page behind the modal.
function catalogModal(page) {
  return page
    .getByRole("heading", { name: "Spravovať katalóg" })
    .locator("xpath=../..");
}

test.describe("catalogue manage view", () => {
  test("alice can edit her own item and manage her own categories; the system catalog stays hidden from her", async ({
    page,
  }) => {
    await login(page, ALICE);

    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    await page.getByLabel("Vybrať z katalógu").click();
    await page.getByText("Spravovať katalóg").click();

    await expect(
      page.getByRole("heading", { name: "Spravovať katalóg" }),
    ).toBeVisible();

    // "Mliečne" is one of alice's own categories (seeded: "Maslo" and "Mlieko").
    await page.getByText(headingPattern("Môj katalóg")).click();
    await page.getByText(headingPattern("Mliečne")).click();

    await page
      .getByRole("button", { name: "upraviť položku katalógu" })
      .first()
      .click();
    // Editing an item only exposes its text, not its category.
    await expect(page.getByRole("textbox")).toHaveCount(1);
    const textInput = page.getByRole("textbox").first();
    await textInput.fill("Maslo bezlaktózové");
    await page.getByText("Uložiť").click();

    await expect(page.getByText("Maslo bezlaktózové")).toBeVisible();

    await page
      .getByRole("button", { name: "zmazať položku katalógu" })
      .first()
      .click();
    await page.getByRole("button", { name: "Zmazať", exact: true }).click();

    await expect(page.getByText("Maslo bezlaktózové")).toHaveCount(0);

    // She owns "Mliečne", "Pekáreň", and "Drogéria", so she gets
    // rename/delete/add-item controls on each of them.
    await expect(
      page.getByRole("button", { name: "premenovať kategóriu" }),
    ).toHaveCount(3);

    // "Iné" (bob's) is never shown to her, and non-admins never see the
    // system catalog section at all, even though "Novinky" exists.
    await expect(page.getByText("Iné", { exact: true })).toHaveCount(0);
    await expect(
      page.getByText(/^Systémový katalóg/),
    ).toHaveCount(0);

    await page.getByText("Zatvoriť", { exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Spravovať katalóg" }),
    ).toHaveCount(0);
  });

  test("alice can create her own category, add an item to it, rename it, and delete it once it's empty", async ({
    page,
  }) => {
    await login(page, ALICE);

    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    await page.getByLabel("Vybrať z katalógu").click();
    await page.getByText("Spravovať katalóg").click();

    await page.getByText("+ Nová kategória", { exact: true }).click();
    await page.getByPlaceholder("Kategória").fill("Zelenina");
    await page.getByText("Vytvoriť kategóriu").click();

    // Creating the category auto-expands "Môj katalóg", revealing it
    // without needing to click the section heading first.
    await expect(page.getByText(headingPattern("Zelenina"))).toBeVisible();
    await page.getByText(headingPattern("Zelenina")).click();

    await categoryRow(page, "Zelenina")
      .getByRole("button", { name: "pridať položku do kategórie" })
      .click();
    // Adding an item must not make the category name disappear.
    await expect(page.getByText(headingPattern("Zelenina"))).toBeVisible();
    await page.getByRole("textbox").fill("Mrkva");
    await page.getByText("Uložiť").click();

    await expect(page.getByText("Mrkva")).toBeVisible();

    await categoryRow(page, "Zelenina")
      .getByRole("button", { name: "premenovať kategóriu" })
      .click();
    await page.getByRole("textbox").fill("Čerstvá zelenina");
    await page.getByText("Uložiť").click();

    await expect(
      page.getByText(headingPattern("Čerstvá zelenina")),
    ).toBeVisible();

    // The category still contains "Mrkva", so deleting it must be blocked.
    await categoryRow(page, "Čerstvá zelenina")
      .getByRole("button", { name: "zmazať kategóriu" })
      .click();
    await expect(
      page.getByRole("button", { name: "Zmazať", exact: true }),
    ).toHaveCount(0);
    await expect(page.getByText(/nie je prázdna/)).toBeVisible();

    // Removing its only item unblocks deletion.
    await page
      .getByRole("button", { name: "zmazať položku katalógu" })
      .click();
    await page.getByRole("button", { name: "Zmazať", exact: true }).click();
    await expect(page.getByText("Mrkva")).toHaveCount(0);

    await categoryRow(page, "Čerstvá zelenina")
      .getByRole("button", { name: "zmazať kategóriu" })
      .click();
    await page.getByRole("button", { name: "Zmazať", exact: true }).click();

    await expect(
      page.getByText(headingPattern("Čerstvá zelenina")),
    ).toHaveCount(0);

    await page.getByText("Zatvoriť", { exact: true }).click();
  });

  test("bob only sees his own category, never alice's or the system catalog", async ({
    page,
  }) => {
    await login(page, BOB);

    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    await page.getByLabel("Vybrať z katalógu").click();
    await page.getByText("Spravovať katalóg").click();

    await expect(
      page.getByRole("heading", { name: "Spravovať katalóg" }),
    ).toBeVisible();

    // Alice's categories never appear for bob at all.
    await page.getByText(headingPattern("Môj katalóg")).click();
    await expect(
      catalogModal(page).getByText("Mliečne", { exact: true }),
    ).toHaveCount(0);
    await expect(
      catalogModal(page).getByText("Pekáreň", { exact: true }),
    ).toHaveCount(0);
    // "Drogéria" also happens to be the name of one of bob's own shopping
    // lists, which stays present in the page behind the modal - scoping to
    // the modal avoids that collision.
    await expect(
      catalogModal(page).getByText("Drogéria", { exact: true }),
    ).toHaveCount(0);

    // He owns "Iné" himself, so it's unlocked for him.
    await expect(page.getByText(headingPattern("Iné"))).toBeVisible();
    await expect(
      categoryRow(page, "Iné").getByRole("button", {
        name: "premenovať kategóriu",
      }),
    ).toBeVisible();

    // Non-admins never see the system catalog section at all.
    await expect(
      page.getByText(/^Systémový katalóg/),
    ).toHaveCount(0);

    await page.getByText("Zatvoriť", { exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Spravovať katalóg" }),
    ).toHaveCount(0);
  });

  test("admin can add an item to the system category, which is unlocked for them", async ({
    page,
  }) => {
    await login(page, ADMIN);

    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    await page.getByLabel("Vybrať z katalógu").click();
    await page.getByText("Spravovať katalóg").click();

    // Admin doesn't browse into alice's or bob's personal categories here.
    await page.getByText(headingPattern("Môj katalóg")).click();
    await expect(
      catalogModal(page).getByText("Mliečne", { exact: true }),
    ).toHaveCount(0);
    await expect(
      catalogModal(page).getByText("Iné", { exact: true }),
    ).toHaveCount(0);

    await page.getByText(headingPattern("Systémový katalóg")).click();
    // The system category is unlocked for the admin who owns it.
    await expect(
      page.getByRole("img", {
        name: "Túto kategóriu môže upravovať iba jej správca",
      }),
    ).toHaveCount(0);

    await categoryRow(page, "Novinky")
      .getByRole("button", { name: "pridať položku do kategórie" })
      .click();
    await page.getByRole("textbox").fill("Letná akcia");
    await page.getByText("Uložiť").click();

    // Expand the category itself to reveal its (now non-empty) item list.
    await page.getByText(headingPattern("Novinky")).click();
    await expect(page.getByText("Letná akcia")).toBeVisible();

    await page.getByText("Zatvoriť", { exact: true }).click();
  });

  test("alice can search across her catalog and edit an item from the flat results", async ({
    page,
  }) => {
    await login(page, ALICE);

    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    await page.getByLabel("Vybrať z katalógu").click();
    await page.getByText("Spravovať katalóg").click();

    const modal = catalogModal(page);
    await modal.getByPlaceholder("Hľadať v katalógu").fill("M");

    // Matched by the items' own text beginning with "M" - the owning
    // category's name alone no longer matches.
    await expect(modal.getByText("Mlieko")).toBeVisible();
    await expect(modal.getByText("Maslo")).toBeVisible();
    await expect(modal.getByText("Chlieb")).toHaveCount(0);

    // Results are sorted by text, so "Maslo" (M-a...) sorts before
    // "Mlieko" (M-l...) - its edit button is first.
    await modal
      .getByRole("button", { name: "upraviť položku katalógu" })
      .first()
      .click();
    await modal.getByRole("textbox").first().fill("Maslo bezlaktózové");
    await modal.getByText("Uložiť").click();

    await expect(modal.getByText("Maslo bezlaktózové")).toBeVisible();

    // Clearing the search box reverts to the (still-collapsed) accordion.
    await modal.getByPlaceholder("Hľadať v katalógu").fill("");
    await expect(page.getByText(headingPattern("Môj katalóg"))).toBeVisible();

    await page.getByText("Zatvoriť", { exact: true }).click();
  });
});
