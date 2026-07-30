import { test, expect } from "@playwright/test";
import { ALICE, BOB, login } from "./helpers.js";

test.describe("catalogue manage view", () => {
  test("alice can edit and delete her own catalogue item", async ({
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

    // "Mliečne" category starts collapsed; expand it to reveal its items
    // (seeded: "Maslo" and "Mlieko", alice owns both).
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

    // Alice is not an admin, so she can't rename the category itself.
    await expect(
      page.getByRole("button", { name: "premenovať kategóriu" }),
    ).toHaveCount(0);

    await page
      .getByRole("button", { name: "zmazať položku katalógu" })
      .first()
      .click();
    await page.getByRole("button", { name: "Zmazať", exact: true }).click();

    await expect(page.getByText("Maslo bezlaktózové")).toHaveCount(0);

    await page.getByText("Zatvoriť", { exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Spravovať katalóg" }),
    ).toHaveCount(0);
  });

  test("bob cannot manage alice's catalogue items", async ({ page }) => {
    await login(page, BOB);

    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    await page.getByLabel("Vybrať z katalógu").click();
    await page.getByText("Spravovať katalóg").click();

    await expect(
      page.getByRole("heading", { name: "Spravovať katalóg" }),
    ).toBeVisible();

    // "Mliečne" category starts collapsed; expand it to reveal its items
    // (seeded: "Maslo" and "Mlieko", both owned by alice, not bob).
    await page.getByText("Mliečne", { exact: true }).click();

    await expect(
      page.getByRole("button", { name: "upraviť položku katalógu" }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "zmazať položku katalógu" }),
    ).toHaveCount(0);

    await page.getByText("Zatvoriť", { exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Spravovať katalóg" }),
    ).toHaveCount(0);
  });
});
