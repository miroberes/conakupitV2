import { expect } from "@playwright/test";

export const ALICE = { email: "alice@example.com", password: "Alice1234" };
export const BOB = { email: "bob@example.com", password: "Bob12345" };
export const ADMIN = { email: "admin@example.com", password: "Admin1234" };
export const LEGACY = { email: "legacy@example.com", password: "Legacy1234" };

export async function login(page, { email, password } = ALICE) {
  await page.goto("/login");
  await page.getByPlaceholder("e-mailová adresa").fill(email);
  await page.getByPlaceholder("heslo").fill(password);
  await page.getByRole("button", { name: "Prihlásenie" }).click();
  await page.waitForURL("**/list-editor");
  await page.getByText("Moje zoznamy").waitFor();
}

// Opens whichever nav surface currently holds the trigger: the mobile
// hamburger side-menu below the 500px breakpoint, or the inline header
// nav at wider viewports.
export async function openNav(page) {
  const toggle = page.getByRole("button", { name: "Menu" });
  if (await toggle.isVisible()) {
    await toggle.click();
  }
}

// Dismisses the AssignItemCategoryModal (shown after creating an item, or
// marking one done, when it has no category yet) without assigning a
// category.
export async function skipCategoryAssignment(page) {
  await expect(
    page.getByRole("heading", { name: "Priradiť do kategórie" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Preskočiť" }).click();
}

export function assertWithinViewport(page, box) {
  const viewport = page.viewportSize();
  expectWithinBounds(box, viewport);
}

function expectWithinBounds(box, viewport) {
  if (!box) throw new Error("Element has no bounding box (not rendered?)");
  if (box.x < 0 || box.y < 0) {
    throw new Error(
      `Element renders off the top/left edge of the viewport: x=${box.x}, y=${box.y}`,
    );
  }
  if (box.x + box.width > viewport.width) {
    throw new Error(
      `Element overflows the right edge of the viewport: right=${
        box.x + box.width
      }, viewport width=${viewport.width}`,
    );
  }
  if (box.y + box.height > viewport.height) {
    throw new Error(
      `Element overflows the bottom edge of the viewport: bottom=${
        box.y + box.height
      }, viewport height=${viewport.height}`,
    );
  }
}
