import { test, expect } from "@playwright/test";
import { ALICE, login } from "./helpers.js";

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
    await page.getByRole("button", { name: "Zatvoriť" }).click();

    await page.getByLabel("Upraviť názov zoznamu").click();
    await page.getByRole("textbox").fill("Nákup 2");
    await page.getByRole("button", { name: "Zmeniť názov zoznamu" }).click();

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
});
