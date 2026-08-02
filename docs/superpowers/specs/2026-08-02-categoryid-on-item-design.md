# categoryId stored on list items (issue #90 root cause #2)

Date: 2026-08-02

## Context

[docs/superpowers/handoffs/2026-08-02-catalog-category-correctness-handoff.md](../handoffs/2026-08-02-catalog-category-correctness-handoff.md)
identified two root causes behind issue #90's live symptom (chip-added items
silently landing in "Nezaradené"):

1. **Cross-user catalog leak** — `catalogItems`/`catalogCategories` are
   readable by any authenticated user with no ownership scoping, so one
   user's private catalog leaks into another's chip suggestions and
   `isInCatalog` check. Designed (not yet implemented) in
   [2026-08-02-catalog-cross-user-privacy.md](../plans/2026-08-02-catalog-cross-user-privacy.md).
2. **List items never store their own category** — `lists/{listId}/items/{itemId}`
   has no `categoryId`; category is re-derived at render time by fuzzy-matching
   `listItemText` against `catalogItems`. This doc designs the fix for that,
   per the handoff's explicit instruction to sequence it before revisiting #1.

This design also folds in two things surfaced while working through it:

- Removing the `catalogEnabled` user flag entirely (dead weight — see
  "Removing `catalogEnabled`" below).
- A name-dedup rule for category suggestions, needed once system category
  names and forked personal copies can coexist.

## Scope

In scope:

- `categoryId` field on list items, set once at creation (or via explicit
  reassignment), never re-derived.
- Three item-creation paths (typed new text, chip pick, catalog-picker pick)
  restructured around this.
- The existing per-row "move to category" action extended to also set the
  clicked item's own `categoryId`.
- Deletion of the fuzzy text-matching grouping logic.
- Removal of the `catalogEnabled` flag and everything gating on it.
- A shared name-dedup helper for category suggestion lists.

Out of scope (explicitly deferred):

- Migration/backfill for existing items — see "Migration" below.
- A UI to change an already-created item's category outside the "move to
  category" action (no separate category field on the item edit form).
- Root cause #1's scoping fix is a **prerequisite this design depends on**
  (see "Dependency on the privacy-scoping fix"), but implementing it is not
  itself new scope — it's already designed in the linked plan doc.

## Data model

```
lists/{listId}/items/{itemId}
  listItemText: string
  listItemDone: boolean
  createdAt: Timestamp
  createdBy: string (uid)
  categoryId?: string        ← NEW. Absent = uncategorized (Nezaradené).
  doneBy: {...}[]
  undoneBy: {...}[]
```

No change to `catalogItems`/`catalogCategories` schemas. No change needed to
`firestore.rules` for item create/update: the create rule
(`request.resource.data.createdBy == request.auth.uid`) already permits an
extra `categoryId` field with no modification, and the update rule's
`isListOwner() || isCreator()` branch already permits changing any field
(including a new `categoryId`) for those users — which is exactly who the
"move to category" action is gated to client-side.

**No server-side validation that `categoryId` points to a category the
writer can see.** If a client set it to something bogus or inaccessible, the
grouping lookup (below) just fails to find a match and falls back to
Nezaradené — same as absent. No crash, no leak (items are already
list-membership-scoped; `categoryId` is only ever used as a display label
looked up against the categories *this* client already legitimately
subscribes to).

## Item creation: three flows

All three continue to converge on `ListsContext.createItem`, which gains an
optional second argument: `createItem(text, categoryId)`. This threads
through `serviceCreateItem(listId, text, uid, categoryId)` in
`src/services/lists.js`/`lists.real.js`/`lists.mock.js`, written as the
`categoryId` field (omitted/undefined when not provided).

### Flow A — typed text, no match anywhere in the (scoped) catalog

The "genuinely new item" case. **Blocking**: the item is not created until
the modal resolves.

1. User submits the add-item form. `isInCatalog(text)` (unchanged function,
   now correctly scoped once the privacy fix lands) returns `false`.
2. `ListDetailsPage` stashes the pending text and opens
   `AssignItemCategoryModal` (repurposed `SaveToCatalogModal`) with
   `alsoSaveToCatalog: true`.
3. The modal's category field shows the deduped suggestion list (see
   "Category suggestion dedup" below) — own + system, own wins on a name
   collision. Field starts blank, nothing pre-selected.
4. **Confirm with a category name**: resolve via the existing
   `resolveOrCreateCategoryId(name)` — searches only the user's own
   categories for a match; creates a new own category if not found (this is
   what forks a personal copy when the picked name is a system category's
   name — no change needed to this function). Then:
   - `createItem(text, resolvedCategoryId)`
   - `saveToCatalog(text, categoryName)` (existing dual-write, unchanged) —
     always succeeds, since the resolved category is always the user's own
     by construction.
5. **Skip**: `createItem(text, undefined)` — item created uncategorized, no
   catalog write.

### Flow B — typed text or chip pick that matches an existing catalog entry

Unifies what were two different behaviors today (chip pick used to skip
straight to creation with no prompt at all). The branching signal is
**whether the text matches**, not how the user arrived at it.

1. Either: user submits typed text and `isInCatalog(text)` is `true`; or
   user clicks a chip suggestion in `ListEditorForm`.
2. `ListDetailsPage` stashes the pending text and opens the same
   `AssignItemCategoryModal`, this time with `alsoSaveToCatalog: false`.
   Same deduped suggestion list, same blank starting field — **no pre-fill
   from the matched catalog entry's current category**, manual assignment
   every time.
3. **Confirm with a category name**: resolve via a new
   `resolveVisibleOrCreateCategoryId(name)` — searches *all* visible
   categories (own + system) for a match, reusing that id directly if found
   (own or system, no fork needed — this only sets a field on the list
   item, not a catalog write); creates a new *own* category only if the name
   matches nothing at all. Then `createItem(text, resolvedCategoryId)`.
   **No catalog write** — `catalogItems`/`catalogCategories` are left
   completely untouched. ("The catalog items should live a separate life.")
4. **Skip**: `createItem(text, undefined)`.

### Flow C — explicit pick from `CatalogPickerModal`

Unchanged trigger (browse-and-pick modal), but no longer just `createItem(text)`:

1. User clicks a specific item row, which is one unambiguous `catalogItem`
   document with a known `categoryId`.
2. `createItem(text, pickedCatalogItem.categoryId)` — copied straight
   through, no modal, no write to the catalog (nothing new to add).

## Category reassignment ("move to category" row action)

Today (`ListRow.jsx` → `ListOfItems.jsx` → `onReassignCategory`) this button
moves the underlying **catalog item's** category, which — because grouping
is currently a render-time text match — cascades to every list item with
matching text, across every list. That cascade goes away with per-item
`categoryId`; this action gets redefined to be scoped to the one item
clicked, while still keeping the catalog in sync when there is one:

- Available whenever the item is editable by the current user (existing
  `canEditOrDelete = isListOwner || item.createdBy === currentUserId`
  check already computed per-row in `ListOfItems.jsx` — this action no
  longer needs `matchedCatalogItem`/`canManageCatalogItem` at all, since
  matching is gone).
- On confirm with a category name:
  1. Resolve the name via `resolveOrCreateCategoryId` (own-only, same
     resolution as Flow A — this action can create/reuse the user's own
     catalog category).
  2. `updateItem(itemId, { categoryId: resolvedId })` — **always**, fixes
     the specific item the user is looking at.
  3. **Best-effort catalog sync**: look up a manageable catalog item with
     matching normalized text (`findOwnCatalogItemByText(text, catalogItems,
     currentUserId)` — a small on-demand exact-text lookup, not the deleted
     fuzzy-matching-at-render-time logic). If one exists,
     `moveCatalogItemToCategory` on it too, same as today. If none exists
     (item was created via skip, or never touched the catalog), skip this
     step silently — no error, the list item is still correctly recategorized.

This also fixes the retroactive-everywhere bug as a side effect: reassigning
now only ever touches the one item clicked, plus (optionally) the one
catalog entry with matching text — never every list item anywhere that
happens to share the text.

## Migration

None. Existing items with no `categoryId` render under Nezaradené — same
outcome as any other uncategorized item, no backfill script, no special
casing. This was an explicit decision: simpler than reconstructing history
from the (about to be deleted) text-matching logic.

## Grouping logic (`groupListItemsByCategory.js`)

`findMatchingCatalogItem` and all fuzzy/normalize text-matching is deleted.
Replaced with a direct lookup:

```js
export default function groupListItemsByCategory(
  items,
  categories,
  uncategorizedLabel,
) {
  const categoryById = new Map(categories.map((c) => [c.id, c]));
  const groups = new Map();

  Object.entries(items).forEach(([id, item]) => {
    const category = item.categoryId && categoryById.get(item.categoryId);
    const categoryName = category ? category.name : uncategorizedLabel;
    if (!groups.has(categoryName)) groups.set(categoryName, []);
    groups.get(categoryName).push({ id, item });
  });

  // ...same sort/return shape as today, minus matchedCatalogItem
}
```

Callers lose the `catalogItems` parameter (no longer needed for grouping)
and the `matchedCatalogItem` field on each entry. `ListOfItems.jsx`'s
`canReassignCategory`/`onReassignCategory` wiring updates accordingly (see
"Category reassignment" above — no longer derived from grouping output at
all, computed directly from the item and `catalogItems`).

An item whose `categoryId` points at a category that no longer exists
(e.g. the category was since deleted) falls back to Nezaradené the same way
an absent `categoryId` does — no special handling needed, `categoryById.get`
just returns `undefined` either way.

## Category suggestion dedup

Wherever `CategoryNameField` is used to pick/type a category **name**
(the new-item modal, the chip/typed-match modal, and the "move to category"
field in `CatalogManageModal`), the suggestion list must merge own + system
categories deduplicated by name, own winning on a collision — otherwise a
user who has forked a system category name would see two identically-labeled
chips with no way to tell them apart.

New shared helper in `CatalogContext.jsx`, `categorySuggestionNames`: own
categories (created by the current user, non-system) sort first, then a
dedupe-by-name pass keeps only the first category seen per name — so an own
category always wins over a system one sharing its name, and every other
name (own-only or system-only) passes through untouched.

```js
const categorySuggestionNames = useMemo(() => {
  const own = categories.filter((c) => !c.isSystem && c.createdBy === user?.uid);
  const rest = categories.filter((c) => c.isSystem || c.createdBy !== user?.uid);
  const byName = new Map();
  [...own, ...rest].forEach((c) => {
    const key = c.name.trim().toLowerCase();
    if (!byName.has(key)) byName.set(key, c);
  });
  return [...byName.values()].map((c) => c.name);
}, [categories, user]);
```

This replaces `manageableCategoryNames` as the prop passed to
`AssignItemCategoryModal` (both flows) and to the move-to-category
`CategoryNameField` in `CatalogManageModal`. It does **not** change
`CatalogManageModal`'s or `CatalogPickerModal`'s own "My catalog"/"System
catalog" section rendering (those list actual catalog items grouped by
their real category, unaffected by this suggestion-only dedup) or the
`resolveOrCreateCategoryId`/`resolveVisibleOrCreateCategoryId` resolution
logic, which continue to look at the real `categories` array, not this
deduped display list.

## Removing `catalogEnabled`

Investigated during this design: `catalogEnabled` (per-user flag, added in
issue #40, console-only, no in-app UI, never exercised by any test or seeded
mock account) only ever gates catalog **writes**. The write boundary between
"my own catalog" and "the system catalog" is already fully and separately
enforced by `isSystem`/`createdBy`/`isAdmin` checks in `firestore.rules`
(non-admins can never write into a system category, full stop — independent
of this flag). `catalogEnabled` adds no state that isn't already implied by
that boundary, and its removal fits this design's scope because Flow A now
depends on catalog writes always succeeding (see Flow A step 4) — no
conditional-skip-on-permission case to design around.

Removed:

- `users/{uid}.catalogEnabled` — field no longer read, written, or enforced.
  Existing documents that already have the field keep it; it's simply
  ignored (no migration to strip it).
- `firestore.rules`: `catalogEnabled()` function and all its usages in the
  `catalogCategories`/`catalogItems` create/update/delete rules. The
  `users/{uid}` update rule keeps protecting `role` from self-write; drops
  `catalogEnabled` from the protected-keys list.
- `AuthContext.jsx`: `canEditCatalog` derived value.
- `CatalogContext.jsx`: `canManageCategory` simplifies to
  `isAdmin || (!category.isSystem && category.createdBy === user?.uid)`;
  `canManageCatalogItem` simplifies to `isAdmin || item.createdBy === user?.uid`.
- `CatalogManageModal.jsx`: `canEditCatalog` prop and the "management
  disabled" `Notice`.
- `ListDetailsPage.jsx`: `canEditCatalog` gating around the save-to-catalog
  trigger (moot regardless — that whole trigger point is restructured into
  Flow A/B above).
- i18n: `catalog.manageDisabled` key, `src/locales/sk.json` and `en.json`.
- Tests referencing any of the above (`AuthContext.test.jsx`'s
  `canEditCatalog` cases, `CatalogContext.test.jsx`'s disabled-user cases,
  `CatalogManageModal` disabled-notice test) removed rather than adapted.

Note found along the way, now moot: `CatalogManageModal`'s "New category"
button was never gated by `canEditCatalog` in the first place (a
pre-existing inconsistency) — irrelevant once the flag is gone, since
creating your own category is always allowed for everyone regardless.

## Dependency on the privacy-scoping fix

Flow A/B's branching (`isInCatalog`) and the suggestion dedup both read from
`CatalogContext`'s `catalogItems`/`categories`, which today are **unscoped**
(root cause #1 — any user's private catalog is currently readable by
everyone). Until
[2026-08-02-catalog-cross-user-privacy.md](../plans/2026-08-02-catalog-cross-user-privacy.md)
is implemented, this design's branching logic would still leak: a user's
item could route into Flow B (skip catalog write) or get deduped away in
suggestions because of catalog data belonging to a user they can't see.

Neither design requires changing the other's logic — `isInCatalog` and the
dedup helper are correct as soon as `catalogItems`/`categories` are properly
scoped, no code in this design needs to change. Implementation order:
**scoping fix lands first** (or in the same PR/plan), categoryId-on-item on
top of it.

## Testing

Unit/component (Vitest/RTL):

- `groupListItemsByCategory`: direct categoryId → category.name lookup;
  absent categoryId → Nezaradené; categoryId pointing at a deleted category
  → Nezaradené.
- `ListsContext.createItem`: passes `categoryId` through when provided,
  omits it when not.
- `CatalogContext`: `resolveVisibleOrCreateCategoryId` (new) — reuses an
  existing own or system category id by name; creates an own category only
  on no match. `categorySuggestionNames` — dedup, own wins over system on
  name collision.
- `AssignItemCategoryModal` (repurposed `SaveToCatalogModal`): confirm
  triggers `alsoSaveToCatalog`-conditional catalog write; skip never writes
  to the catalog; suggestion list matches the deduped helper's output.
- `ListOfItems`/`ListRow`: "move to category" available based on
  `canEditOrDelete`, not catalog-item matching; confirm calls both
  `updateItem` (categoryId) and, when a matching own catalog item exists,
  `moveCatalogItemToCategory`; confirms it's skipped (not errored) when no
  match exists.
- Delete `AuthContext.test.jsx`/`CatalogContext.test.jsx`/
  `CatalogManageModal.test.jsx` cases tied to `catalogEnabled`.

Playwright e2e (extends existing catalog specs):

- Typed brand-new item text → blocking modal → confirm with a category →
  item shows under that category; catalog gains an entry.
- Typed brand-new item text → skip → item shows under Nezaradené; no
  catalog entry created.
- Chip suggestion pick → blocking modal (blank, not pre-filled) → confirm
  → item shows under chosen category; catalog entry for the matched item is
  unchanged.
- Catalog-picker pick → item immediately shows under the picked item's
  existing category, no modal.
- Picking a system category's name for a brand-new item → item's category
  and a new own category with that name both exist; system category
  untouched.
- "Move to category" on one item does not affect any other list item with
  the same text, in this list or another.
- A pre-existing item (seeded with no `categoryId`) renders under
  Nezaradené without error.
