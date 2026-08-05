# Add item directly from a category header (Issue #124)

Date: 2026-08-05

## Context

GitHub issue [#124](https://github.com/miroberes/conakupitV2/issues/124): "it should be possible to add item to a category on the list by clicking on the category, not only on the top of the list."

Today the only entry point for creating a list item is the `AddRowTrigger` in the `TriggerRow` at the top of `ListOfItems.jsx`. Clicking it opens the `ListEditorForm` modal (free-text input, plus a catalog-picker icon and catalog-item autocomplete). On submit, a brand-new item never gets a category up front — `ListDetailsPage.listItemFormSubmitHandler` stashes the typed text into `pendingCategoryAssignment` and opens `AssignItemCategoryModal`, which prompts for a category name (autocomplete over existing categories) and, on confirm, resolves/creates that category and dual-writes to the catalog if the item text isn't already there (`handleConfirmCategoryAssignment`). Skipping the prompt creates the item with `categoryId: undefined`, landing it in the synthetic "Nezaradené" (uncategorized) bucket.

Items are grouped for display by `groupListItemsByCategory.js`, which buckets by category **name** (falling back to the "Nezaradené" label) and is rendered by `ListOfItems.jsx`'s `renderGroups`, with each category shown as a `CategoryToggleButton` header (`{name} (count)`) for both the "active" and "done" sections.

A directly analogous interaction already exists in `CategoryGroup.jsx` (used by the catalog-management modal): each category header has an `AddIcon` button that opens an inline add-item form scoped to that category.

## Scope

In scope:

- Each category header in the **active** section of the list view (including "Nezaradené") gets a small add-item icon button.
- Clicking it opens the existing `ListEditorForm` modal (same modal the top-of-list button opens), pre-targeted at that category, and skips `AssignItemCategoryModal` since the category is already known.
- Submitting creates the item directly in that category; for a real category not yet represented in the catalog, the item is also dual-written to the catalog (matching today's normal create-flow behavior). For "Nezaradené," the item is created with no `categoryId` and no catalog write (matching today's "skip" behavior).
- While this preset-category form is open, the catalog-picker icon and catalog-item autocomplete are hidden — this entry point is a focused "type a name, land in this category" form, since picking an existing catalog item would route through that item's own category and conflict with the one the user just clicked.
- Duplicate-item and minimum-length validation are unchanged.

Out of scope:

- Add-item affordance on **done**-section category headers (new items are never created already-done).
- Any change to the top-of-list add button, the catalog picker, or `AssignItemCategoryModal`'s own flow.
- Reworking `groupListItemsByCategory`'s grouping-by-name approach beyond adding a `categoryId` field to each returned group.

## Design

### 1. `groupListItemsByCategory.js`

Each returned group gains a `categoryId` field (the real category's `id`, or `undefined` for the "Nezaradené" bucket) alongside the existing `categoryName` and `entries`:

```js
{ categoryName: "Ovocie", categoryId: "cat123", entries: [...] }
{ categoryName: "Nezaradené", categoryId: undefined, entries: [...] }
```

Internally this means the intermediate `Map` stores `{ categoryId, entries }` per name instead of a bare entries array.

### 2. `ListOfItems.jsx`

- New prop `onAddItemToCategory(categoryId, categoryName)`.
- The category-header row (currently just `CategoryToggleButton`) becomes a flex row: the toggle button (now `flex: 1` instead of `width: 100%`) plus, **only when `sectionKey === "active"`**, an `IconButton` using `AddIcon` (imported from `../ui/icons`, same icon `CategoryGroup.jsx` uses) with `altName={t("item.addToCategory", { category: categoryName })}`, calling `onAddItemToCategory(categoryId, categoryName)` on click.
- Done-section headers render unchanged (no button).

### 3. `ListDetailsPage.jsx`

- New state: `presetCategory` (`null | { categoryId, categoryName }`).
- New handler `handleAddItemToCategoryClick(categoryId, categoryName)`: sets `presetCategory`, opens the create form (`isCreatingListItem = true`), clears `editingItem`/`deletingItemId`/`localError` — mirroring the existing top-of-list open handler.
- `listItemFormSubmitHandler`'s create branch (after the existing text-required / too-short / duplicate checks):
  - If `presetCategory` is set:
    ```js
    const { categoryId: presetCategoryId, categoryName } = presetCategory;
    const categoryId =
      presetCategoryId && !isInCatalog(listItemText)
        ? await saveToCatalog(listItemText, categoryName)
        : presetCategoryId;
    if (presetCategoryId && !categoryId) return; // saveToCatalog failed; leave form open
    await createItem(listItemText, categoryId);
    setPresetCategory(null);
    ```
  - Otherwise, the existing `pendingCategoryAssignment` / `AssignItemCategoryModal` path is unchanged.
- `cancelListItemEditingHandler` additionally clears `presetCategory`.
- The `ListEditorForm` render: when `presetCategory` is set, pass `onOpenCatalogPicker={undefined}` and `onPickCatalogItem={undefined}` (same style as the existing `isUpdating ? undefined : ...` pattern) to hide the catalog-picker icon and autocomplete.
- `ListOfItems` gets the new `onAddItemToCategory={handleAddItemToCategoryClick}` prop.

### 4. i18n

New key `item.addToCategory` (interpolated with `{{category}}`) in `src/locales/sk.json` and `en.json`, e.g. sk: `"Pridať položku do kategórie {{category}}"`, en: `"Add item to category {{category}}"`.

### 5. Error handling

Unchanged validation (empty text, too-short, duplicate). The only new failure path is `saveToCatalog` failing when dual-writing a new item's catalog entry for a real category — in that case the item is not created and the form stays open, mirroring `handleConfirmCategoryAssignment`'s existing `if (!categoryId) return false` behavior.

### 6. Testing

- `groupListItemsByCategory.test.js`: assert `categoryId` is present and correct per group, including `undefined` for the uncategorized bucket.
- `ListOfItems.test.jsx`: the add-button renders on active category headers (including "Nezaradené") and not on done-section headers; clicking it calls `onAddItemToCategory` with the right `(categoryId, categoryName)`.
- `ListDetailsPage.test.jsx`: submitting via a preset category creates the item with that `categoryId` and skips `AssignItemCategoryModal`; submitting via "Nezaradené" creates with `categoryId: undefined` and no catalog write; submitting a not-yet-cataloged item under a real category dual-writes to the catalog.
- New e2e scenario (extending `e2e/list-category-grouping.spec.js` or `e2e/categoryid-on-item.spec.js`): click a category's add button, type an item, submit, and assert the item lands under that category without the assign-category modal appearing.

## Version bump

Per project convention, this PR bumps `package.json` version alongside the change.
