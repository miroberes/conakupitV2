// e2e/item-notes.spec.js
import { test, expect } from "@playwright/test";
import { ALICE, BOB, login, openNav } from "./helpers.js";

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

    await expect(page.getByText("Skús eshop X")).toBeVisible();
    await expect(page.getByText(/bob@example.com/)).toBeVisible();

    // Bob authored this note, so he can delete it himself.
    await expect(
      page.getByRole("button", { name: "zmazať poznámku" }),
    ).toBeVisible();

    await page.getByText("Zatvoriť").click();

    // Switch to Alice (list owner) and confirm she sees Bob's note and can
    // also delete it (owner override), without deleting it yet.
    await openNav(page);
    await page.getByRole("button", { name: /^bob/ }).click();
    await page.getByRole("link", { name: "Odhlásiť" }).click();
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
    await expect(page.getByText(/do katalógu\?/)).toBeVisible();
    await page.getByRole("button", { name: "Preskočiť" }).click();

    const newVajciaRow = page.locator("text=Vajcia").locator("xpath=../..");
    await newVajciaRow
      .getByRole("button", { name: "diskusia k položke" })
      .click();
    await expect(page.getByText("Zatiaľ žiadne poznámky")).toBeVisible();
  });
});
