import { test, expect } from "@playwright/test";
import { ALICE, BOB, login, openNav } from "./helpers.js";

// Uses alice's seeded "Darčeky" list (owned solely by her, one uncategorized
// item) rather than "Nákup" (already shared with bob) so the test has an
// unambiguous single "Darčeky" list name to assert on both before and after
// the accept. Category-resolution and catalog-dedup logic on accept already
// has direct coverage in ListEditorPage.test.jsx; this test's job is just to
// prove the cross-page, cross-user wiring works end to end.
test.describe("send a list to another user", () => {
  test("alice sends Darčeky to bob, bob sees the pending invite and accepts it into an independent copy", async ({
    page,
  }) => {
    await login(page, ALICE);
    await page.click("text=Darčeky");
    await page.waitForSelector("text=Sviečka");

    await page.getByLabel("Poslať zoznam").click();
    await expect(
      page.getByRole("heading", { name: "Poslať zoznam" }),
    ).toBeVisible();
    await page.getByPlaceholder("e-mailová adresa").fill(BOB.email);
    // Use exact: true to disambiguate from the icon button's aria-label "Poslať zoznam"
    await page.getByRole("button", { name: "Poslať", exact: true }).click();
    // A confirm step resolves the email to its account and shows who will
    // receive the list (issue #43) before the send actually happens.
    await expect(
      page.getByText("Poslať tento zoznam používateľovi bob?"),
    ).toBeVisible();
    await page.getByText(BOB.email).waitFor();
    await page.getByRole("button", { name: "Poslať", exact: true }).click();
    await expect(page.getByText("Zoznam bol odoslaný")).toBeVisible();
    await page.getByRole("button", { name: "Zatvoriť" }).first().click();

    await openNav(page);
    await page.getByRole("button", { name: /^alice/ }).click();
    await page.getByRole("link", { name: "Profil" }).click();
    await page.waitForURL("**/profile");
    await page.getByRole("button", { name: "Odhlásiť" }).click();
    await page.waitForURL("**/");
    // Switch to bob via inline client-side login (fill email/password directly,
    // not calling login() helper) to avoid a full page.goto("/login") which in
    // mock mode wipes the in-memory store and loses the pending listSend.
    // See item-ownership.spec.js for the same pattern.
    await page.getByRole("link", { name: "Prihlásenie" }).click();
    await page.getByPlaceholder("e-mailová adresa").fill(BOB.email);
    await page.getByPlaceholder("heslo").fill(BOB.password);
    await page.getByRole("button", { name: "Prihlásenie" }).click();
    await page.waitForURL("**/list-editor");
    await page.getByText("Moje zoznamy").waitFor();

    await expect(page.getByText("Čakajúce pozvánky")).toBeVisible();
    await expect(page.getByText("od alice")).toBeVisible();
    await page.getByRole("button", { name: "Prijať" }).click();

    await expect(page.getByText("Čakajúce pozvánky")).not.toBeVisible();

    await page.click("text=Darčeky");
    await page.waitForSelector("text=Sviečka");
  });
});
