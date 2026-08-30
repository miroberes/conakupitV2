import { test, expect } from "@playwright/test";
import { ALICE, BOB, login, openNav } from "./helpers.js";

// Proves the collaborate-share invite path end to end: alice invites bob to
// her solo "Darčeky" list by email (no account enumeration — the modal only
// takes an address and an echo-confirm step, and shows the sender nothing
// afterwards), then bob — switched in via inline client-side login so the mock
// store survives — sees the incoming invite on the lists page, accepts it, and
// the shared list (with its item) becomes visible to him.
// Category-resolution/dedup on accept has direct unit coverage elsewhere;
// this test's job is just the cross-page, cross-user wiring.
test.describe("share a list with another user", () => {
  test("alice invites bob to Darčeky by email; bob accepts and sees the shared list", async ({
    page,
  }) => {
    await login(page, ALICE);
    await page.click("text=Darčeky");
    await page.waitForSelector("text=Sviečka");

    await page.getByLabel("Zdieľať zoznam").click();
    await expect(
      page.getByRole("heading", { name: "Zdieľať zoznam" }),
    ).toBeVisible();
    await page.getByPlaceholder("e-mailová adresa").fill(BOB.email);
    await page.getByRole("button", { name: "Pozvať", exact: true }).click();
    await expect(
      page.getByText("Poslať pozvánku na bob@example.com?"),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Poslať pozvánku", exact: true })
      .click();
    // The sender gets no feedback tied to account existence: the confirm step
    // just clears back to an empty address field — no pending row, no receipt.
    await expect(
      page.getByText("Poslať pozvánku na bob@example.com?"),
    ).not.toBeVisible();
    await expect(page.getByPlaceholder("e-mailová adresa")).toHaveValue("");
    await page.getByRole("button", { name: "Zatvoriť" }).first().click();

    await openNav(page);
    await page.getByRole("button", { name: /^alice/ }).click();
    await page.getByRole("link", { name: "Profil" }).click();
    await page.waitForURL("**/profile");
    await page.getByRole("button", { name: "Odhlásiť" }).click();
    await page.waitForURL("**/");
    // Switch to bob via inline client-side login (fill email/password directly,
    // not calling login() helper) to avoid a full page.goto("/login") which in
    // mock mode wipes the in-memory store and loses the pending invite.
    await page.getByRole("link", { name: "Prihlásenie" }).click();
    await page.getByPlaceholder("e-mailová adresa").fill(BOB.email);
    await page.getByPlaceholder("heslo").fill(BOB.password);
    await page.getByRole("button", { name: "Prihlásenie" }).click();
    await page.waitForURL("**/list-editor");
    await page.getByText("Moje zoznamy").waitFor();

    await expect(page.getByText("Pozvánky do zoznamov")).toBeVisible();
    await expect(
      page.getByText("alice ťa pozýva do zoznamu Darčeky"),
    ).toBeVisible();
    await page.getByRole("button", { name: "Prijať" }).click();

    await expect(page.getByText("Pozvánky do zoznamov")).not.toBeVisible();

    await page.click("text=Darčeky");
    await page.waitForSelector("text=Sviečka");
  });

  // A mistyped / non-account address must be indistinguishable from a real one:
  // no "user not found", and — now that the sender-side pending list is gone —
  // no observable trace at all. This is the whole point of dropping
  // findUserByEmail and the outgoing-invite view.
  test("inviting a non-account address gives no existence signal", async ({
    page,
  }) => {
    await login(page, ALICE);
    await page.click("text=Darčeky");
    await page.waitForSelector("text=Sviečka");

    await page.getByLabel("Zdieľať zoznam").click();
    await expect(
      page.getByRole("heading", { name: "Zdieľať zoznam" }),
    ).toBeVisible();
    await page.getByPlaceholder("e-mailová adresa").fill("nobody@nowhere.test");
    await page.getByRole("button", { name: "Pozvať", exact: true }).click();
    await expect(
      page.getByText("Poslať pozvánku na nobody@nowhere.test?"),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Poslať pozvánku", exact: true })
      .click();

    // Same outcome as a real account: confirm step clears, no error/not-found
    // copy, no pending row, and the address is not echoed back anywhere.
    await expect(
      page.getByText("Poslať pozvánku na nobody@nowhere.test?"),
    ).not.toBeVisible();
    await expect(page.getByPlaceholder("e-mailová adresa")).toHaveValue("");
    await expect(page.getByText("nobody@nowhere.test")).toHaveCount(0);
    await expect(page.getByText(/nenašiel|nenájden|nájden/i)).toHaveCount(0);
    await expect(page.getByText("Používateľ", { exact: false })).toHaveCount(0);
  });
});
