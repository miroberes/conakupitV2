// e2e/nickname-adoption.spec.js
import { test, expect } from "@playwright/test";
import { ALICE, BOB, LEGACY, login } from "./helpers.js";

test.describe("user nickname adoption", () => {
  test("a new signup chooses a nickname before reaching the app", async ({
    page,
  }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: "Zaregistrovať sa" }).click();

    await page.getByPlaceholder("e-mailová adresa").fill("nova@example.com");
    await page.getByPlaceholder("heslo").fill("Heslo1234");
    await page.getByPlaceholder("Prezývka").fill("Novacka");
    await page.getByRole("button", { name: "Registrácia" }).click();

    await page.waitForURL("**/list-editor");
    // A brand-new signup has zero lists, so the app renders the empty state
    // ("Nemáte žiadne zoznamy") rather than "Moje zoznamy" — the create-list
    // button/icon-button (present in both empty and populated states) is
    // what reliably signals we're past the gate and into the app.
    await expect(
      page.getByRole("button", { name: "Vytvoriť nový zoznam" }),
    ).toBeVisible();
  });

  test("an existing seeded account without a nickname hits the blocking gate on login", async ({
    page,
  }) => {
    await page.goto("/login");
    await page.getByPlaceholder("e-mailová adresa").fill(LEGACY.email);
    await page.getByPlaceholder("heslo").fill(LEGACY.password);
    await page.getByRole("button", { name: "Prihlásenie" }).click();

    await expect(page.getByText("Zvoľte si prezývku")).toBeVisible();
    await expect(page.getByText("Moje zoznamy")).not.toBeVisible();

    await page.getByPlaceholder("Prezývka").fill("Legacák");
    await page.getByRole("button", { name: "Pokračovať" }).click();

    await expect(page.getByText("Zvoľte si prezývku")).not.toBeVisible();
    // The seeded legacy account also has zero lists, so — as above — check
    // for the create-list control rather than "Moje zoznamy".
    await expect(
      page.getByRole("button", { name: "Vytvoriť nový zoznam" }),
    ).toBeVisible();
  });

  test("ShareListModal reflects a member's current nickname live, including one set after the share happened", async ({
    page,
    context,
  }) => {
    await login(page, ALICE);
    await page.getByText("Nákup").click();
    await page.getByRole("button", { name: "Zdieľať zoznam" }).click();

    await expect(page.getByText("bob")).toBeVisible();

    // Every modal has both an icon-only X close button and a footer text
    // close button, both accessible-named "Zatvoriť" (see e2e/send-list.spec.js
    // for the same pattern) — .first() picks either one, either is fine here.
    await page.getByRole("button", { name: "Zatvoriť" }).first().click();

    // In a second tab of the SAME browser context, bob changes his nickname.
    // This must be a second tab in the same context (not `browser.newContext()`)
    // because the mock store's cross-tab sync relies on BroadcastChannel, which
    // is scoped to the storage partition: separate Playwright BrowserContexts
    // are isolated storage partitions (like separate browser profiles) and
    // never share a BroadcastChannel, while separate pages/tabs within one
    // context do — matching real-world "two tabs, one browser" cross-tab sync.
    const bobPage = await context.newPage();
    await login(bobPage, BOB);
    await bobPage.goto("/profile");
    const nicknameInput = bobPage.getByPlaceholder("Prezývka");
    await nicknameInput.fill("Bobík");
    await bobPage.getByText("Uložiť prezývku").click();
    await expect(bobPage.getByText("Aktuálna prezývka: Bobík")).toBeVisible();
    await bobPage.close();

    // Re-opening the modal re-fetches (a fresh render), reflecting the change.
    await page.getByRole("button", { name: "Zdieľať zoznam" }).click();
    await expect(page.getByText("Bobík")).toBeVisible();
  });
});
