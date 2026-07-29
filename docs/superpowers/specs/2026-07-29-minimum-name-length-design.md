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

**`src/pages/ListEditorPage.jsx` — `listCreateSubmitHandler`** (list creation): after the existing `if (!newListName.trim())` block and before the duplicate-name check, add:

```js
if (newListName.trim().length < 3) {
  setLocalError("Názov zoznamu musí mať aspoň 3 znaky");
  return;
}
```

**`src/pages/ListEditorPage.jsx` — `listUpdateSubmitHandler`** (list rename): identical block, same message, in the same relative position (after empty check, before duplicate-name check).

**`src/pages/ListEditorPage.jsx` — `listItemFormSubmitHandler`** (add/edit item): both branches (`editingItem` truthy and the new-item `else` branch) get, after their respective `if (!...trim())` empty checks:

```js
if (editingItem.listItemText.trim().length < 3) {
  setLocalError("Položka zoznamu musí mať aspoň 3 znaky");
  return;
}
```

and, in the new-item branch, before the existing duplicate check:

```js
if (listItemText.trim().length < 3) {
  setLocalError("Položka zoznamu musí mať aspoň 3 znaky");
  return;
}
```

**`src/components/modals/SaveToCatalogModal.jsx` — `handleSave`** (catalog category): this component has no local error state today (`catalogError` is a prop sourced from `CatalogContext`, representing save failures, not pre-save client validation — reusing it for a client-side check would make it briefly show a stale save-failure message if the user retries after fixing their input). Add a new `const [localError, setLocalError] = useState(null)` alongside the existing `category`/`submitting` state, and render it the same way `catalogError` is rendered today (a second `{localError && <ErrorText>...}` line, or combine both into one conditional — implementer's call, whichever reads cleaner in the existing JSX). `handleSave` becomes:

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

No test file exists today for `ListEditorPage.jsx` (mirrors the rest of that file — verified via the full suite, no dedicated RED/GREEN cycle). `SaveToCatalogModal.jsx` likewise has no existing test file. Both are small, self-contained logic additions matching an already-untested file's existing pattern, so this follows the same precedent rather than introducing new test infrastructure for one component out of many that don't have it. Verification is via `npm run test && npm run lint && npm run build` plus a manual smoke check (attempt to create a list/item/catalog category with a 1-2 character name in the mock-mode dev server, confirm the error appears and nothing is saved).
