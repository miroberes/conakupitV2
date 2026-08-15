# Catalog search (Picker + Manage)

Date: 2026-08-15

## Context

Issue [#192](https://github.com/miroberes/conakupitV2/issues/192) lists "Search/filter box inside a list" as one of five backlog items, unweighted — but search across the app turned out to span several independent surfaces with different data shapes and, in one case, privacy implications: list items, the catalog, users, categories, possibly the list-of-lists. This spec covers the first slice: **searching the catalog**, in the two modals that already share the same underlying data and components but have no way to jump straight to an item.

`CatalogPickerModal` (pick an existing catalog item to add to the current list) and `CatalogManageModal` (rename/move/delete catalog items, manage categories) both render catalog items inside a "my categories / system categories" accordion (`CatalogSection` → `CategoryGroup`), one section and one category open at a time. As a catalog grows, finding an item means manually expanding categories one by one. Both already share `groupCatalogItemsByCategory.js` for that grouping.

This is distinct from two existing type-ahead mechanisms that stay as-is:
- `ListEditorForm.jsx` suggests matching catalog items as you type a *new* item name (`item.text.toLowerCase().includes(query)`).
- `CategoryNameField.jsx` prefix-matches existing category names when naming/renaming a category.

Neither lets you search what's already *displayed* — that's the gap this spec closes.

## Non-goals

- List-item search (active/done items within a single list), user search (for sharing), and any list-of-lists search are separate, independently-scoped follow-ups — not covered here.
- No new Firestore reads or schema changes. Search filters data the modals already load.

## Shared filtering logic

New pure helper, `src/components/modals/filterCatalogItems.js` (sibling to the existing `groupCatalogItemsByCategory.js`):

```
filterCatalogItems(items, categories, query) → items whose own text OR
  their owning category's name contains the normalized query, sorted by text
```

- Match scope: item text **and** category name, so a query like "mliečne" surfaces every dairy item even if none of their names contain that word — a flat result list is far more useful this way than text-only matching.
- Normalization: trim + lowercase + NFD diacritic-fold. This exact 4-line pattern is already duplicated twice (`CatalogContext.jsx`'s `normalizeForComparison`, `utils/nickname.js`'s `normalizeNicknameKey`). This feature adds a third copy as a small shared utility, `src/utils/textNormalize.js` (`export function foldForSearch(s)`), but does **not** refactor the two existing call sites to use it — that's an unrelated change outside this feature's scope, even though the duplication is a little unfortunate. A future cleanup could consolidate all three.
- Empty/whitespace-only query is not "searching" — that decision lives in each modal (see below), not in this pure function. Called with an empty query, `filterCatalogItems` just returns everything matched (i.e., everything), keeping it a predictable, independently-testable utility.

## Per-modal UI behavior

Both modals get one `<Input>` search box at the top (above the "my"/"system" sections), with local `searchQuery` state — same pattern as the existing local `openSection`/`openCategoryId` state, no lifting to context.

**While `searchQuery` is non-empty**, both modals replace their accordion with a flat list of matching items, each row showing the item text plus a small muted category-name label. Clearing the box reverts to the accordion, and whatever section/category was open before is untouched — search never writes to that state.

### `CatalogPickerModal`

Trivial: each flat row is the same `<ItemButton onClick={() => onPick(item)}>` already used per-item today, plus the category label. No permission nuance — it already shows system items to every user.

### `CatalogManageModal`

The per-item row (text / edit / move / delete icon buttons, plus the inline edit-form and move-form) is currently a closure inside `renderGroup` that reads its enclosing category from `renderGroup`'s own argument (the move-form needs `category.name` for `excludeCategory`). This gets extracted into `renderItem(item, category)` — identical logic, just taking its category explicitly instead of via closure — callable from both `renderGroup` (grouped view, passing `group.category`) and the new flat view (search results, passing each item's own looked-up category).

**Permission nuance:** today, non-admins never see the "system categories" section at all (`showSystemSection = isAdmin`) — a UX choice to reduce clutter in the *management* modal, not a security rule (they can already read system items elsewhere, e.g. in Picker). Search results respect that same choice: a non-admin's search only matches within "my" categories. Search must not surface a whole section the browse view deliberately hides from them in this modal.

**Empty state:** a small "no results" message when the query matches nothing (new i18n key).

## i18n

New keys, both `src/locales/sk.json` and `src/locales/en.json`:
- `catalog.searchPlaceholder`
- `catalog.noSearchResults`

## Testing

- **Unit:** `filterCatalogItems.test.js` — matches by item text, matches by category name, diacritic/case-insensitive, empty query returns everything.
- **Component:** `CatalogPickerModal.test.jsx` — search filters to a flat cross-category list; clicking a result still calls `onPick`; clearing reverts to the accordion.
- **Component:** `CatalogManageModal.test.jsx` — flat results keep working edit/move/delete actions per item; non-admin search excludes system items even though admin search includes them; empty-results message; clearing search preserves whatever section/category was open before.
- **E2E:** one new scenario added to each of the existing `e2e/catalog-picker-counts.spec.js` and `e2e/catalog-manage.spec.js` (not new files), exercising search end-to-end against `dev:mock` seed data.

## Rollout

No schema change, no Firestore rules change, no migration. Version bump per standing project practice, included in the same PR.
