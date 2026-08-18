# Fix pre-existing e2e failures (issue #221, part 1)

Date: 2026-08-18

## Context

Issue #221 reported two problems found while working PR #220: (1) `deploy.yml` doesn't run `npm test`/`npm run test:e2e`, so a broken spec can't block a merge, and (2) 16 e2e specs (32 counting both mobile/desktop Playwright projects) were already failing on `main`, root causes untriaged.

This spec covers only problem (2) — getting `main` to a fully green `npm run test:e2e`. Wiring the CI gate itself is a separate, later effort (once this lands, so the gate isn't red from day one) and is out of scope here. The duplicate-accessible-name pattern uncovered during triage (two "Uložiť" buttons, two "Zatvoriť" buttons, both simultaneously on screen in certain flows) is tracked separately as issue #222 and is also out of scope — this spec only makes the existing tests pass, it doesn't change any `src/` UI behavior.

Re-running the suite against current `main` (2026-08-18) reproduced the exact same 16 unique failures reported in #221, confirming nothing has drifted since filing. Full-detail reruns (desktop project) traced all 16 to four independent root causes, all of them stale or brittle test code — **no product bugs**:

1. **Two-step add-item wizard, old tests assume one step (11 tests)** — `ListDetailsPage.jsx`'s `listItemFormSubmitHandler` now shows `AssignItemCategoryModal` ("Priradiť do kategórie") immediately when a brand-new item is added, not `SaveItemToCatalogModal` ("...aj do katalógu?"). The save-to-catalog modal only appears as a *second* step afterward (`setPendingCatalogSave`, triggered from `handleConfirmCategoryAssignment` when `alsoSaveToCatalog` is true), and only for text not already in the catalog. The affected tests all currently assert `getByText(/do katalógu\?/)` immediately after adding an item — that assertion needs to become an assertion on the assign-category modal, and each test needs to additionally handle (or explicitly not encounter) the follow-on catalog-save modal depending on what it's actually verifying.
   - `e2e/categoryid-on-item.spec.js` — 3 tests (lines 19, 43, 68)
   - `e2e/item-ownership.spec.js` — 4 tests (lines 6, 43, 93, 121)
   - `e2e/list-category-grouping.spec.js` — 2 tests (lines 5, 30)
   - `e2e/item-notes.spec.js` — 1 test (line 70, "deleting an item removes its notes too")
   - `e2e/route-to-list-details.spec.js` — 1 test (line 72, "deleting a list with items...")
2. **Note author now shows nickname, not email (1 test)** — `e2e/item-notes.spec.js:6` asserts `getByText(/bob@example.com/)` for a note Bob just authored live in the test. Per the nickname-adoption rollout (already documented in CLAUDE.md's data model section), new notes render `createdByNickname` ("bob" for the mock seed account), not email. Only pre-adoption notes fall back to the old email field. Stale assertion.
3. **Ambiguous "Uložiť" locator (2 tests)** — `e2e/list-category-grouping.spec.js:52,116`. `getByRole("button", { name: "Uložiť", exact: true })` resolves to two elements: an item's inline edit-form submit button and the "Presunúť do kategórie" (move-category) modal's submit button, both labeled "Uložiť" and both present in the DOM at once when the move-category modal is opened from an open edit form. Needs a locator scoped to the modal.
4. **Ambiguous "Zatvoriť" locator (2 tests)** — `e2e/nickname-adoption.spec.js:49`, `e2e/route-to-list-details.spec.js:31`. Same cause already diagnosed in #221 itself: since PR #214 (always-visible modal close affordance), every modal has both an icon-only X close button and a footer text "Zatvoriť" button, both accessible-named "Zatvoriť". `e2e/send-list.spec.js` already works around this with `.first()`.

## Fix approach

Per cluster, test-file-only changes:

1. Update the ~11 flagged tests' add-item sequences: assert the assign-category modal appears (e.g. match on its title/prompt text, "do kategórie", instead of "do katalógu?"), fill category + save there as before, then handle the follow-on save-to-catalog modal per what each test is checking — e.g. a test verifying "no catalog entry results" should skip that second modal instead of never encountering it; a test just checking category grouping can save-or-skip it (whichever keeps the assertion's intent), since the item itself is already created and grouped by that point regardless.
2. Change the `e2e/item-notes.spec.js:6` assertion from `/bob@example.com/` to match the nickname ("bob").
3. Scope the two `Uložiť` locators in `e2e/list-category-grouping.spec.js` to the move-category modal specifically, following whatever modal-scoping pattern already exists elsewhere in the suite (e.g. scoping by the modal's heading/container).
4. Apply the same `.first()` fix `e2e/send-list.spec.js` already uses for the two `Zatvoriť` locators.

No `src/` changes in any cluster — this is entirely e2e-test maintenance.

## Execution

Four independent implementer subagents, one per cluster (clusters don't share files or state), each:
- Fixes its assigned spec file(s).
- Verifies with `npx playwright test --project=desktop <its spec files>` before reporting done.

After all four report back, run the full `npm run test:e2e` (both `mobile` and `desktop` projects, all spec files) to confirm all 16 are green and nothing else regressed.

## Testing

This spec's own "testing" is the e2e suite itself going green — no new unit or e2e coverage is added, since no product behavior changes. `npm test` (Vitest) is unaffected and out of scope.

## Rollout

No schema change, no Firestore change, no new dependency, no `src/` change. Version bump per standing project practice, included in the PR.
