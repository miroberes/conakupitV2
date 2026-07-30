import { test, expect } from "@playwright/test";
import { ADMIN, ALICE, BOB, login } from "./helpers.js";

// Scopes down from a category's heading text to its row, so an action
// button (e.g. "pridať položku do kategórie") that appears identically on
// every manageable category can be targeted unambiguously.
function categoryRow(page, name) {
  return page.getByText(name, { exact: true }).locator("xpath=../..");
}

test.describe("catalogue manage view", () => {
  test("alice can edit her own item and manage her own category, but not others'", async ({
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

    // "Mliečne" is alice's own category (seeded: "Maslo" and "Mlieko").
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

    // "Iné" is bob's category and "Novinky" is a system category - both
    // locked for her.
    await expect(
      page.getByRole("img", {
        name: "Túto kategóriu môže upravovať iba jej správca",
      }),
    ).toHaveCount(2);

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

  test("bob cannot manage alice's catalogue items or category", async ({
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

    // "Mliečne" is owned by alice, not bob.
    await page.getByText("Mliečne", { exact: true }).click();

    await expect(
      page.getByRole("button", { name: "upraviť položku katalógu" }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "zmazať položku katalógu" }),
    ).toHaveCount(0);
    // No management controls appear on alice's "Mliečne" row specifically.
    await expect(
      categoryRow(page, "Mliečne").getByRole("button", {
        name: "premenovať kategóriu",
      }),
    ).toHaveCount(0);

    // Bob owns "Iné" himself, so only alice's 3 categories plus the system
    // one are locked for him.
    await expect(
      page.getByRole("img", {
        name: "Túto kategóriu môže upravovať iba jej správca",
      }),
    ).toHaveCount(4);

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

    // Admins can manage every category, so nothing shows a padlock.
    await expect(
      page.getByRole("img", {
        name: "Túto kategóriu môže upravovať iba jej správca",
      }),
    ).toHaveCount(0);

    await page.getByText("Novinky", { exact: true }).click();
    await categoryRow(page, "Novinky")
      .getByRole("button", { name: "pridať položku do kategórie" })
      .click();
    await page.getByRole("textbox").fill("Letná akcia");
    await page.getByText("Uložiť").click();

    await expect(page.getByText("Letná akcia")).toBeVisible();

    await page.getByText("Zatvoriť", { exact: true }).click();
  });
});
