// e2e/item-notes.spec.js
import { test, expect } from "@playwright/test";
import { ALICE, BOB, login, openNav, skipCategoryAssignment } from "./helpers.js";

test.describe("item notes", () => {
  test("a shared member adds a note, the author sees and deletes it, and the list owner can also delete it (owner override)", async ({
    page,
  }) => {
    await login(page, BOB);
    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    const chliebRow = page.locator("text=Chlieb").locator("xpath=../..");
    await chliebRow.getByRole("button", { name: "diskusia k položke" }).click();

    await expect(page.getByText("Zatiaľ žiadne poznámky")).toBeVisible();

    await page.getByPlaceholder("Napíšte poznámku...").fill("Skús eshop X");
    await page.getByText("Pridať poznámku").click();

    // Submitting a note now auto-closes the modal.
    await expect(
      page.getByPlaceholder("Napíšte poznámku..."),
    ).toHaveCount(0);

    // Reopen to confirm the note saved. The note renders its author's
    // nickname (the mock seed's bob account is nicknamed "bob"), not email —
    // anchor the regex to the " – <relative time>" suffix that follows it in
    // the same text node, so this doesn't also match Bob's nav/menu button
    // elsewhere on the page.
    await chliebRow.getByRole("button", { name: "diskusia k položke" }).click();
    await expect(page.getByText("Skús eshop X")).toBeVisible();
    await expect(page.getByText(/^bob\s+–/)).toBeVisible();

    // Bob authored this note, so he can delete it himself.
    await expect(
      page.getByRole("button", { name: "zmazať poznámku" }),
    ).toBeVisible();

    await page.getByText("Zatvoriť").click();

    // Switch to Alice (list owner) and confirm she sees Bob's note and can
    // also delete it (owner override), without deleting it yet.
    await openNav(page);
    await page.getByRole("button", { name: /^bob/ }).click();
    // Logout lives on the profile page, not directly in the user menu
    // (see commit c071774) - follow the "Profil" link there first.
    await page.getByRole("link", { name: "Profil" }).click();
    await page.waitForURL("**/profile");
    await page.getByRole("button", { name: "Odhlásiť" }).click();
    await page.waitForURL("**/");
    await page.getByRole("link", { name: "Prihlásenie" }).click();
    await page.getByPlaceholder("e-mailová adresa").fill(ALICE.email);
    await page.getByPlaceholder("heslo").fill(ALICE.password);
    await page.getByRole("button", { name: "Prihlásenie" }).click();
    await page.waitForURL("**/list-editor");
    await page.getByText("Moje zoznamy").waitFor();
    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    const chliebRowAsAlice = page.locator("text=Chlieb").locator("xpath=../..");
    await chliebRowAsAlice
      .getByRole("button", { name: "diskusia k položke" })
      .click();

    await expect(page.getByText("Skús eshop X")).toBeVisible();
    await page.getByRole("button", { name: "zmazať poznámku" }).click();
    // Deleting a note requires confirmation via the shared DeleteModal.
    await page.getByRole("button", { name: "Zmazať", exact: true }).click();

    await expect(page.getByText("Zatiaľ žiadne poznámky")).toBeVisible();
  });

  test("deleting an item removes its notes too", async ({ page }) => {
    // Alice is the list owner, so she can delete "Vajcia" directly (it has
    // no createdBy in the seed data, so only the owner may delete it).
    await login(page, ALICE);
    await page.click("text=Nákup");
    await page.waitForSelector("text=Vajcia");

    const vajciaRow = page.locator("text=Vajcia").locator("xpath=../..");
    await vajciaRow.getByRole("button", { name: "diskusia k položke" }).click();
    await page.getByPlaceholder("Napíšte poznámku...").fill("Bio vajcia");
    await page.getByText("Pridať poznámku").click();

    // Submitting a note now auto-closes the modal; reopen to confirm it saved.
    await vajciaRow.getByRole("button", { name: "diskusia k položke" }).click();
    await expect(page.getByText("Bio vajcia")).toBeVisible();
    await page.getByText("Zatvoriť").click();

    await vajciaRow.getByRole("button", { name: "delete list item" }).click();
    await page.getByRole("button", { name: "Zmazať", exact: true }).click();
    await expect(page.getByText(/do katalógu\?/)).toBeVisible();
    await page.getByRole("button", { name: "Preskočiť" }).click();

    await expect(page.getByText("Vajcia")).toHaveCount(0);
    // Re-add an item with the same text to confirm no orphaned note carries
    // over onto a fresh item sharing the same display text.
    await page
      .getByRole("button", { name: "Pridať novú položku do zoznamu" })
      .click();
    await page.fill("textarea", "Vajcia");
    await page.click('button:has-text("Pridať")');
    await skipCategoryAssignment(page);

    const newVajciaRow = page.locator("text=Vajcia").locator("xpath=../..");
    await newVajciaRow
      .getByRole("button", { name: "diskusia k položke" })
      .click();
    await expect(page.getByText("Zatiaľ žiadne poznámky")).toBeVisible();
  });

  test("unread notification dot reflects new notes, clears on view, and can be manually re-flagged", async ({
    page,
  }) => {
    await login(page, BOB);
    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    let chliebRow = page.locator("text=Chlieb").locator("xpath=../..");
    await chliebRow.getByRole("button", { name: "diskusia k položke" }).click();
    await page.getByPlaceholder("Napíšte poznámku...").fill("Skús eshop X");
    await page.getByText("Pridať poznámku").click();

    // Bob authored the note himself, so no dot appears for him.
    await expect(
      chliebRow
        .getByRole("button", { name: "diskusia k položke" })
        .getByTestId("unread-dot"),
    ).toHaveCount(0);

    // Switch to Alice.
    await openNav(page);
    await page.getByRole("button", { name: /^bob/ }).click();
    // Logout lives on the profile page, not directly in the user menu
    // (see commit c071774) - follow the "Profil" link there first.
    await page.getByRole("link", { name: "Profil" }).click();
    await page.waitForURL("**/profile");
    await page.getByRole("button", { name: "Odhlásiť" }).click();
    await page.waitForURL("**/");
    await page.getByRole("link", { name: "Prihlásenie" }).click();
    await page.getByPlaceholder("e-mailová adresa").fill(ALICE.email);
    await page.getByPlaceholder("heslo").fill(ALICE.password);
    await page.getByRole("button", { name: "Prihlásenie" }).click();
    await page.waitForURL("**/list-editor");
    await page.getByText("Moje zoznamy").waitFor();
    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    chliebRow = page.locator("text=Chlieb").locator("xpath=../..");
    await expect(
      chliebRow
        .getByRole("button", { name: "diskusia k položke" })
        .getByTestId("unread-dot"),
    ).toBeVisible();

    await chliebRow.getByRole("button", { name: "diskusia k položke" }).click();
    await expect(page.getByText("Skús eshop X")).toBeVisible();
    await page.getByText("Zatvoriť").click();

    await expect(
      chliebRow
        .getByRole("button", { name: "diskusia k položke" })
        .getByTestId("unread-dot"),
    ).toHaveCount(0);

    // Switch back to Bob to add a second note.
    await openNav(page);
    await page.getByRole("button", { name: /^alice/ }).click();
    // Logout lives on the profile page, not directly in the user menu
    // (see commit c071774) - follow the "Profil" link there first.
    await page.getByRole("link", { name: "Profil" }).click();
    await page.waitForURL("**/profile");
    await page.getByRole("button", { name: "Odhlásiť" }).click();
    await page.waitForURL("**/");
    await page.getByRole("link", { name: "Prihlásenie" }).click();
    await page.getByPlaceholder("e-mailová adresa").fill(BOB.email);
    await page.getByPlaceholder("heslo").fill(BOB.password);
    await page.getByRole("button", { name: "Prihlásenie" }).click();
    await page.waitForURL("**/list-editor");
    await page.getByText("Moje zoznamy").waitFor();
    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    chliebRow = page.locator("text=Chlieb").locator("xpath=../..");
    await chliebRow.getByRole("button", { name: "diskusia k položke" }).click();
    await page.getByPlaceholder("Napíšte poznámku...").fill("Radšej lacnejšie");
    await page.getByText("Pridať poznámku").click();

    // Switch back to Alice.
    await openNav(page);
    await page.getByRole("button", { name: /^bob/ }).click();
    // Logout lives on the profile page, not directly in the user menu
    // (see commit c071774) - follow the "Profil" link there first.
    await page.getByRole("link", { name: "Profil" }).click();
    await page.waitForURL("**/profile");
    await page.getByRole("button", { name: "Odhlásiť" }).click();
    await page.waitForURL("**/");
    await page.getByRole("link", { name: "Prihlásenie" }).click();
    await page.getByPlaceholder("e-mailová adresa").fill(ALICE.email);
    await page.getByPlaceholder("heslo").fill(ALICE.password);
    await page.getByRole("button", { name: "Prihlásenie" }).click();
    await page.waitForURL("**/list-editor");
    await page.getByText("Moje zoznamy").waitFor();
    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    chliebRow = page.locator("text=Chlieb").locator("xpath=../..");
    await expect(
      chliebRow
        .getByRole("button", { name: "diskusia k položke" })
        .getByTestId("unread-dot"),
    ).toBeVisible();

    await chliebRow.getByRole("button", { name: "diskusia k položke" }).click();
    await expect(page.getByText("Radšej lacnejšie")).toBeVisible();
    await page.getByText("označiť ako neprečítané").click();

    // markNotesUnreadAndClose closes the modal as a side effect.
    await expect(
      page.getByPlaceholder("Napíšte poznámku..."),
    ).toHaveCount(0);
  });

  test("a cross-list unread-notes indicator appears on the burger/user menu, and clicking an entry jumps to and clears it", async ({
    page,
  }) => {
    await login(page, BOB);
    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    const chliebRow = page.locator("text=Chlieb").locator("xpath=../..");
    await chliebRow.getByRole("button", { name: "diskusia k položke" }).click();
    await page.getByPlaceholder("Napíšte poznámku...").fill("Skús eshop X");
    await page.getByText("Pridať poznámku").click();

    // Switch to Alice, and have her open the unrelated "Darčeky" list.
    await openNav(page);
    await page.getByRole("button", { name: /^bob/ }).click();
    // Logout lives on the profile page, not directly in the user menu
    // (see commit c071774) - follow the "Profil" link there first.
    await page.getByRole("link", { name: "Profil" }).click();
    await page.waitForURL("**/profile");
    await page.getByRole("button", { name: "Odhlásiť" }).click();
    await page.waitForURL("**/");
    await page.getByRole("link", { name: "Prihlásenie" }).click();
    await page.getByPlaceholder("e-mailová adresa").fill(ALICE.email);
    await page.getByPlaceholder("heslo").fill(ALICE.password);
    await page.getByRole("button", { name: "Prihlásenie" }).click();
    await page.waitForURL("**/list-editor");
    await page.getByText("Moje zoznamy").waitFor();
    await page.click("text=Darčeky");
    await page.waitForSelector("text=Sviečka");

    // Whichever trigger this viewport shows (burger on mobile, avatar on
    // desktop) picks up the dot without a page reload.
    const burgerTrigger = page.getByRole("button", { name: "Menu" });
    const isMobile = await burgerTrigger.isVisible();
    const trigger = isMobile
      ? burgerTrigger
      : page.getByRole("button", { name: /^alice/ });
    await expect(trigger.getByTestId("unread-dot")).toBeVisible();

    // Opening the trigger reveals the panel — directly in the slide-in
    // side menu on mobile, inside the dropdown on desktop.
    await trigger.click();
    await expect(page.getByText("Nové poznámky")).toBeVisible();
    await expect(page.getByText("Chlieb")).toBeVisible();
    await expect(page.getByText("Nákup", { exact: true })).toBeVisible();

    await page.getByText("Chlieb").click();

    await page.waitForURL(/\/list-editor\/.+\/nakup/);
    await expect(page.getByText("Diskusia: Chlieb")).toBeVisible();
    await expect(page.getByText("Skús eshop X")).toBeVisible();

    await page.getByText("Zatvoriť").click();

    await expect(page.getByText("Nové poznámky")).toHaveCount(0);
  });

  test("the list-of-lists view shows an unread-notes dot on a list containing an unread note, not on others", async ({
    page,
  }) => {
    await login(page, BOB);
    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    const chliebRow = page.locator("text=Chlieb").locator("xpath=../..");
    await chliebRow.getByRole("button", { name: "diskusia k položke" }).click();
    await page.getByPlaceholder("Napíšte poznámku...").fill("Skús eshop X");
    await page.getByText("Pridať poznámku").click();

    // Switch to Alice, who owns both "Nákup" (shared with Bob) and
    // "Darčeky" (not shared) - lands on the list-of-lists view.
    await openNav(page);
    await page.getByRole("button", { name: /^bob/ }).click();
    // Logout lives on the profile page, not directly in the user menu
    // (see commit c071774) - follow the "Profil" link there first.
    await page.getByRole("link", { name: "Profil" }).click();
    await page.waitForURL("**/profile");
    await page.getByRole("button", { name: "Odhlásiť" }).click();
    await page.waitForURL("**/");
    await page.getByRole("link", { name: "Prihlásenie" }).click();
    await page.getByPlaceholder("e-mailová adresa").fill(ALICE.email);
    await page.getByPlaceholder("heslo").fill(ALICE.password);
    await page.getByRole("button", { name: "Prihlásenie" }).click();
    await page.waitForURL("**/list-editor");
    await page.getByText("Moje zoznamy").waitFor();

    const nakupRow = page.locator("text=Nákup").locator("xpath=..");
    const darcekyRow = page.locator("text=Darčeky").locator("xpath=..");
    await expect(nakupRow.getByTestId("unread-dot")).toBeVisible();
    await expect(darcekyRow.getByTestId("unread-dot")).toHaveCount(0);
  });
});
