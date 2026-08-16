# List-item search (Active + Done)

Date: 2026-08-16

## Context

Issue [#192](https://github.com/miroberes/conakupitV2/issues/192) lists "Search/filter box inside a list" as one of five backlog items. The [catalog search spec](2026-08-15-catalog-search-design.md) covered the catalog (`CatalogPickerModal`/`CatalogManageModal`) and explicitly scoped list-item search out as a separate follow-up. This spec covers that follow-up: searching the items (both Active and Done sections) of the currently open list, rendered by `ListOfItems`.

`ListOfItems` groups items by category (`groupListItemsByCategory.js`) into an accordion of collapsible categories within two collapsible sections (Active, Done), each category/section toggle state held locally (`closedCategories`, `openSections`). As a list grows, finding one item among many categories means expanding sections/categories one by one — the same problem catalog search solved for the catalog, now for the list itself.

## Non-goals

- Catalog search (already shipped) and user search (for sharing) are untouched.
- List-of-lists search ("Moje zoznamy") is a separate, unscoped follow-up.
- No new Firestore reads or schema changes — search filters items the list already has loaded via `onSnapshot`.

## Header UI

A new search icon button is added to `HeaderRow` in `ListDetailsPage.jsx`, alongside (but not gated by ownership like) the existing edit/share/delete icons — every list member can search. Clicking it:

- Swaps `ListNameHeading` for a `type="search"` `<Input>` (autofocused), placeholder `list.searchPlaceholder`.
- Hides the edit/share/delete icons while active, to keep the row uncluttered on mobile. The back button stays.
- Acts as a close button on second click: closes the input and clears the query, reverting to the heading.

Two new pieces of UI-only state on `ListDetailsPage` (which already owns all UI-only state per project convention): `isSearchingList` (bool) and `listSearchQuery` (string). `listSearchQuery` is passed to `ListOfItems` as a new `searchQuery` prop.

New icon: `SearchIcon`, added to `src/components/ui/icons.jsx` (no search icon exists in the icon set yet).

## Filtering logic (in `ListOfItems`)

New pure helper `src/components/lists/filterItemGroups.js`, sibling to `groupListItemsByCategory.js`, reusing the existing `foldForSearch` normalizer (`src/utils/textNormalize.js`) for consistency with catalog search:

```
filterItemGroups(groups, query) → groups, with each group's entries
  reduced to those whose own text matches, or — if the group's own
  categoryName matches — left untouched (whole category kept);
  groups left with zero entries are dropped.
```

`groups` here is the array shape already produced by `groupListItemsByCategory` (`{ categoryName, categoryId, entries: [{ id, item }] }[]`), so this operates *after* grouping rather than on raw items — the display stays grouped, never flattened (unlike catalog search's flat-list-while-searching approach), since category grouping is core navigation for this view (add-to-category, collapse/expand).

Applied independently to `activeGroups` and `doneGroups` only while `searchQuery.trim()` is non-empty (`isSearching`, mirroring `CatalogPickerModal`'s own gate). `renderGroups`/`renderSectionBanner` are otherwise unchanged — they just receive filtered groups.

**Match scope**: item text OR owning category's name, same rule as catalog search. Typing a category name surfaces every item in it, even ones whose own text doesn't match.

**Auto-expand, non-destructively**: rather than mutating `closedCategories`/`openSections` when a search starts, the *computed* open state at render time becomes `isSearching || <existing collapsed/open check>`. Clearing the search needs no explicit restore — the underlying collapse state was never touched, so whatever was collapsed before search reappears collapsed once `isSearching` goes false again.

**Section banners while searching**: the "collapse/expand all" and "clear done" icon buttons are hidden on both banners while searching (a filtered view combined with a bulk collapse or bulk delete would be ambiguous about scope — all matching items, or everything the section actually contains?). The count shown next to each heading (e.g. "Aktívne (2)") reflects the filtered count while searching, the section total otherwise.

**No matches**: if both `activeGroups` and `doneGroups` are empty after filtering, a new `item.noSearchResults` message replaces the list body, parallel to catalog search's empty state.

## i18n

New keys, both `src/locales/sk.json` and `src/locales/en.json`:
- `list.search` — search icon button alt/aria text
- `list.searchPlaceholder` — input placeholder
- `item.noSearchResults` — empty-state message

## Testing

- **Unit**: `filterItemGroups.test.js` — matches by item text, matches by category name (whole category kept), case/diacritic-insensitive (via `foldForSearch`), empty query returns groups untouched, groups left with zero entries are dropped.
- **Component**: `ListOfItems.test.jsx` — `searchQuery` prop filters both Active and Done groups; a category-name match surfaces items whose own text doesn't match; a category/section collapsed via prior user interaction still shows its match while `searchQuery` is set; clearing `searchQuery` (back to `""`) restores the prior collapse state; no-results message when nothing matches anything; collapse-all/clear-done icons absent from banners while searching; counts reflect filtered totals while searching.
- **Component**: `ListDetailsPage.test.jsx` — clicking the header search icon swaps the heading for the input and hides edit/share/delete icons; typing updates the `searchQuery` passed down to `ListOfItems`; clicking the icon again (or clearing) closes the input and reverts to the heading.
- **E2E**: one new `e2e/list-item-search.spec.js` — toggle search open, type a query matching an item in one category, type a query matching a category name (surfacing all its items), clear the query, verify the view reverts to its pre-search collapse state.

## Rollout

No schema change, no Firestore rules change, no migration. Version bump per standing project practice, included in the same PR.
