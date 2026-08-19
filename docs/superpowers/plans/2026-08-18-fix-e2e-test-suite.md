# Fix pre-existing e2e failures Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Get `npm run test:e2e` fully green on `main` by fixing the 16 stale/brittle e2e assertions (32 counting both Playwright projects) identified in issue #221, with zero `src/` changes.

**Architecture:** Six independent test-file fixes (no shared state, no shared code) followed by one full-suite verification pass. Each fix updates assertions/locators to match already-shipped product behavior — none of the 16 failures trace to an actual product bug.

**Tech Stack:** Playwright (`@playwright/test`), run against `npm run dev:mock` (started automatically by `playwright.config.js`).

## Global Constraints

- No `src/` changes anywhere in this plan — every fix is confined to `e2e/*.spec.js`.
- Every PR bumps `package.json`'s version, in the same PR as the change.
- Run `npx playwright test --project=desktop <file>` (add `--project=mobile` for the final check) from the repo root; do not invoke `npm run test:e2e` per-task if a single-file run is faster — reserve the full `npm run test:e2e` for Task 7.
- Per-task test commands assume the working tree is the plan's own branch, not `main`.

---

## Background the implementer needs

The current add-item flow in `src/pages/ListDetailsPage.jsx` (`listItemFormSubmitHandler`, around line 266) is a **two-step wizard** for a brand-new item with no `presetCategory`:

1. `setPendingCategoryAssignment({ text, alsoSaveToCatalog: !isInCatalog(text), mode: "create" })` shows `AssignItemCategoryModal` — heading text `t("catalog.assignModalTitle")` = **"Priradiť do kategórie"**, category input has placeholder **"Kategória"**, confirm button is `t("catalog.save")` = **"Uložiť"**, skip button is `t("catalog.skip")` = **"Preskočiť"**.
2. On confirming a category there (`handleConfirmCategoryAssignment`), the item is created immediately. If `alsoSaveToCatalog` was true (the item's text wasn't already in the user's catalog), `setPendingCatalogSave(...)` immediately shows a **second** modal, `SaveItemToCatalogModal` — heading **"Uložiť do katalógu"**, body text matching `/do katalógu\?/`, same **"Uložiť"**/**"Preskočiť"** button labels, pre-filled with the category just picked.
3. On skipping the first modal (mode `"create"`), the item is created uncategorized and **no second modal appears** — `handleSkipCategoryAssignment` never touches `pendingCatalogSave`.

Marking an item done (`listItemMarkDoneClickHandler`) behaves differently depending on whether the item already has a `categoryId`:
- Has a `categoryId` but isn't yet catalogued → goes straight to `SaveItemToCatalogModal` (single step, matches `/do katalógu\?/` directly — **no fix needed** for these call sites).
- Has no `categoryId` → shows `AssignItemCategoryModal` first (`mode: "markDone"`). Skipping it just dismisses (no follow-on modal, regardless of `alsoSaveToCatalog`, since `handleSkipCategoryAssignment` only acts on `mode === "create"`).

Deleting an item (`listItemDeleteConfirmedHandler`) also goes straight to `SaveItemToCatalogModal` if the item wasn't catalogued — **no fix needed** for these call sites either, since it's still a single step matching `/do katalógu\?/` directly.

Separately, `src/components/modals/MoveItemCategoryForm.jsx` (the "presunúť položku do inej kategórie" / move-to-category form) renders **inline inside the same `<Modal>`** as the item's own edit form (`ListEditorForm`), not as its own overlay. Both forms are mounted at once while reassigning a category, and both use the shared label **"Uložiť"** for their submit button and **"Zrušiť"** for cancel — so an unscoped `getByRole("button", { name: "Uložiť" })` at that point in a test matches two elements (Playwright strict-mode violation). `MoveItemCategoryForm`'s root element has `role="group"` and `aria-label={t("catalog.moveModalTitle")}` = **"Presunúť do kategórie"**, which is enough to scope a locator to it: `page.getByRole("group", { name: "Presunúť do kategórie" })`. (Its Cancel button does *not* need scoping — on a successful save, `ListDetailsPage`'s `onSave` handler calls `setIsReassigningCategory(false)`, unmounting `MoveItemCategoryForm` before any Cancel click happens, leaving only the edit form's own Cancel button on screen.)

Finally, `NotesModal.jsx` (`src/components/modals/NotesModal.jsx` line ~203) renders a note's author as `note.createdByNickname ?? note.createdByEmail?.split("@")[0] ?? note.createdBy`, followed by `" – "` and a relative timestamp, inside one `NoteMeta` element — e.g. `"bob – práve teraz"`. A live-created note in mock mode gets `createdByNickname` set to Bob's seeded nickname, "bob", not his email.

---

### Task 1: Fix `e2e/categoryid-on-item.spec.js`

**Files:**
- Modify: `e2e/categoryid-on-item.spec.js`

**Interfaces:**
- Consumes: current `ListDetailsPage.jsx` add-item/move-category flow described above. No `src/` changes.
- Produces: nothing consumed by other tasks — independent of every other task in this plan.

- [ ] **Step 1: Confirm the current failures**

Run: `npx playwright test --project=desktop e2e/categoryid-on-item.spec.js`
Expected: 3 failures (the tests at lines 19, 43, 68), 3 passes (lines 56, 106, 126).

- [ ] **Step 2: Fix the "brand-new item text blocks on category assignment and creates a catalog entry" test**

Replace the test body (currently lines 19–41) with:

```javascript
  test("brand-new item text blocks on category assignment and creates a catalog entry", async ({ page }) => {
    await openList(page);
    await addNewItem(page, "Jogurt");

    await expect(
      page.getByRole("heading", { name: "Priradiť do kategórie" }),
    ).toBeVisible();
    await page.getByPlaceholder("Kategória").fill("Mliečne");
    await page.getByRole("button", { name: "Uložiť", exact: true }).click();

    // "Jogurt" isn't in Alice's catalog yet, so confirming the category
    // above immediately opens a second, save-to-catalog modal.
    await expect(page.getByText(/do katalógu\?/)).toBeVisible();
    await page.getByRole("button", { name: "Uložiť", exact: true }).click();

    // Verify item appears in list view under the category
    await expect(page.getByText("Mliečne")).toBeVisible();
    await expect(page.getByText("Jogurt")).toBeVisible();

    // Verify catalog entry was created: open picker and navigate to Mliečne
    // category. Scope to the dialog, since the list view behind it also
    // renders a "Mliečne (n)" category-heading button.
    await page.getByLabel("Vybrať z katalógu").click();
    const picker = page.getByRole("dialog");
    await picker.getByText(/^Môj katalóg \(\d+\)$/).click();
    await picker.getByText(/^Mliečne \(\d+\)$/).click();

    // Assert "Jogurt" appears in the catalog picker (proving dual-write happened)
    await expect(picker.getByRole("button", { name: "Jogurt" })).toBeVisible();
  });
```

- [ ] **Step 3: Fix the "skipping category assignment creates the item under Nezaradené with no catalog entry" test**

Replace the test body (currently lines 43–54) with:

```javascript
  test("skipping category assignment creates the item under Nezaradené with no catalog entry", async ({ page }) => {
    await openList(page);
    await addNewItem(page, "Banán");

    await expect(
      page.getByRole("heading", { name: "Priradiť do kategórie" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Preskočiť" }).click();

    await expect(
      page.getByRole("button", { name: /^Nezaradené/ }).first(),
    ).toBeVisible();
    await expect(page.getByText("Banán")).toBeVisible();
  });
```

- [ ] **Step 4: Fix the "each item stores its categoryId independently" test**

Replace the test body (currently lines 68–104) with:

```javascript
  test("each item stores its categoryId independently, unaffected by reassigning another item", async ({ page }) => {
    await openList(page);

    // Flow A: Add "Jablká" (not in seed catalog) → category modal blocks → assign "Ovocie"
    await addNewItem(page, "Jablká");
    await expect(
      page.getByRole("heading", { name: "Priradiť do kategórie" }),
    ).toBeVisible();
    await page.getByPlaceholder("Kategória").fill("Ovocie");
    await page.getByRole("button", { name: "Uložiť", exact: true }).click();
    // Brand-new item text also offers to save into the catalog; this test
    // only cares about category grouping, so skip that second modal.
    await expect(page.getByText(/do katalógu\?/)).toBeVisible();
    await page.getByRole("button", { name: "Preskočiť" }).click();

    // Flow A: Add "Hruška" (not in seed catalog) → category modal blocks → assign "Zelenina"
    await addNewItem(page, "Hruška");
    await expect(
      page.getByRole("heading", { name: "Priradiť do kategórie" }),
    ).toBeVisible();
    await page.getByPlaceholder("Kategória").fill("Zelenina");
    await page.getByRole("button", { name: "Uložiť", exact: true }).click();
    await expect(page.getByText(/do katalógu\?/)).toBeVisible();
    await page.getByRole("button", { name: "Preskočiť" }).click();

    // Verify both items are under their correct categories
    // "Ovocie" category section should contain "Jablká"
    await expect(page.locator("text=Ovocie").locator("xpath=../..").getByText("Jablká")).toBeVisible();
    // "Zelenina" category section should contain "Hruška"
    await expect(page.locator("text=Zelenina").locator("xpath=../..").getByText("Hruška")).toBeVisible();

    // Reassign "Jablká" (the first item) from "Ovocie" to "Drogéria" via the
    // item edit modal
    await page.getByText("Jablká", { exact: true }).click();
    await page
      .getByRole("button", { name: "presunúť položku do inej kategórie" })
      .click();
    // The item edit form's own submit button and the move-category form's
    // submit button are both labeled "Uložiť" and mounted at once — scope
    // to the move-category form specifically (it has role="group" with an
    // aria-label matching its title).
    const moveForm = page.getByRole("group", { name: "Presunúť do kategórie" });
    await moveForm.getByPlaceholder("Kategória").fill("Drogéria");
    await moveForm.getByRole("button", { name: "Uložiť", exact: true }).click();

    // Verify "Jablká" moved to "Drogéria" (reassignment worked)
    await expect(page.locator("text=Drogéria").locator("xpath=../..").getByText("Jablká")).toBeVisible();

    // CRITICAL: Verify "Hruška" is STILL under "Zelenina" (untouched item retains its categoryId)
    // This proves each item stores categoryId independently, not derived from other items
    await expect(page.locator("text=Zelenina").locator("xpath=../..").getByText("Hruška")).toBeVisible();
  });
```

- [ ] **Step 5: Run the file again to verify all 6 tests pass**

Run: `npx playwright test --project=desktop e2e/categoryid-on-item.spec.js`
Expected: 6 passed.

- [ ] **Step 6: Commit**

```bash
git add e2e/categoryid-on-item.spec.js
git commit -m "fix(e2e): update categoryid-on-item specs for the two-step assign/save-to-catalog flow"
```

---

### Task 2: Fix `e2e/item-ownership.spec.js`

**Files:**
- Modify: `e2e/item-ownership.spec.js`

**Interfaces:**
- Consumes: same background as Task 1. No `src/` changes.
- Produces: nothing consumed by other tasks.

- [ ] **Step 1: Confirm the current failures**

Run: `npx playwright test --project=desktop e2e/item-ownership.spec.js`
Expected: 4 failures (lines 6, 43, 93, 121).

- [ ] **Step 2: Fix "a non-owner member can add items..." (add-item skip step)**

Within that test, replace:

```javascript
    // Bob can add a fresh item
    await page.getByRole("button", { name: "Pridať novú položku do zoznamu" }).click();
    await page.fill("textarea", "Bobova položka");
    await page.click('button:has-text("Pridať")');
    await expect(page.getByText(/do katalógu\?/)).toBeVisible();
    await page.getByRole("button", { name: "Preskočiť" }).click();
    await expect(page.getByText("Bobova položka")).toBeVisible();
```

with:

```javascript
    // Bob can add a fresh item
    await page.getByRole("button", { name: "Pridať novú položku do zoznamu" }).click();
    await page.fill("textarea", "Bobova položka");
    await page.click('button:has-text("Pridať")');
    await expect(
      page.getByRole("heading", { name: "Priradiť do kategórie" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Preskočiť" }).click();
    await expect(page.getByText("Bobova položka")).toBeVisible();
```

- [ ] **Step 3: Fix "the list owner retains delete on an item a shared member created" (add-item skip step only)**

Within that test, replace:

```javascript
    await page.getByRole("button", { name: "Pridať novú položku do zoznamu" }).click();
    await page.fill("textarea", "Položka od Boba");
    await page.click('button:has-text("Pridať")');
    await expect(page.getByText(/do katalógu\?/)).toBeVisible();
    await page.getByRole("button", { name: "Preskočiť" }).click();
    await expect(page.getByText("Položka od Boba")).toBeVisible();
```

with:

```javascript
    await page.getByRole("button", { name: "Pridať novú položku do zoznamu" }).click();
    await page.fill("textarea", "Položka od Boba");
    await page.click('button:has-text("Pridať")');
    await expect(
      page.getByRole("heading", { name: "Priradiť do kategórie" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Preskočiť" }).click();
    await expect(page.getByText("Položka od Boba")).toBeVisible();
```

Leave the rest of this test (including the later `/do katalógu\?/` assertion after the owner deletes the item — that one's a direct single-step `SaveItemToCatalogModal` from the delete handler, not the two-step wizard) unchanged.

- [ ] **Step 4: Fix "toggling an item done as Bob (non-owner) makes his nickname appear in the history log"**

Replace:

```javascript
    // "Vajcia" is uncategorized and not in the catalog, so marking it done
    // offers the save-to-catalog prompt; dismiss it to get back to the row.
    await expect(page.getByText(/do katalógu\?/)).toBeVisible();
    await page.getByRole("button", { name: "Preskočiť" }).click();
```

with:

```javascript
    // "Vajcia" has no categoryId, so marking it done offers to assign one
    // first; dismiss it to get back to the row without persisting a category
    // (Bob isn't the item's creator or the list owner, so it wouldn't stick
    // to the shared item anyway).
    await expect(
      page.getByRole("heading", { name: "Priradiť do kategórie" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Preskočiť" }).click();
```

- [ ] **Step 5: Fix "solo (non-shared) list item history › never shows the history affordance..."**

Replace:

```javascript
    // Bob's solo list has no listmates, so he can't see Alice's catalog
    // entry for "Zubná pasta" here; marking it done offers the
    // save-to-catalog prompt, which must be dismissed before continuing.
    await expect(page.getByText(/do katalógu\?/)).toBeVisible();
    await page.getByRole("button", { name: "Preskočiť" }).click();
```

with:

```javascript
    // "Zubná pasta" has no categoryId on Bob's solo list, so marking it done
    // offers to assign one first; dismiss it before continuing.
    await expect(
      page.getByRole("heading", { name: "Priradiť do kategórie" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Preskočiť" }).click();
```

- [ ] **Step 6: Run the file again to verify all tests pass**

Run: `npx playwright test --project=desktop e2e/item-ownership.spec.js`
Expected: 4 passed (all tests in the file — all 4 were failing before this task, none were already passing).

- [ ] **Step 7: Commit**

```bash
git add e2e/item-ownership.spec.js
git commit -m "fix(e2e): update item-ownership specs for the assign-category-first mark-done/create flow"
```

---

### Task 3: Fix `e2e/item-notes.spec.js`

**Files:**
- Modify: `e2e/item-notes.spec.js`

**Interfaces:**
- Consumes: same background as Task 1, plus the `NotesModal.jsx` author-rendering note above. No `src/` changes.
- Produces: nothing consumed by other tasks.

- [ ] **Step 1: Confirm the current failures**

Run: `npx playwright test --project=desktop e2e/item-notes.spec.js`
Expected: 2 failures (lines 6, 70), 3 passes.

- [ ] **Step 2: Fix the note-author assertion in "a shared member adds a note, the author sees and deletes it..."**

Replace:

```javascript
    // Reopen to confirm the note saved.
    await chliebRow.getByRole("button", { name: "diskusia k položke" }).click();
    await expect(page.getByText("Skús eshop X")).toBeVisible();
    await expect(page.getByText(/bob@example.com/)).toBeVisible();
```

with:

```javascript
    // Reopen to confirm the note saved. The note renders its author's
    // nickname (the mock seed's bob account is nicknamed "bob"), not email —
    // anchor the regex to the " – <relative time>" suffix that follows it in
    // the same text node, so this doesn't also match Bob's nav/menu button
    // elsewhere on the page.
    await chliebRow.getByRole("button", { name: "diskusia k položke" }).click();
    await expect(page.getByText("Skús eshop X")).toBeVisible();
    await expect(page.getByText(/^bob\s+–/)).toBeVisible();
```

- [ ] **Step 3: Fix the re-add-item step in "deleting an item removes its notes too"**

Replace:

```javascript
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
```

with:

```javascript
    await expect(page.getByText("Vajcia")).toHaveCount(0);
    // Re-add an item with the same text to confirm no orphaned note carries
    // over onto a fresh item sharing the same display text.
    await page
      .getByRole("button", { name: "Pridať novú položku do zoznamu" })
      .click();
    await page.fill("textarea", "Vajcia");
    await page.click('button:has-text("Pridať")');
    await expect(
      page.getByRole("heading", { name: "Priradiť do kategórie" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Preskočiť" }).click();
```

Leave the earlier `/do katalógu\?/` assertion in this same test (right after deleting the original "Vajcia" item — a direct single-step `SaveItemToCatalogModal` from the delete handler) unchanged.

- [ ] **Step 4: Run the file again to verify all tests pass**

Run: `npx playwright test --project=desktop e2e/item-notes.spec.js`
Expected: 5 passed.

- [ ] **Step 5: Commit**

```bash
git add e2e/item-notes.spec.js
git commit -m "fix(e2e): update item-notes specs for nickname-based author display and the assign-category step"
```

---

### Task 4: Fix `e2e/list-category-grouping.spec.js`

**Files:**
- Modify: `e2e/list-category-grouping.spec.js`

**Interfaces:**
- Consumes: same background as Task 1, in particular the `MoveItemCategoryForm` scoping note. No `src/` changes.
- Produces: nothing consumed by other tasks.

- [ ] **Step 1: Confirm the current failures**

Run: `npx playwright test --project=desktop e2e/list-category-grouping.spec.js`
Expected: 4 failures (lines 5, 30, 52, 116), 2 passes (lines 90, 104).

- [ ] **Step 2: Fix "adding a fresh item groups it under the picked category once saved"**

Replace the test body (currently lines 5–28) with:

```javascript
  test("adding a fresh item groups it under the picked category once saved", async ({
    page,
  }) => {
    await login(page, ALICE);
    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    await page
      .getByRole("button", { name: "Pridať novú položku do zoznamu" })
      .click();
    await page.fill("textarea", "Jablká");
    await page.click('button:has-text("Pridať")');

    await expect(
      page.getByRole("heading", { name: "Priradiť do kategórie" }),
    ).toBeVisible();
    await page.getByPlaceholder("Kategória").fill("Ovocie");
    await page.getByRole("button", { name: "Uložiť", exact: true }).click();

    // "Jablká" isn't in Alice's catalog yet, so confirming the category
    // above immediately offers to also save it into the catalog; this test
    // only cares about grouping, so skip that second modal.
    await expect(page.getByText(/do katalógu\?/)).toBeVisible();
    await page.getByRole("button", { name: "Preskočiť" }).click();

    // the new "Ovocie" category heading appears, with "Jablká" grouped under it.
    // Category headings render as a "Name (n)" toggle button, not plain text.
    await expect(
      page.getByRole("button", { name: /^Ovocie/ }),
    ).toBeVisible();
    await expect(page.getByText("Jablká")).toBeVisible();
  });
```

- [ ] **Step 3: Fix "skipping the catalog prompt groups the item under Nezaradené"**

Replace the test body (currently lines 30–50) with:

```javascript
  test("skipping the catalog prompt groups the item under Nezaradené", async ({
    page,
  }) => {
    await login(page, ALICE);
    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    await page
      .getByRole("button", { name: "Pridať novú položku do zoznamu" })
      .click();
    await page.fill("textarea", "Neznáma vec");
    await page.click('button:has-text("Pridať")');

    await expect(
      page.getByRole("heading", { name: "Priradiť do kategórie" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Preskočiť" }).click();

    await expect(
      page.getByRole("button", { name: /^Nezaradené/ }).first(),
    ).toBeVisible();
    await expect(page.getByText("Neznáma vec")).toBeVisible();
  });
```

- [ ] **Step 4: Fix "the list owner can reassign an item's category, and the manage dialog reflects it"**

Replace:

```javascript
    // "Chlieb" is seeded under alice's "Pekáreň" category; open its edit
    // modal and use the move-category button inside it.
    await page.getByText("Chlieb", { exact: true }).click();
    await page
      .getByRole("button", { name: "presunúť položku do inej kategórie" })
      .click();
    await page.getByPlaceholder("Kategória").fill("Mliečne");
    await page.getByRole("button", { name: "Uložiť", exact: true }).click();
```

with:

```javascript
    // "Chlieb" is seeded under alice's "Pekáreň" category; open its edit
    // modal and use the move-category button inside it.
    await page.getByText("Chlieb", { exact: true }).click();
    await page
      .getByRole("button", { name: "presunúť položku do inej kategórie" })
      .click();
    // The item edit form's own submit button and the move-category form's
    // submit button are both labeled "Uložiť" and mounted at once — scope
    // to the move-category form specifically (it has role="group" with an
    // aria-label matching its title).
    const moveForm = page.getByRole("group", { name: "Presunúť do kategórie" });
    await moveForm.getByPlaceholder("Kategória").fill("Mliečne");
    await moveForm.getByRole("button", { name: "Uložiť", exact: true }).click();
```

Leave the rest of this test (the `"Zrušiť"` click and the manage-dialog checks) unchanged — once the move-category form's own save succeeds, `ListDetailsPage` unmounts it automatically, so the later unscoped `"Zrušiť"` click is unambiguous by the time it runs.

- [ ] **Step 5: Fix "picking a chip suggestion requires manual category assignment..."**

Replace:

```javascript
    // the item can still be reassigned independently, same as a typed item.
    await page.getByText("Maslo", { exact: true }).click();
    await page
      .getByRole("button", { name: "presunúť položku do inej kategórie" })
      .click();
    await page.getByPlaceholder("Kategória").fill("Iné");
    await page.getByRole("button", { name: "Uložiť", exact: true }).click();
```

with:

```javascript
    // the item can still be reassigned independently, same as a typed item.
    await page.getByText("Maslo", { exact: true }).click();
    await page
      .getByRole("button", { name: "presunúť položku do inej kategórie" })
      .click();
    const moveForm = page.getByRole("group", { name: "Presunúť do kategórie" });
    await moveForm.getByPlaceholder("Kategória").fill("Iné");
    await moveForm.getByRole("button", { name: "Uložiť", exact: true }).click();
```

Leave the earlier part of this test (the chip pick + `/do kategórie:/` assertion, which already matches the current `AssignItemCategoryModal` correctly) unchanged.

- [ ] **Step 6: Run the file again to verify all tests pass**

Run: `npx playwright test --project=desktop e2e/list-category-grouping.spec.js`
Expected: 6 passed.

- [ ] **Step 7: Commit**

```bash
git add e2e/list-category-grouping.spec.js
git commit -m "fix(e2e): update list-category-grouping specs for the two-step flow and scope the move-category locator"
```

---

### Task 5: Fix `e2e/route-to-list-details.spec.js`

**Files:**
- Modify: `e2e/route-to-list-details.spec.js`

**Interfaces:**
- Consumes: same background as Task 1, plus the known ambiguous-"Zatvoriť" cause from issue #221 (`ModalInner`'s X-close button and a modal's footer close button share the accessible name "Zatvoriť" since PR #214).
- Produces: nothing consumed by other tasks.

- [ ] **Step 1: Confirm the current failures**

Run: `npx playwright test --project=desktop e2e/route-to-list-details.spec.js`
Expected: 2 failures (lines 31, 72), 3 passes.

- [ ] **Step 2: Fix "list actions (share, rename) are available from the detail view"**

Replace:

```javascript
    await page.getByLabel("Zdieľať zoznam").click();
    await expect(
      page.getByRole("heading", { name: "Zdieľať zoznam" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Zatvoriť" }).click();
```

with:

```javascript
    await page.getByLabel("Zdieľať zoznam").click();
    await expect(
      page.getByRole("heading", { name: "Zdieľať zoznam" }),
    ).toBeVisible();
    // Every modal has both an icon-only X close button and a footer text
    // close button, both accessible-named "Zatvoriť" (see e2e/send-list.spec.js
    // for the same pattern) — .first() picks either one, either is fine here.
    await page.getByRole("button", { name: "Zatvoriť" }).first().click();
```

- [ ] **Step 3: Fix "deleting a list with items shows the warning step, then the confirm step, and removes the list and its items"**

Replace the test body (currently lines 72–156) with:

```javascript
  test("deleting a list with items shows the warning step, then the confirm step, and removes the list and its items", async ({
    page,
  }) => {
    await login(page, ALICE);

    await page.getByRole("button", { name: "Vytvoriť nový zoznam" }).click();
    await page.getByRole("textbox").fill("Zoznam na zmazanie");
    await page.getByRole("button", { name: "Pridať zoznam" }).click();
    await page.click("text=Zoznam na zmazanie");
    await page.waitForURL("**/list-editor/mock-alice/zoznam-na-zmazanie");

    // Add two items; each triggers an assign-category prompt since neither
    // matches anything in Alice's catalog — skip both to keep this list's
    // items out of the catalog, so a later untouched-catalog check is
    // meaningful.
    await page
      .getByRole("button", { name: "Pridať novú položku do zoznamu" })
      .click();
    await page.fill("textarea", "Testovacia položka 1");
    await page.click('button:has-text("Pridať")');
    await expect(
      page.getByRole("heading", { name: "Priradiť do kategórie" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Preskočiť" }).click();

    await page
      .getByRole("button", { name: "Pridať novú položku do zoznamu" })
      .click();
    await page.fill("textarea", "Testovacia položka 2");
    await page.click('button:has-text("Pridať")');
    await expect(
      page.getByRole("heading", { name: "Priradiť do kategórie" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Preskočiť" }).click();

    // Mark one item done, and add a note to the other, so the delete
    // warning has both a nonzero done/undone split and a note to cascade.
    const item1Row = page
      .locator("text=Testovacia položka 1")
      .locator("xpath=../..");
    await item1Row
      .getByRole("checkbox", { name: "mark list item as done" })
      .click();
    // Marking an item done that has no category assigned offers to assign
    // one first — skip it too.
    await expect(
      page.getByRole("heading", { name: "Priradiť do kategórie" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Preskočiť" }).click();

    const item2Row = page
      .locator("text=Testovacia položka 2")
      .locator("xpath=../..");
    await item2Row.getByRole("button", { name: "diskusia k položke" }).click();
    await page.getByPlaceholder("Napíšte poznámku...").fill("Skús eshop X");
    await page.getByText("Pridať poznámku").click();
    await expect(
      page.getByPlaceholder("Napíšte poznámku..."),
    ).toHaveCount(0);

    await page.getByLabel("Zmazať zoznam").click();

    const warningDialog = page.getByText("Zoznam obsahuje položky");
    await expect(warningDialog).toBeVisible();
    await expect(page.getByText(/Ukončené: 1/)).toBeVisible();
    await expect(page.getByText(/Neukončené: 1/)).toBeVisible();

    await page.getByRole("button", { name: "Pokračovať" }).click();
    await expect(warningDialog).toHaveCount(0);

    const confirmDialog = page.getByText(/Naozaj chcete zmazať/);
    await expect(confirmDialog).toBeVisible();

    await page.getByRole("button", { name: "Zmazať", exact: true }).click();

    await page.waitForURL("**/list-editor");
    await expect(page.getByText("Zoznam na zmazanie")).toHaveCount(0);

    // Neither item was ever saved to the catalog, so re-adding either name
    // to a different list still offers the assign-category prompt instead
    // of silently finding it — confirming the deleted list's items didn't
    // leak into (or get pulled from) the shared catalog.
    await page.getByRole("button", { name: "Vytvoriť nový zoznam" }).click();
    await page.getByRole("textbox").fill("Overovací zoznam");
    await page.getByRole("button", { name: "Pridať zoznam" }).click();
    await page.click("text=Overovací zoznam");
    await page.waitForURL("**/list-editor/mock-alice/overovaci-zoznam");
    await page
      .getByRole("button", { name: "Pridať novú položku do zoznamu" })
      .click();
    await page.fill("textarea", "Testovacia položka 1");
    await page.click('button:has-text("Pridať")');
    await expect(
      page.getByRole("heading", { name: "Priradiť do kategórie" }),
    ).toBeVisible();
  });
```

- [ ] **Step 4: Run the file again to verify all tests pass**

Run: `npx playwright test --project=desktop e2e/route-to-list-details.spec.js`
Expected: 5 passed.

- [ ] **Step 5: Commit**

```bash
git add e2e/route-to-list-details.spec.js
git commit -m "fix(e2e): scope the ambiguous Zatvoriť locator and update the assign-category assertions"
```

---

### Task 6: Fix `e2e/nickname-adoption.spec.js`

**Files:**
- Modify: `e2e/nickname-adoption.spec.js`

**Interfaces:**
- Consumes: same ambiguous-"Zatvoriť" cause as Task 5.
- Produces: nothing consumed by other tasks.

- [ ] **Step 1: Confirm the current failure**

Run: `npx playwright test --project=desktop e2e/nickname-adoption.spec.js`
Expected: 1 failure (line 49), 2 passes.

- [ ] **Step 2: Fix "ShareListModal reflects a member's current nickname live..."**

Replace:

```javascript
    await expect(page.getByText("bob")).toBeVisible();

    await page.getByRole("button", { name: "Zatvoriť" }).click();
```

with:

```javascript
    await expect(page.getByText("bob")).toBeVisible();

    // Every modal has both an icon-only X close button and a footer text
    // close button, both accessible-named "Zatvoriť" (see e2e/send-list.spec.js
    // for the same pattern) — .first() picks either one, either is fine here.
    await page.getByRole("button", { name: "Zatvoriť" }).first().click();
```

- [ ] **Step 3: Run the file again to verify all tests pass**

Run: `npx playwright test --project=desktop e2e/nickname-adoption.spec.js`
Expected: 3 passed.

- [ ] **Step 4: Commit**

```bash
git add e2e/nickname-adoption.spec.js
git commit -m "fix(e2e): scope the ambiguous Zatvoriť locator in the nickname-adoption spec"
```

---

### Task 7: Full-suite verification and version bump

**Files:**
- Modify: `package.json` (version bump)

**Interfaces:**
- Consumes: the merged results of Tasks 1–6 (all six spec files fixed).
- Produces: nothing — this is the plan's final task.

- [ ] **Step 1: Run the complete e2e suite, both projects**

Run: `npm run test:e2e`
Expected: `78 passed` before this plan's changes plus the 16 now-fixed tests (×2 projects) — i.e. **110 passed, 0 failed** (78 + 16×2 = 110). If any count differs, investigate before proceeding — do not adjust counts to match without understanding why.

- [ ] **Step 2: Run the unit test suite to confirm no incidental regressions**

Run: `npm test`
Expected: all existing unit/component tests still pass (this plan makes no `src/` changes, so this should be a no-op check).

- [ ] **Step 3: Bump the version**

Bump the version in `package.json` per standing project practice (patch bump, since this is a test-only fix with no user-facing behavior change).

- [ ] **Step 4: Commit**

```bash
git add package.json
git commit -m "chore: bump version"
```

- [ ] **Step 5: Open the PR**

Push the branch and open a PR against `main` titled something like "fix: 16 pre-existing e2e failures (issue #221 part 1)", summarizing the four root-cause clusters from the design doc and linking issue #221. Do not merge it — per project convention, only the user merges PRs.
