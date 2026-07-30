import { test, expect } from "@playwright/test";
import { ADMIN, ALICE, BOB, login } from "./helpers.js";

// Scopes down from a category's heading text to its row, so an action
// button (e.g. "pridať položku do kategórie") that appears identically on
// every manageable category can be targeted unambiguously.
function categoryRow(page, name) {
  return page.getByText(name, { exact: true }).locator("xpath=../..");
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
  test("alice can edit her own item and manage her own categories, but not the system one", async ({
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
    await page.getByText("Môj katalóg", { exact: true }).click();
    await page.getByText("Mliečne", { exact: true }).click();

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

    // "Iné" (bob's) is not shown to her at all; "Novinky" (system) is
    // shown but locked.
    await expect(page.getByText("Iné", { exact: true })).toHaveCount(0);
    await page.getByText("Systémový katalóg", { exact: true }).click();
    await expect(page.getByText("Novinky", { exact: true })).toBeVisible();
    await expect(
      page.getByRole("img", {
        name: "Túto kategóriu môže upravovať iba jej správca",
      }),
    ).toHaveCount(1);

    await page.getByText("Zatvoriť", { exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Spravovať katalóg" }),
    ).toHaveCount(0);
  });

  test("alice can create her own category, add an item to it, rename it, and delete it", async ({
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

    await page.getByText("Môj katalóg", { exact: true }).click();
    await expect(page.getByText("Zelenina", { exact: true })).toBeVisible();
    await page.getByText("Zelenina", { exact: true }).click();

    await categoryRow(page, "Zelenina")
      .getByRole("button", { name: "pridať položku do kategórie" })
      .click();
    await page.getByRole("textbox").fill("Mrkva");
    await page.getByText("Uložiť").click();

    await expect(page.getByText("Mrkva")).toBeVisible();

    await categoryRow(page, "Zelenina")
      .getByRole("button", { name: "premenovať kategóriu" })
      .click();
    await page.getByRole("textbox").fill("Čerstvá zelenina");
    await page.getByText("Uložiť").click();

    await expect(
      page.getByText("Čerstvá zelenina", { exact: true }),
    ).toBeVisible();

    await categoryRow(page, "Čerstvá zelenina")
      .getByRole("button", { name: "zmazať kategóriu" })
      .click();
    await page.getByRole("button", { name: "Zmazať", exact: true }).click();

    await expect(
      page.getByText("Čerstvá zelenina", { exact: true }),
    ).toHaveCount(0);

    await page.getByText("Zatvoriť", { exact: true }).click();
  });

  test("bob only sees his own category and the (locked) system category, never alice's", async ({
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
    await page.getByText("Môj katalóg", { exact: true }).click();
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
    await expect(page.getByText("Iné", { exact: true })).toBeVisible();
    await expect(
      categoryRow(page, "Iné").getByRole("button", {
        name: "premenovať kategóriu",
      }),
    ).toBeVisible();

    // The system category shows up too, but locked.
    await page.getByText("Systémový katalóg", { exact: true }).click();
    await expect(page.getByText("Novinky", { exact: true })).toBeVisible();
    await expect(
      page.getByRole("img", {
        name: "Túto kategóriu môže upravovať iba jej správca",
      }),
    ).toHaveCount(1);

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
    await page.getByText("Môj katalóg", { exact: true }).click();
    await expect(
      catalogModal(page).getByText("Mliečne", { exact: true }),
    ).toHaveCount(0);
    await expect(
      catalogModal(page).getByText("Iné", { exact: true }),
    ).toHaveCount(0);

    await page.getByText("Systémový katalóg", { exact: true }).click();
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
    await page.getByText("Novinky", { exact: true }).click();
    await expect(page.getByText("Letná akcia")).toBeVisible();

    await page.getByText("Zatvoriť", { exact: true }).click();
  });
});
