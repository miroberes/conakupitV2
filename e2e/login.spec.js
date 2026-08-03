import { test, expect } from "@playwright/test";
import { ALICE, login, openNav } from "./helpers.js";

test.describe("login flow", () => {
  test("logs in with valid credentials and reaches the list editor", async ({
    page,
  }, testInfo) => {
    await login(page, ALICE);

    await expect(page.getByText("Moje zoznamy")).toBeVisible();
    await expect(page.getByText("Nákup")).toBeVisible();

    await page.screenshot({
      path: `e2e/screenshots/${testInfo.project.name}-login-success.png`,
    });
  });

  test("shows the migration hint for invalid credentials", async ({
    page,
  }, testInfo) => {
    await page.goto("/login");
    await page.getByPlaceholder("e-mailová adresa").fill(ALICE.email);
    await page.getByPlaceholder("heslo").fill("wrong-password");
    await page.getByRole("button", { name: "Prihlásenie" }).click();

    await expect(
      page.getByText(
        "Bola vydaná nová verzia Čo nakúpiť, pred prihlásením si obnovte heslo.",
      ),
    ).toBeVisible();

    await page.screenshot({
      path: `e2e/screenshots/${testInfo.project.name}-login-error.png`,
    });
  });

  test("clears the migration hint when switching to signup mode", async ({
    page,
  }) => {
    await page.goto("/login");
    await page.getByPlaceholder("e-mailová adresa").fill(ALICE.email);
    await page.getByPlaceholder("heslo").fill("wrong-password");
    await page.getByRole("button", { name: "Prihlásenie" }).click();

    await expect(
      page.getByText(
        "Bola vydaná nová verzia Čo nakúpiť, pred prihlásením si obnovte heslo.",
      ),
    ).toBeVisible();

    await page.getByRole("button", { name: "Zaregistrovať sa" }).click();

    await expect(
      page.getByText(
        "Bola vydaná nová verzia Čo nakúpiť, pred prihlásením si obnovte heslo.",
      ),
    ).not.toBeVisible();
  });

  test("logs out via the user menu back to the login prompt", async ({
    page,
  }, testInfo) => {
    await login(page, ALICE);

    await openNav(page);
    await page.getByRole("button", { name: /^alice/ }).click();

    const logoutLink = page.getByRole("link", { name: "Odhlásiť" });
    await expect(logoutLink).toBeVisible();

    const box = await logoutLink.boundingBox();
    const viewport = page.viewportSize();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);

    await page.screenshot({
      path: `e2e/screenshots/${testInfo.project.name}-user-menu-open.png`,
    });

    await logoutLink.click();
    await page.waitForURL("**/");
    await expect(page.getByRole("link", { name: "Prihlásenie" })).toBeVisible();
  });
});
