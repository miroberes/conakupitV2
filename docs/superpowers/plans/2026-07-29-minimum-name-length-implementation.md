# Minimum Name Length Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reject list names, list item text, and catalog categories shorter than 3 characters (after trimming), showing a clear Slovak error message and refusing to save — using the same client-side, submit-time validation mechanism already used for the existing empty-name and duplicate-name checks.

**Architecture:** `ListEditorPage.jsx` gets one new exported pure helper, `isNameTooShort`, used at its four validation call sites (list create, list rename, item create, item edit) — mirroring the existing `isDuplicateListItem` helper, which is exported from the same file for the same reason: enabling direct unit tests without rendering the whole page (which depends on three contexts). `SaveToCatalogModal.jsx` gets an inline length check in its own `handleSave` (not importing `isNameTooShort`, to avoid a modal component reaching into a page module for a one-line rule) plus a new local error state, since this component is cheap to fully render in tests (props only, no context dependencies).

**Tech Stack:** React, Vitest + RTL (existing test files/patterns in both touched components).

## Global Constraints

- Rule: `trimmed.length < 3` → reject. Exactly 3 characters is allowed; 0-2 is rejected.
- Every new validation check is checked in this order at its call site: existing empty-string check first, then the new too-short check, then (where applicable) the existing duplicate-name check.
- Validation stays submit-time only (matching every other check already in the app) — no live/on-blur validation, no new "touched field" UI state.
- Every feature must ship with real automated test coverage of the new behavior — not a manual smoke check standing in for it. Both touched files already have test files with an established pattern each; extend those patterns rather than introducing new test infrastructure.
- `npm run lint`, `npm run build`, and `npm run test` must all pass at the end.
- This PR must include a version bump in `package.json` (per project policy: every PR bumps the version, in the same PR as the change).

---

### Task 1: `isNameTooShort` helper in `ListEditorPage.jsx`

**Files:**

- Modify: `src/pages/ListEditorPage.jsx`
- Test: `src/pages/ListEditorPage.test.jsx`

**Interfaces:**

- Produces: `export function isNameTooShort(text: string): boolean` — returns `true` when `text.trim().length < 3`. Exported from `src/pages/ListEditorPage.jsx`, alongside the existing `isDuplicateListItem` export.

- [ ] **Step 1: Write the failing tests**

Add to `src/pages/ListEditorPage.test.jsx`, changing the import line from:

```js
import { isDuplicateListItem } from "./ListEditorPage";
```

to:

```js
import { isDuplicateListItem, isNameTooShort } from "./ListEditorPage";
```

and adding this new `describe` block at the end of the file (after the existing `isDuplicateListItem` block):

```jsx
describe("isNameTooShort", () => {
  it("returns true for a 1-character string", () => {
    expect(isNameTooShort("a")).toBe(true);
  });

  it("returns true for a 2-character string", () => {
    expect(isNameTooShort("ab")).toBe(true);
  });

  it("returns false for a 3-character string", () => {
    expect(isNameTooShort("abc")).toBe(false);
  });

  it("returns true when trimming brings it under 3 characters", () => {
    expect(isNameTooShort("  ab  ")).toBe(true);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/pages/ListEditorPage.test.jsx`
Expected: FAIL — `isNameTooShort` is not exported yet, so the import fails.

- [ ] **Step 3: Add the helper and wire it into all four call sites**

In `src/pages/ListEditorPage.jsx`, add the new export directly after the existing `isDuplicateListItem` function (before the `const LoginMessage = styled.div` line):

```js
export function isNameTooShort(text) {
  return text.trim().length < 3;
}
```

In `listItemFormSubmitHandler`, the `editingItem` branch changes from:

```js
    if (editingItem) {
      if (!editingItem.listItemText.trim()) {
        setLocalError("Položka zoznamu neobsahuje žiadny text");
        return;
      }
      await updateItem(editingItem.id, {
```

to:

```js
    if (editingItem) {
      if (!editingItem.listItemText.trim()) {
        setLocalError("Položka zoznamu neobsahuje žiadny text");
        return;
      }
      if (isNameTooShort(editingItem.listItemText)) {
        setLocalError("Položka zoznamu musí mať aspoň 3 znaky");
        return;
      }
      await updateItem(editingItem.id, {
```

and its `else` branch changes from:

```js
    } else {
      if (!listItemText.trim()) {
        setLocalError("Položka zoznamu neobsahuje žiadny text");
        return;
      }
      if (isDuplicateListItem(items, listItemText)) {
```

to:

```js
    } else {
      if (!listItemText.trim()) {
        setLocalError("Položka zoznamu neobsahuje žiadny text");
        return;
      }
      if (isNameTooShort(listItemText)) {
        setLocalError("Položka zoznamu musí mať aspoň 3 znaky");
        return;
      }
      if (isDuplicateListItem(items, listItemText)) {
```

`listCreateSubmitHandler` changes from:

```js
  const listCreateSubmitHandler = async () => {
    if (!newListName.trim()) {
      setLocalError("Zoznam musí mať názov");
      return;
    }
    if (lists && Object.values(lists).some((l) => l.listName === newListName)) {
```

to:

```js
  const listCreateSubmitHandler = async () => {
    if (!newListName.trim()) {
      setLocalError("Zoznam musí mať názov");
      return;
    }
    if (isNameTooShort(newListName)) {
      setLocalError("Názov zoznamu musí mať aspoň 3 znaky");
      return;
    }
    if (lists && Object.values(lists).some((l) => l.listName === newListName)) {
```

`listUpdateSubmitHandler` gets the identical addition, in the identical relative position:

```js
  const listUpdateSubmitHandler = async () => {
    if (!newListName.trim()) {
      setLocalError("Zoznam musí mať názov");
      return;
    }
    if (isNameTooShort(newListName)) {
      setLocalError("Názov zoznamu musí mať aspoň 3 znaky");
      return;
    }
    if (lists && Object.values(lists).some((l) => l.listName === newListName)) {
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/pages/ListEditorPage.test.jsx`
Expected: PASS (all tests in the file, including the pre-existing `isDuplicateListItem` tests and the new `isNameTooShort` tests).

- [ ] **Step 5: Run the full test suite, lint, and build**

Run: `npm run test && npm run lint && npm run build`
Expected: all tests PASS, lint reports no new errors, build succeeds.

- [ ] **Step 6: Commit**

```bash
git add src/pages/ListEditorPage.jsx src/pages/ListEditorPage.test.jsx
git commit -m "Reject list/item names shorter than 3 characters"
```

---

### Task 2: Minimum length for the catalog category field

**Files:**

- Modify: `src/components/modals/SaveToCatalogModal.jsx`
- Test: `src/components/modals/SaveToCatalogModal.test.jsx`

**Interfaces:**

- Consumes: nothing new — same props as today (`visible`, `itemText`, `categories`, `catalogError`, `onSave`, `onSkip`).
- No exported changes. This check is inline in `handleSave`, not shared with Task 1's `isNameTooShort` (a modal reaching into a page module for a one-line rule isn't worth it — see the design spec's rationale).

- [ ] **Step 1: Write the failing test**

Add this test to the existing `describe("SaveToCatalogModal", ...)` block in `src/components/modals/SaveToCatalogModal.test.jsx` (after the "shows catalogError inline when present" test):

```jsx
  it("shows an error and does not call onSave for a too-short category", async () => {
    const { onSave } = renderModal();

    await userEvent.type(screen.getByPlaceholderText("Kategória"), "ab");
    await userEvent.click(screen.getByText("Uložiť"));

    expect(
      screen.getByText(/Kategória musí mať aspoň 3 znaky/),
    ).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run src/components/modals/SaveToCatalogModal.test.jsx`
Expected: FAIL — typing "ab" and clicking "Uložiť" currently calls `onSave("Mlieko", "ab")` (the button is only disabled when the category is empty, not when it's 1-2 characters), so no error text appears and `onSave` is called, failing both assertions.

- [ ] **Step 3: Add the local error state and the length check**

In `src/components/modals/SaveToCatalogModal.jsx`, change:

```js
  const [category, setCategory] = useState("");
  const [submitting, setSubmitting] = useState(false);
```

to:

```js
  const [category, setCategory] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState(null);
```

Change `handleSave` from:

```js
  const handleSave = async () => {
    if (!trimmedCategory) return;
    setSubmitting(true);
    const success = await onSave(itemText, category);
    setSubmitting(false);
    if (success) {
      setCategory("");
    }
  };
```

to:

```js
  const handleSave = async () => {
    if (!trimmedCategory) return;
    setLocalError(null);
    if (trimmedCategory.length < 3) {
      setLocalError("Kategória musí mať aspoň 3 znaky");
      return;
    }
    setSubmitting(true);
    const success = await onSave(itemText, category);
    setSubmitting(false);
    if (success) {
      setCategory("");
    }
  };
```

Change the render's error line from:

```jsx
      {catalogError && <ErrorText>Chyba: {catalogError}</ErrorText>}
```

to:

```jsx
      {(catalogError || localError) && (
        <ErrorText>Chyba: {catalogError || localError}</ErrorText>
      )}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run src/components/modals/SaveToCatalogModal.test.jsx`
Expected: PASS (all 7 tests in the file — the 6 pre-existing tests plus the new one).

- [ ] **Step 5: Run the full test suite, lint, and build**

Run: `npm run test && npm run lint && npm run build`
Expected: all tests PASS, lint reports no new errors, build succeeds.

- [ ] **Step 6: Commit**

```bash
git add src/components/modals/SaveToCatalogModal.jsx src/components/modals/SaveToCatalogModal.test.jsx
git commit -m "Reject catalog categories shorter than 3 characters"
```

---

### Task 3: Manual smoke test and version bump

**Files:**

- Modify: `package.json`

**Interfaces:**

- None — this task closes out the feature.

- [ ] **Step 1: Manual smoke test in mock mode**

Run `npm run dev:mock` (no `.env` needed). In the browser:

1. Log in as `alice@example.com` / `Alice1234`.
2. Try to create a list named "ab" — confirm the error "Názov zoznamu musí mať aspoň 3 znaky" appears and no list is created.
3. Try to rename an existing list to "a" — confirm the same error appears and the name doesn't change.
4. Try to add a list item with text "xy" — confirm "Položka zoznamu musí mať aspoň 3 znaky" appears and no item is added.
5. Mark an item not in the catalog as done (or delete it) to trigger the "save to catalog?" prompt, type "ab" as the category, click "Uložiť" — confirm "Kategória musí mať aspoň 3 znaky" appears and the item isn't saved to the catalog.
6. Confirm a normal 3+ character name/text/category in each of the above still saves successfully (no regression).

- [ ] **Step 2: Bump the version**

In `package.json`, change:

```json
  "version": "0.2.0",
```

to:

```json
  "version": "0.3.0",
```

- [ ] **Step 3: Run the full test suite, lint, and build one final time**

Run: `npm run test && npm run lint && npm run build`
Expected: all tests PASS, lint reports no new errors, build succeeds.

- [ ] **Step 4: Commit**

```bash
git add package.json
git commit -m "Bump version to 0.3.0"
```
