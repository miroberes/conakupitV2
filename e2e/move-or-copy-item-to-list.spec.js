import { test, expect } from "@playwright/test";
import { ALICE, login } from "./helpers.js";

async function openList(page, listName) {
  await login(page, ALICE);
  await page.click(`text=${listName}`);
}

test.describe("copy or move item to another list", () => {
  test("moving an item removes it from the source list and adds it to the target list", async ({
    page,
  }) => {
    await openList(page, "Nákup");
    await page.getByText("Chlieb", { exact: true }).click();
    await page
      .getByRole("button", { name: "Kopírovať alebo presunúť do iného zoznamu" })
      .click();

    const picker = page.getByRole("group", {
      name: "Kopírovať alebo presunúť do zoznamu",
    });
    await picker.getByRole("button", { name: "Darčeky" }).click();
    await picker.getByRole("button", { name: "Presunúť", exact: true }).click();

    await expect(
      picker.getByText("Položka bola presunutá do zoznamu Darčeky."),
    ).toBeVisible();
    await picker.getByRole("button", { name: "Zatvoriť" }).click();

    await expect(page.getByText("Chlieb")).not.toBeVisible();

    await page.getByRole("button", { name: "Späť na všetky zoznamy" }).click();
    await page.click("text=Darčeky");
    await expect(page.getByText("Chlieb")).toBeVisible();
  });

  test("copying an item leaves the source list unchanged and adds it to the target list", async ({
    page,
  }) => {
    await openList(page, "Nákup");
    await page.getByText("Vajcia", { exact: true }).click();
    await page
      .getByRole("button", { name: "Kopírovať alebo presunúť do iného zoznamu" })
      .click();

    const picker = page.getByRole("group", {
      name: "Kopírovať alebo presunúť do zoznamu",
    });
    await picker.getByRole("button", { name: "Darčeky" }).click();
    await picker.getByRole("button", { name: "Kopírovať", exact: true }).click();

    await expect(
      picker.getByText("Položka bola skopírovaná do zoznamu Darčeky."),
    ).toBeVisible();
    await picker.getByRole("button", { name: "Zatvoriť" }).click();

    await expect(page.getByText("Vajcia")).toBeVisible();

    await page.getByRole("button", { name: "Späť na všetky zoznamy" }).click();
    await page.click("text=Darčeky");
    await expect(page.getByText("Vajcia")).toBeVisible();
  });
});
