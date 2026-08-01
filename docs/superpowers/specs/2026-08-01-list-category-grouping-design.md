# Group shopping-list items by category, with manual recategorization

Date: 2026-08-01

## Context

The list view (`ListOfItems`) currently renders every item in a single flat, alphabetically-sorted list. GitHub issue [#18](https://github.com/miroberes/conakupitV2/issues/18) asks to group/sort active items by catalog category instead, so shopping in-store follows aisle order. The issue predates the catalog-category-ownership rework ([2026-07-30-catalog-editable-collapsible-design.md](2026-07-30-catalog-editable-collapsible-design.md) and later work): it describes catalog items as carrying a flat `category` string, when in the current schema `catalogItems` reference a `categoryId` into a separate `catalogCategories` collection. List items themselves (`lists/{listId}/items/{itemId}`) carry no category reference at all today — only `listItemText`, `listItemDone`, `createdAt`.

While designing this, issue [#69](https://github.com/miroberes/conakupitV2/issues/69) surfaced as tightly coupled: it asks for the ability to move a catalog item into a different category, both from the manage-catalog dialog and from the list view itself (when a shopper notices something's mis-grouped). Since #69's fix (changing a catalog item's `categoryId`) only matters if something reads `categoryId` live to group the list view, and #18's grouping only stays correct over time if there's a way to fix a bad match, the two are designed and implemented together here.

## Scope

In scope:

- List items are grouped by category in `ListOfItems`, both active and done items together (no separate "completed" section).
- Grouping is computed at render time by cross-referencing each item's text against the current user's relevant `catalogItems` (their own + system) — no new field on list items, no migration.
- Groups sort alphabetically by category name; items within a group sort alphabetically, same collation as today's flat sort. True custom aisle-ordering (drag-to-reorder categories) is a natural follow-up, not this issue.
- The "save to catalog?" prompt moves from firing on mark-done/delete to firing immediately when a freshly-typed item (no catalog match) is added, so an item is grouped correctly from the moment it appears. The old mark-done/delete triggers are removed.
- Skipping the prompt now saves the item into a real, per-user "Nezaradené" (uncategorized) category instead of leaving the catalog untouched, so every item resolves to some category.
- A new "move to another category" control, in both the manage-catalog dialog and the list view, lets a user reassign an existing catalog item's category by typing or picking a name (creating one if it doesn't exist yet) — the same resolve-or-create mechanism the save flow already uses, not a separate "pick from existing only" control.
- On a shared list, the list view's reassign control is restricted to the list's owner, regardless of whether a non-owner viewer happens to have their own matching catalog entry.
- A Firestore rules tightening: `catalogItems` update rules gain the same "target category must be one you can manage" check `create` already has, scoped to only when `categoryId` is the field changing (see Design §1).

Out of scope:

- Migrating any pre-existing uncategorized items — there are no real users yet, so every item goes through the new creation-time flow from the start.
- Keeping a single "Nezaradené"/"Uncategorized" category in sync across a language switch. It's created via the normal resolve-or-create-by-name path using the current UI language's translated string, so switching the app's language after some items already skipped into "Nezaradené" will produce a second, separate "Uncategorized" category rather than reusing the first. A more robust fix (a dedicated `isUncategorized` flag instead of name-matching) is a reasonable future refinement if this proves annoying in practice.
- Cross-user category consistency on shared lists in general (e.g. the same item text resolving to different categories, or no match at all, for two different members). This is an existing property of the per-user catalog model, not something introduced or fixed here.
- Any change to `CatalogPickerModal`'s item-selection flow — picking an existing catalog item already implies a match, so it never triggers the save/prompt flow.

## Design

### 1. Firestore rules

Today's `catalogItems` update/delete rule doesn't check the target category on an update at all — only that the item's owner (or an admin) is doing the write:

```
allow update, delete: if request.auth != null
              && (isAdmin() || (catalogEnabled() && resource.data.createdBy == request.auth.uid));
```

This was harmless while nothing could change `categoryId` after creation, but the new "move to another category" feature makes it exploitable (a crafted request could move an owned item into a category it has no business being in). Split into separate `update`/`delete` rules (`request.resource` isn't valid on a delete) and reuse the existing `targetCategory()` helper the `create` rule already has, only when `categoryId` is one of the changed fields:

```
allow update: if request.auth != null
              && (isAdmin() || (
                catalogEnabled()
                && resource.data.createdBy == request.auth.uid
                && (
                  !request.resource.data.diff(resource.data).affectedKeys().hasAny(['categoryId'])
                  || (targetCategory().createdBy == request.auth.uid && targetCategory().isSystem == false)
                )
              ));
allow delete: if request.auth != null
              && (isAdmin() || (catalogEnabled() && resource.data.createdBy == request.auth.uid));
```

`mockStore.js`'s mock mutators stay trust-the-UI, consistent with the rest of the mock (per precedent in the 2026-07-30 spec).

### 2. Services and `CatalogContext`

`src/services/catalog.real.js` / `catalog.mock.js` / `catalog.js`:

- New `moveCatalogItemToCategory(itemId, categoryId)` — real: `updateDoc(doc(db, "catalogItems", itemId), { categoryId })`; mock: `store.updateCatalogItem(itemId, { categoryId })` (the mock store's generic field-merge setter already handles this, no change needed there).

`src/contexts/CatalogContext.jsx`:

- Extract the "find a manageable category by name, or create one" logic currently inline in `saveToCatalog` into a private helper, `resolveOrCreateCategoryId(name)`. `saveToCatalog` calls it unchanged in behavior.
- New `moveCatalogItemToCategory(itemId, categoryName)`: resolves/creates the category via the same helper, then calls the new service function with the resolved id. Follows the existing try/catch → `catalogError` pattern used by every other mutator here.
- New `canReassignFromList(list)` isn't needed as a context helper — list ownership is already available as `list.ownerId` wherever `ListEditorPage` already has the current list loaded, so the owner check (`list.ownerId === user.uid`) is computed locally in `ListEditorPage`, not added to `CatalogContext`.

### 3. Matching: `groupListItemsByCategory`

New `src/components/lists/groupListItemsByCategory.js`, a pure function mirroring the existing `groupCatalogItemsByCategory.js`:

```js
function findMatchingCatalogItem(text, catalogItems, categoryById, currentUserId) {
  const normalized = text.trim().toLowerCase();
  const candidates = catalogItems.filter((ci) => {
    const category = categoryById.get(ci.categoryId);
    return (
      category &&
      (category.isSystem || category.createdBy === currentUserId) &&
      ci.text.trim().toLowerCase() === normalized
    );
  });
  if (candidates.length === 0) return null;
  // Prefer the user's own match over a system one if both exist.
  return candidates.find((ci) => !categoryById.get(ci.categoryId).isSystem) ?? candidates[0];
}

export default function groupListItemsByCategory(items, catalogItems, categories, currentUserId, uncategorizedLabel) {
  const categoryById = new Map(categories.map((c) => [c.id, c]));
  const groups = new Map();

  Object.entries(items).forEach(([id, item]) => {
    const match = findMatchingCatalogItem(item.listItemText, catalogItems, categoryById, currentUserId);
    const categoryName = match ? categoryById.get(match.categoryId).name : uncategorizedLabel;
    if (!groups.has(categoryName)) groups.set(categoryName, []);
    groups.get(categoryName).push({ id, item, matchedCatalogItem: match });
  });

  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b, "sk", { numeric: true, sensitivity: "accent" }))
    .map(([categoryName, entries]) => ({
      categoryName,
      entries: entries.sort((a, b) =>
        a.item.listItemText.localeCompare(b.item.listItemText, "sk", {
          numeric: true,
          sensitivity: "accent",
        }),
      ),
    }));
}
```

`matchedCatalogItem` being `null` (a race right after creation, or an orphaned reference to a since-deleted catalog item) is exactly what buckets an entry under `uncategorizedLabel` for display — same fallback path whether the item was never categorized or its category disappeared. `uncategorizedLabel` is passed in by the caller as `t("catalog.uncategorized")`, so the display-only fallback bucket's label always matches the current UI language even though the real "Nezaradené"/"Uncategorized" *category* an item might already be saved under is a fixed string picked at the time it was created (see §5 and the Out of Scope note on language switching).

### 4. `CategoryNameField` (shared input)

Extract the input + suggestion-chips markup currently inside `SaveToCatalogModal` into `src/components/modals/CategoryNameField.jsx` — a small controlled component (`value`, `onChange`, `categories: string[]`, `error?`). `SaveToCatalogModal` uses it unchanged in behavior. It's also used by the two new inline "move to category" forms below, so all three category-entry surfaces render and behave identically instead of `SaveToCatalogModal` growing a second mode.

### 5. Save-flow trigger changes (`ListEditorPage`)

- Remove the save-to-catalog trigger from `listItemMarkDoneClickHandler` and `listItemDeleteConfirmedHandler`.
- In `listItemFormSubmitHandler`'s create branch, after `createItem(listItemText)` succeeds: if `canEditCatalog !== false && !isInCatalog(listItemText)`, call `setSavingCatalogItemText(listItemText)` instead of immediately closing the add-item form; the form closes once the save-to-catalog modal resolves (save or skip), matching how it already behaves for the mark-done/delete triggers today.
- `handleSkipCatalogSave` becomes async and calls `saveToCatalog(savingCatalogItemText, t("catalog.uncategorized"))` before clearing state, instead of doing nothing.

### 6. `ListOfItems` / `ListRow` rendering

- `ListOfItems` computes groups via `groupListItemsByCategory` and renders a plain (non-collapsible — this is the active shopping view, not a management dialog) heading per group, followed by its items via the existing `ListRow`. Grouping replaces the current flat `sortedEntries` mapping; the checkbox/done/delete behavior of each row is unchanged.
- `ListRow` gains `matchedCatalogItem` and `canReassignCategory` (a bool, computed by the parent as `canManageCatalogItem(matchedCatalogItem) && isCurrentListOwner`) and `onReassignCategory(newCategoryName)`. When `canReassignCategory` and its new icon is clicked, the row swaps to an inline form with `CategoryNameField` and save/cancel — same interaction shape as the existing inline rename/add-item forms in `CategoryGroup`. The icon doesn't render at all when `matchedCatalogItem` is null (nothing to reassign yet) or `canReassignCategory` is false.
- `ListEditorPage` computes `isCurrentListOwner = lists?.[currentListId]?.ownerId === user.uid` and passes it down alongside the existing `canManageCatalogItem`/`catalogItems`/`categories` props already available there.

### 7. `CatalogManageModal` changes

- Each item row gains a third icon (next to edit/delete, gated the same way by `canManageCatalogItem(item)`) that opens an inline form — `CategoryNameField` plus save/cancel — calling the new `onMoveItemToCategory(itemId, categoryName)` prop, wired to `CatalogContext`'s `moveCatalogItemToCategory`. Only one row (across edit/rename/move) is ever in an editing state at a time, consistent with the existing `editingId` pattern.
- Since `CatalogManageModal` already subscribes to `catalogItems` reactively, a move performed from the list view (or another open tab) is reflected here automatically with no extra wiring — this was the main argument for matching by live cross-reference (§3) instead of caching a category on the list item.

### 8. i18n

New keys in `src/locales/sk.json` / `en.json`: `catalog.moveItem` (icon alt text — "presunúť položku do inej kategórie" / "move item to another category"), `catalog.uncategorized` ("Nezaradené" / "Uncategorized" — used both as the real fallback category name on skip, and as the display-only bucket label for unmatched items).

### 9. Testing

- Unit tests for `groupListItemsByCategory` (new, mirrors `groupCatalogItemsByCategory.test.js`): matching (own vs. system, tie-break), unmatched → fallback bucket, category and item sort order.
- `CatalogContext`: `moveCatalogItemToCategory` resolves/creates the category and updates the item, surfaces `catalogError` on failure; `resolveOrCreateCategoryId` extraction covered indirectly via existing `saveToCatalog` tests still passing unchanged.
- `CategoryNameField`: rendered value/suggestions/error, same coverage `SaveToCatalogModal`'s tests already exercise, moved onto the extracted component.
- `ListOfItems`: renders grouped headings; items with no catalog match render under the uncategorized label.
- `ListRow`: reassign icon hidden with no `matchedCatalogItem` or when `canReassignCategory` is false; inline form calls `onReassignCategory` with the entered name.
- `ListEditorPage`: adding a fresh unmatched item triggers the save prompt (not mark-done/delete anymore); skipping calls `saveToCatalog` with the uncategorized label; `isCurrentListOwner` gates the list-view reassign control correctly for a shared list's non-owner.
- `CatalogManageModal`: move-to-category inline form calls `onMoveItemToCategory` with the entered name.
- Playwright e2e (extends `e2e/catalog-manage.spec.js` and/or a new spec): adding an unmatched item groups it correctly after resolving the prompt; skipping lands it under "Nezaradené"; reassigning from the list view updates the manage dialog if opened afterward; a shared-list non-owner doesn't see the list-view reassign control.
