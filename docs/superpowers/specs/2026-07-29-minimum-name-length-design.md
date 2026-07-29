# Minimum 3-character length for list/item/catalog names

Date: 2026-07-29

## Context

Nothing today stops a user from saving a list, list item, or catalog category with a name of 1-2 characters (or, with the existing trim-then-check pattern, an all-whitespace string of any length collapses to empty and is already rejected — but "ab" currently sails through). Filed as issue #10.

The goal: reject names shorter than 3 characters (after trimming) across every place a user types a list name, item text, or catalog category, with a clear Slovak error message — using the exact same client-side, submit-time validation mechanism the app already uses for its existing empty-name and duplicate-name checks.

## Scope

In scope:

- List name: creating a list, renaming a list (`ListEditorPage.jsx`).
- List item text: adding an item, editing an item (`ListEditorPage.jsx`).
- Catalog category: saving an item to the catalog (`SaveToCatalogModal.jsx`).

Out of scope (explicitly deferred):

- Catalog item *text* is not independently checked — it's always derived from an already-created (and therefore already-validated) list item; there is no UI path to type a brand-new catalog name from scratch.
- Live/on-blur validation (showing the error before the user attempts to submit). This stays submit-time only, matching every other validation already in the app (the empty-name check, the duplicate-name check). No new "touched field" UI state is introduced.
- Any change to the minimum for existing saved data — this only guards new writes going forward.

## Design

### Rule

`trimmed.length < 3` → reject, show error, do not call the underlying create/update/save function. Exactly 3 characters is allowed; 0-2 is rejected. This sits as an additional check alongside each location's existing empty-string check, checked in the same order (empty first, since "too short" and "empty" are really the same failure mode at different thresholds — checking length first would produce a redundant "too short" message for a fully empty field when "must have a name" is clearer).

### Touch points

**`src/pages/ListEditorPage.jsx`** gets one new exported pure helper, added right next to the existing `isDuplicateListItem` (which is exported from this file for the same reason: it lets `ListEditorPage.test.jsx` unit-test the logic directly without rendering the whole page):

```js
export function isNameTooShort(text) {
  return text.trim().length < 3;
}
```

**`listCreateSubmitHandler`** (list creation): after the existing `if (!newListName.trim())` block and before the duplicate-name check, add:

```js
if (isNameTooShort(newListName)) {
  setLocalError("Názov zoznamu musí mať aspoň 3 znaky");
  return;
}
```

**`listUpdateSubmitHandler`** (list rename): identical block, same message, same relative position (after empty check, before duplicate-name check).

**`listItemFormSubmitHandler`** (add/edit item): both branches (`editingItem` truthy and the new-item `else` branch) get, after their respective `if (!...trim())` empty checks:

```js
if (isNameTooShort(editingItem.listItemText)) {
  setLocalError("Položka zoznamu musí mať aspoň 3 znaky");
  return;
}
```

and, in the new-item branch, before the existing duplicate check:

```js
if (isNameTooShort(listItemText)) {
  setLocalError("Položka zoznamu musí mať aspoň 3 znaky");
  return;
}
```

**`src/components/modals/SaveToCatalogModal.jsx` — `handleSave`** (catalog category): this check stays inline (`trimmedCategory.length < 3`) rather than importing `isNameTooShort` from `ListEditorPage.jsx` — a modal component reaching into a page module for a one-line check would be backwards layering for no real benefit, since the rule itself (`trim().length < 3`) is trivial enough that duplicating it costs nothing. This component has no local error state today (`catalogError` is a prop sourced from `CatalogContext`, representing save failures, not pre-save client validation — reusing it for a client-side check would make it briefly show a stale save-failure message if the user retries after fixing their input). Add a new `const [localError, setLocalError] = useState(null)` alongside the existing `category`/`submitting` state, and render it the same way `catalogError` is rendered today (a second `{localError && <ErrorText>...}` line, or combine both into one conditional — implementer's call, whichever reads cleaner in the existing JSX). `handleSave` becomes:

```js
const handleSave = async () => {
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

The existing `disabled={submitting || !trimmedCategory}` on the "Uložiť" button stays as-is — it already prevents submitting an empty category; the new check catches the 1-2 character case that the button's disabled-state doesn't.

### Testing

Both touched files already have test files, each with an established pattern to extend — no new test infrastructure needed, and this feature must ship with real automated test coverage of the new behavior (not a manual smoke check standing in for it):

**`src/pages/ListEditorPage.test.jsx`** currently only unit-tests the exported `isDuplicateListItem` helper (it does not render the page — `ListEditorPage` depends on three contexts, which is exactly why the file already avoids full rendering in favor of testing exported pure logic directly). Add a new `describe("isNameTooShort", ...)` block, parallel to the existing `describe("isDuplicateListItem", ...)`, covering: a 1-character string is too short, a 2-character string is too short, a 3-character string is not too short, and a string that trims down to fewer than 3 characters (e.g. `"  ab  "`) is too short.

**`src/components/modals/SaveToCatalogModal.test.jsx`** already fully renders the component via its `renderModal` helper (no context mocking needed — everything is props). Add a new test in the existing `describe("SaveToCatalogModal", ...)` block: typing a 1-2 character category (e.g. `"ab"`) and clicking "Uložiť" shows the `"Kategória musí mať aspoň 3 znaky"` error and `onSave` is not called — mirroring the existing "shows catalogError inline when present" test's shape.

Verification: `npm run test && npm run lint && npm run build`, plus the same manual smoke check as before (attempt a 1-2 character list/item/category name in the mock-mode dev server) as a final end-to-end confirmation, not a substitute for the automated tests above.
