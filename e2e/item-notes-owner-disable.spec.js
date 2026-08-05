// e2e/item-notes-owner-disable.spec.js
import { test, expect } from "@playwright/test";
import { ALICE, login } from "./helpers.js";

// The discussion icon button's accessible name changes depending on
// disabled scope ("diskusia k položke" when enabled, "poznámky vypnuté..."
// when disabled at list or item level), so match either form when we just
// need to click it regardless of current state.
const DISCUSSION_BUTTON_NAME = /diskusia k položke|poznámky vypnuté/;

function itemRow(page, text) {
  return page.locator(`text=${text}`).locator("xpath=../..");
}

function discussionButton(row) {
  return row.getByRole("button", { name: DISCUSSION_BUTTON_NAME });
}

function disabledStrike(row) {
  return row.locator('[data-testid="notes-disabled-strike"]');
}

async function openRenameModal(page) {
  await page.getByRole("button", { name: "Upraviť názov zoznamu" }).click();
}

async function setListNotesEnabled(page, enabled) {
  await openRenameModal(page);
  const checkbox = page.getByRole("checkbox", {
    name: "Povoliť poznámky k položkám",
  });
  const isChecked = (await checkbox.getAttribute("aria-checked")) === "true";
  if (isChecked !== enabled) {
    await checkbox.click();
  }
  await page.getByRole("button", { name: "Zmeniť názov zoznamu" }).click();
}

test.describe("item notes owner disable-toggle", () => {
  test("owner disables and re-enables notes for the whole list", async ({
    page,
  }) => {
    await login(page, ALICE);
    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    // Add a pre-existing note to Chlieb before disabling, so we can confirm
    // it stays visible while notes are disabled.
    const chliebRow = itemRow(page, "Chlieb");
    await discussionButton(chliebRow).click();
    await page.getByPlaceholder("Napíšte poznámku...").fill("Celozrnný");
    await page.getByText("Pridať poznámku").click();
    await expect(page.getByPlaceholder("Napíšte poznámku...")).toHaveCount(0);

    // Disable notes for the whole list via the rename modal.
    await setListNotesEnabled(page, false);

    // Every item's discussion icon shows the disabled visual.
    const mliekoRow = itemRow(page, "Mlieko");
    const vajciaRow = itemRow(page, "Vajcia");
    await expect(disabledStrike(chliebRow)).toBeVisible();
    await expect(disabledStrike(mliekoRow)).toBeVisible();
    await expect(disabledStrike(vajciaRow)).toBeVisible();

    // Opening the modal on Chlieb shows the list-disabled banner, no add
    // form, but the pre-existing note text is still visible.
    await discussionButton(chliebRow).click();
    await expect(
      page.getByText("Vlastník vypol poznámky pre celý zoznam."),
    ).toBeVisible();
    await expect(page.getByPlaceholder("Napíšte poznámku...")).toHaveCount(0);
    await expect(page.getByText("Pridať poznámku")).toHaveCount(0);
    await expect(page.getByText("Celozrnný")).toBeVisible();
    await page.getByText("Zatvoriť").click();

    // Re-enable and confirm the add-note form returns.
    await setListNotesEnabled(page, true);
    await expect(disabledStrike(chliebRow)).toHaveCount(0);

    await discussionButton(chliebRow).click();
    await expect(page.getByPlaceholder("Napíšte poznámku...")).toBeVisible();
    await expect(page.getByText("Pridať poznámku")).toBeVisible();
  });

  test("owner disables and re-enables notes for a single item only", async ({
    page,
  }) => {
    await login(page, ALICE);
    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    const chliebRow = itemRow(page, "Chlieb");
    const vajciaRow = itemRow(page, "Vajcia");

    // Disable notes for Chlieb only, via the per-item checkbox in the modal.
    await discussionButton(chliebRow).click();
    await page
      .getByRole("checkbox", { name: "Zakázať poznámky pre túto položku" })
      .click();
    await page.getByText("Zatvoriť").click();

    // Chlieb's icon shows the disabled visual; Vajcia's does not.
    await expect(disabledStrike(chliebRow)).toBeVisible();
    await expect(disabledStrike(vajciaRow)).toHaveCount(0);

    // Re-enable via the same checkbox and confirm recovery.
    await discussionButton(chliebRow).click();
    await expect(
      page.getByText("Vlastník vypol poznámky pre túto položku."),
    ).toBeVisible();
    await page
      .getByRole("checkbox", { name: "Zakázať poznámky pre túto položku" })
      .click();
    await expect(page.getByPlaceholder("Napíšte poznámku...")).toBeVisible();
    await page.getByText("Zatvoriť").click();

    await expect(disabledStrike(chliebRow)).toHaveCount(0);
  });

  test("list-level disable overrides items whose own flag was never touched", async ({
    page,
  }) => {
    await login(page, ALICE);
    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    // Disable at the list level without ever touching any item's
    // individual notesEnabled flag.
    await setListNotesEnabled(page, false);

    const mliekoRow = itemRow(page, "Mlieko");
    const chliebRow = itemRow(page, "Chlieb");
    const vajciaRow = itemRow(page, "Vajcia");

    await expect(disabledStrike(mliekoRow)).toBeVisible();
    await expect(disabledStrike(chliebRow)).toBeVisible();
    await expect(disabledStrike(vajciaRow)).toBeVisible();

    // Restore the shared seeded list to its enabled state so later specs
    // (and this file's own re-run under other Playwright projects) that
    // rely on notes being enabled for "Nákup" aren't affected — dev:mock
    // holds list state in a module-level singleton for the whole process.
    await setListNotesEnabled(page, true);
    await expect(disabledStrike(chliebRow)).toHaveCount(0);
  });
});
