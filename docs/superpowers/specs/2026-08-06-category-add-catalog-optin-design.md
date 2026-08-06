# Category title-bar add: catalog opt-in/opt-out

## Problem

Each category section in the item list has a "+" button in its title bar that
opens the create-item form pre-assigned to that category (`presetCategory`
state in `ListDetailsPage.jsx`). Today this path handles the catalog
inconsistently and silently:

- **Named category** (e.g. "Ovocie"): if the typed item text isn't already in
  the catalog, it's saved to the catalog automatically, with no indication to
  the user that this happened.
- **Nezaradené** (uncategorized): the item is created with no category, and
  the catalog is never touched, again with no indication.

This differs from the main "add item" dialog, which explicitly asks the user
(via `AssignItemCategoryModal`) whether to save a new item to the catalog.

## Goals

Give the user visibility and control over catalog saves from the category
title-bar add flow, without introducing a second modal on top of the
already-open create-item form.

## Design

### Named category

When the create-item form is opened via a named category's "+" button:

- If the typed item text is already present in the catalog: form is
  unchanged from today (nothing to decide).
- If the typed item text is not in the catalog: a checkbox appears below the
  textarea, unchecked by default:
  - Label: *"Neukladať položku aj do katalógu"* ("Don't also save item to
    catalog").
  - Unchecked (default): item is created in the category **and** saved to
    the catalog under that category — same outcome as today's silent
    behavior, just now visible and overridable.
  - Checked: item is created in the category only; catalog is untouched.

The checkbox's visibility recalculates as the user types (same pattern
already used for the catalog-suggestion chips in `ListEditorForm`).

### Nezaradené (uncategorized)

No checkbox — there's no category to hang a catalog entry on by default.
Instead, an optional category-name field appears below the textarea, reusing
the existing `CategoryNameField` autocomplete component (same one
`AssignItemCategoryModal` uses), with a placeholder like *"Kategória pre
katalóg (voliteľné)"*.

- Left blank: item is created with no category, catalog untouched (today's
  behavior, unchanged).
- Filled in: the named category is resolved (existing own/system category
  matched by name, or a new one created — same `resolveOwnCategoryId` logic
  already used elsewhere), the item is saved to the catalog under it, and
  the list item is created in that category.

### Out of scope

The main "add item" dialog's existing `AssignItemCategoryModal` confirm-step
flow is unchanged. This design only touches the category title-bar add path
(`presetCategory` state).

## Implementation notes

- `ListEditorForm.jsx`: add optional props to render either the checkbox or
  the category field:
  - `catalogCheckbox: { checked, onChange } | null` — when non-null, renders
    the checkbox.
  - `catalogCategoryField: { value, onChange, categories } | null` — when
    non-null, renders the `CategoryNameField`.
  Only one of the two is ever passed at a time by the caller.
- `ListDetailsPage.jsx`:
  - New state: `skipCatalogSave` (bool, default `false`) and
    `catalogCategoryName` (string, default `""`). Both reset in
    `handleAddItemToCategoryClick` and `cancelListItemEditingHandler`, and
    after successful submit.
  - `listItemFormSubmitHandler`'s `presetCategory` branch
    (currently lines 273-284) is rewritten:
    - Named category (`presetCategoryId` truthy): if item not in catalog and
      `!skipCatalogSave`, call `saveToCatalog` as today; if `skipCatalogSave`
      is true, skip the call and use `presetCategoryId` directly.
    - Uncategorized (`presetCategoryId` falsy): if `catalogCategoryName`
      (trimmed) is non-empty, call `saveToCatalog(listItemText,
      catalogCategoryName)` and use the resulting id; otherwise create with
      no category, as today.
    - Preserve existing abort-on-failed-save behavior (return early without
      closing the form if `saveToCatalog` returns falsy).
  - Pass `catalogCheckbox` / `catalogCategoryField` into `<ListEditorForm>`
    only when `presetCategory` is set, choosing between the two based on
    whether `presetCategory.categoryId` is set.
- New i18n keys in `src/locales/en.json` and `sk.json` (e.g.
  `item.dontSaveToCatalog`, `catalog.optionalCategoryPlaceholder`).

## Testing

- `ListEditorForm.test.jsx`: renders checkbox when `catalogCheckbox` passed,
  renders category field when `catalogCategoryField` passed, renders neither
  when both are `null`.
- `ListDetailsPage` (or wherever the submit handler is tested): cover the
  four branches — named category with checkbox unchecked (catalog write
  happens), named category with checkbox checked (no catalog write), Nezaradené
  with category filled (catalog write + categorized item), Nezaradené left
  blank (no catalog write, uncategorized item).
