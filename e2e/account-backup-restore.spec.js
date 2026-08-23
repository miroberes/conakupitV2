import { test, expect } from "@playwright/test";
import { ALICE, login, openNav } from "./helpers.js";

// Uses alice's seeded data as-is (owned lists "Nákup" and "Darčeky", owned
// categories "Mliečne", "Pekáreň", and "Drogéria" — the last one unused by
// any item, proving buildBackupPayload includes it anyway) rather than
// creating fresh fixtures —
// buildBackupPayload's filtering/mapping logic already has direct unit
// coverage in accountBackup.test.js; this test's job is just to prove the
// download → parse → restore wiring works end to end in a real browser.
test.describe("account backup & restore", () => {
  test("alice exports her backup, then restores it into a second independent copy of each list", async ({
    page,
  }) => {
    await login(page, ALICE);

    await openNav(page);
    await page.getByRole("button", { name: /^alice/ }).click();
    await page.getByRole("link", { name: "Profil" }).click();
    await expect(page).toHaveURL(/\/profile$/);

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByText("Stiahnuť zálohu").click(),
    ]);
    const downloadPath = await download.path();

    await page.locator('input[type="file"]').setInputFiles(downloadPath);
    await page.getByText("Obnoviť zo zálohy").click();

    await expect(
      page.getByText("Obnovené — zoznamy: 2, položky: 4, kategórie: 3."),
    ).toBeVisible();

    // No in-app link goes straight from /profile to /list-editor; go via
    // the header logo (-> "/") then HomePage's shopping-list link, the
    // same two-hop route a real logged-in user would take. Not
    // page.goto("/list-editor") — that's a full navigation and would wipe
    // the in-memory mock store, undoing the restore above (see
    // send-list.spec.js for the same constraint).
    await page.getByRole("link", { name: "Čo nakúpiť" }).click();
    await expect(page).toHaveURL(/\/$/);
    await page.getByRole("link", { name: "Nákupný zoznam" }).click();
    await page.waitForURL("**/list-editor");
    await page.getByText("Moje zoznamy").waitFor();

    // Both owned lists now appear twice: the original plus the restored copy.
    await expect(page.getByText("Nákup", { exact: true })).toHaveCount(2);
    await expect(page.getByText("Darčeky", { exact: true })).toHaveCount(2);

    // Open the second "Nákup" row (the restored copy — list rows sort
    // alphabetically and ties keep insertion order, so the original comes
    // first). Clicking a list name navigates to its own ListDetailsPage
    // (route added by issue #75) rather than expanding inline, so only one
    // copy's items are ever on screen at once; confirm items, done state,
    // and category survived intact on this page.
    // (Category *dedup* itself — that restoring doesn't create a second
    // "Pekáreň" category record — is proven at the unit level in
    // ProfilePage.test.jsx via the resolveOwnCategoryId call-count
    // assertion; here we just confirm the restored "Chlieb" renders under
    // a single "Pekáreň (1)" group, i.e. the category resolved and
    // rendered correctly on the restored copy.)
    await page.getByText("Nákup", { exact: true }).nth(1).click();
    await expect(
      page.getByRole("heading", { name: "Nákup", level: 1 }),
    ).toBeVisible();
    const mlieko = page.getByText("Mlieko", { exact: true });
    await expect(mlieko).toBeVisible();
    await expect(mlieko).toHaveCSS("text-decoration-line", "line-through");
    await expect(page.getByText("Vajcia", { exact: true })).toBeVisible();
    await expect(page.getByText("Chlieb", { exact: true })).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Pekáreň (1)" }),
    ).toBeVisible();
  });
});
