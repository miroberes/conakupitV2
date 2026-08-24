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
});
