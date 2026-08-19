import { test, expect } from "@playwright/test";
import { ALICE, login, skipCategoryAssignment } from "./helpers.js";

test.describe("route to list details view", () => {
  test("clicking a list navigates to its detail URL and back returns to the overview", async ({
    page,
  }) => {
    await login(page, ALICE);

    await page.click("text=Nákup");
    await page.waitForURL("**/list-editor/mock-alice/nakup");
    await expect(page.getByText("Chlieb")).toBeVisible();

    await page.getByRole("button", { name: "Späť na všetky zoznamy" }).click();
    await page.waitForURL("**/list-editor");
    await expect(page.getByText("Moje zoznamy")).toBeVisible();
  });

  test("navigating directly to an unknown slug shows a 404 message and redirects back", async ({
    page,
  }) => {
    await login(page, ALICE);

    await page.goto("/list-editor/mock-alice/does-not-exist");
    await expect(page.getByText("Zoznam nebol nájdený")).toBeVisible();

    await page.waitForURL("**/list-editor", { timeout: 5000 });
    await expect(page.getByText("Moje zoznamy")).toBeVisible();
  });

  test("list actions (share, rename) are available from the detail view", async ({
    page,
  }) => {
    await login(page, ALICE);
    await page.click("text=Nákup");
    await page.waitForURL("**/list-editor/mock-alice/nakup");

    await page.getByLabel("Zdieľať zoznam").click();
    await expect(
      page.getByRole("heading", { name: "Zdieľať zoznam" }),
    ).toBeVisible();
    // Every modal has both an icon-only X close button and a footer text
    // close button, both accessible-named "Zatvoriť" (see e2e/send-list.spec.js
    // for the same pattern) — .first() picks either one, either is fine here.
    await page.getByRole("button", { name: "Zatvoriť" }).first().click();

    await page.getByLabel("Upraviť názov zoznamu").click();
    await page.getByRole("textbox").fill("Nákup 2");
    await page.getByRole("button", { name: "Uložiť zmeny" }).click();

    await page.waitForURL("**/list-editor/mock-alice/nakup-2");
    await expect(page.getByRole("heading", { name: "Nákup 2" })).toBeVisible();
  });

  test("deleting an empty list from the detail view returns to the overview", async ({
    page,
  }) => {
    await login(page, ALICE);

    await page.getByRole("button", { name: "Vytvoriť nový zoznam" }).click();
    await page.getByRole("textbox").fill("Dočasný zoznam");
    await page.getByRole("button", { name: "Pridať zoznam" }).click();
    await expect(page.getByText("Dočasný zoznam")).toBeVisible();

    await page.click("text=Dočasný zoznam");
    await page.waitForURL("**/list-editor/mock-alice/docasny-zoznam");

    await page.getByLabel("Zmazať zoznam").click();
    await page.getByRole("button", { name: "Zmazať", exact: true }).click();

    await page.waitForURL("**/list-editor");
    await expect(page.getByText("Dočasný zoznam")).toHaveCount(0);
  });

  test("deleting a list with items shows the warning step, then the confirm step, and removes the list and its items", async ({
    page,
  }) => {
    await login(page, ALICE);

    await page.getByRole("button", { name: "Vytvoriť nový zoznam" }).click();
    await page.getByRole("textbox").fill("Zoznam na zmazanie");
    await page.getByRole("button", { name: "Pridať zoznam" }).click();
    await page.click("text=Zoznam na zmazanie");
    await page.waitForURL("**/list-editor/mock-alice/zoznam-na-zmazanie");

    // Add two items; each triggers an assign-category prompt since neither
    // matches anything in Alice's catalog — skip both to keep this list's
    // items out of the catalog, so a later untouched-catalog check is
    // meaningful.
    await page
      .getByRole("button", { name: "Pridať novú položku do zoznamu" })
      .click();
    await page.fill("textarea", "Testovacia položka 1");
    await page.click('button:has-text("Pridať")');
    await skipCategoryAssignment(page);

    await page
      .getByRole("button", { name: "Pridať novú položku do zoznamu" })
      .click();
    await page.fill("textarea", "Testovacia položka 2");
    await page.click('button:has-text("Pridať")');
    await skipCategoryAssignment(page);

    // Mark one item done, and add a note to the other, so the delete
    // warning has both a nonzero done/undone split and a note to cascade.
    const item1Row = page
      .locator("text=Testovacia položka 1")
      .locator("xpath=../..");
    await item1Row
      .getByRole("checkbox", { name: "mark list item as done" })
      .click();
    // Marking an item done that has no category assigned offers to assign
    // one first — skip it too.
    await skipCategoryAssignment(page);

    const item2Row = page
      .locator("text=Testovacia položka 2")
      .locator("xpath=../..");
    await item2Row.getByRole("button", { name: "diskusia k položke" }).click();
    await page.getByPlaceholder("Napíšte poznámku...").fill("Skús eshop X");
    await page.getByText("Pridať poznámku").click();
    await expect(
      page.getByPlaceholder("Napíšte poznámku..."),
    ).toHaveCount(0);

    await page.getByLabel("Zmazať zoznam").click();

    const warningDialog = page.getByText("Zoznam obsahuje položky");
    await expect(warningDialog).toBeVisible();
    await expect(page.getByText(/Ukončené: 1/)).toBeVisible();
    await expect(page.getByText(/Neukončené: 1/)).toBeVisible();

    await page.getByRole("button", { name: "Pokračovať" }).click();
    await expect(warningDialog).toHaveCount(0);

    const confirmDialog = page.getByText(/Naozaj chcete zmazať/);
    await expect(confirmDialog).toBeVisible();

    await page.getByRole("button", { name: "Zmazať", exact: true }).click();

    await page.waitForURL("**/list-editor");
    await expect(page.getByText("Zoznam na zmazanie")).toHaveCount(0);

    // Neither item was ever saved to the catalog, so re-adding either name
    // to a different list still offers the assign-category prompt instead
    // of silently finding it — confirming the deleted list's items didn't
    // leak into (or get pulled from) the shared catalog.
    await page.getByRole("button", { name: "Vytvoriť nový zoznam" }).click();
    await page.getByRole("textbox").fill("Overovací zoznam");
    await page.getByRole("button", { name: "Pridať zoznam" }).click();
    await page.click("text=Overovací zoznam");
    await page.waitForURL("**/list-editor/mock-alice/overovaci-zoznam");
    await page
      .getByRole("button", { name: "Pridať novú položku do zoznamu" })
      .click();
    await page.fill("textarea", "Testovacia položka 1");
    await page.click('button:has-text("Pridať")');
    await expect(
      page.getByRole("heading", { name: "Priradiť do kategórie" }),
    ).toBeVisible();
  });
});
