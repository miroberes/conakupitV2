# Copy or move an item to another list

Date: 2026-08-20

## Context

Issue #226: "copy or move item from one list to another list." A user editing
an item on `ListDetailsPage` should be able to send it to a different list of
theirs (or a list they're shared on) — either as a copy (item stays in the
source list too) or a move (removed from the source list).

This is item-level, unlike issue #205 ("send a list to another user",
implemented in
[2026-08-17-send-list-to-user-design.md](2026-08-17-send-list-to-user-design.md)),
which copies a whole *list* to a different *user* via an invite/accept flow.
Here both source and target lists already belong to the acting user's own
`lists` (owned or shared) — no new user, no invite, no new collection.

Clarified during brainstorming:
- Entry point: a new button inside the existing item-edit modal
  (`ListEditorForm`), next to the "move to category" button — not a new row
  icon. The edit modal only opens for items the user can already edit/delete
  (`isListOwner || item.createdBy === currentUserId`), so both copy and move
  inherit that gate for free; no separate permission check needed.
- Both copy and move are supported, chosen after picking a target list.
- The item's `categoryId` is scoped to whoever created it (see
  `2026-08-02-categoryid-on-item-design.md`). When the target's owner differs
  from the acting user (or even when it doesn't — resolving is cheap and
  uniform), the category is carried over *by name* into the acting user's own
  catalog via the existing `resolveOwnCategoryId`, exactly like
  `acceptListSend` already does for sent lists. If the name can't be resolved
  (item is uncategorized, or its category isn't visible to the acting user),
  the copy/move lands uncategorized.
- The new item in the target list always starts fresh: `listItemDone: false`,
  no `doneBy`/`undoneBy`, no notes carried over. It's a new document, not a
  reference — same "fresh start" rule `acceptListSend` uses.
- No auto-close on success. Per prior feedback on the send-list modal
  (`2026-08-17-list-send-preview-design.md` / PR #219), show an inline
  success message and require an explicit Close.

## Scope

In scope:
- A "copy/move to list" button in the item-edit form, visible only while
  editing an existing item (mirrors `onOpenMoveCategory`'s
  `isUpdating`-only gating).
- An embedded picker form (`MoveOrCopyItemToListForm`) listing the user's
  other lists (`lists` minus the current one), with Copy/Move actions against
  the selected target.
- Category carry-over by name into the acting user's own catalog.
- `ListsContext` gains two list-id-explicit primitives (`copyItemToList`,
  `moveItemToList`) alongside the existing `currentListId`-bound `createItem`.

Out of scope (explicit):
- Any new Firestore collection or rules change — copy/move is just an
  existing-shape `createItem` (any member can create) followed, for move, by
  the existing `deleteItem` (owner or creator only, already the modal's own
  gate). Current rules already cover both.
- Carrying over notes, `doneBy`/`undoneBy` history, or `notesEnabled` — the
  new item is a clean slate, same rule `acceptListSend` uses for received
  lists.
- Bulk copy/move (multiple items at once, or copying a whole category). One
  item at a time, from the existing single-item edit flow.
- Any transactional guarantee across the two list docs. Move does
  create-then-delete, sequentially, not inside one `writeBatch`. Worst-case
  failure mode (create succeeds, delete fails) leaves a harmless duplicate the
  user can see and delete — never data loss. A batch isn't used because the
  category resolution in between is a read (`resolveOwnCategoryId`), and (as
  already noted in the send-list design) Firestore batches can't read.

## Data model / rules

No changes. The target item is written with the same shape `createItem`
already produces (`listItemText`, `listItemDone: false`, `createdAt`,
`createdBy`, optional `categoryId`); the source item is removed with the
existing `deleteItem`, which already cleans up its `notes` subcollection.
Both are already-covered write shapes under `firestore.rules`'s existing
`items/{itemId}` `create`/`delete` rules.

## `ListsContext` changes

Two new functions, alongside the existing `createItem`/`deleteItem` (which
stay untouched — still implicitly scoped to `currentListId`):

```js
const copyItemToList = async (itemId, targetListId, categoryId) => {
  const item = items?.[itemId];
  if (!item || !user) return;
  await serviceCreateItem(targetListId, item.listItemText, user.uid, categoryId);
};

const moveItemToList = async (itemId, targetListId, categoryId) => {
  await copyItemToList(itemId, targetListId, categoryId);
  await deleteItem(itemId); // existing, deletes from currentListId + its notes
};
```

Both read the source item out of the already-subscribed `items` state (the
item being edited always belongs to the currently open list), so no extra
Firestore read is needed to know its text.

## Orchestration (`ListDetailsPage.jsx`)

Matches the existing pattern where category resolution lives at the page
level (`handleReassignItemCategory`, the accept-send handler in
`ListEditorPage.jsx`), not inside either context:

```js
const resolveCategoryIdForOwnCatalog = async (item) => {
  if (!item.categoryId) return undefined;
  const categoryName = categories.find((c) => c.id === item.categoryId)?.name;
  return categoryName ? resolveOwnCategoryId(categoryName) : undefined;
};

const handleCopyItemToList = async (itemId, targetListId) => {
  const categoryId = await resolveCategoryIdForOwnCatalog(items[itemId]);
  await copyItemToList(itemId, targetListId, categoryId);
};

const handleMoveItemToList = async (itemId, targetListId) => {
  const categoryId = await resolveCategoryIdForOwnCatalog(items[itemId]);
  await moveItemToList(itemId, targetListId, categoryId);
};
```

New state: `isMovingToList` (bool), reset alongside the other item-editing
state in `cancelListItemEditingHandler`/`listItemClickHandler`, mutually
exclusive with `isReassigningCategory` (opening one closes the other, same as
today's pattern for switching sub-forms).

Target list list: `Object.entries(lists).filter(([id]) => id !== list.id)`,
mapped to `{ id, listName, ownerId }`. Owner nicknames for any target not
owned by the acting user are fetched with a second `useUserNicknames(...)`
call (the page already has one for the current list's own owner tag), so
shared-list targets can show `(nickname)` the same way the header does.

## UI

**`ListEditorForm.jsx`**: new optional prop `onOpenMoveToList`, rendered next
to `onOpenMoveCategory` in `LeadingButtonGroup` as another `IconButton`
(new `MoveToListIcon` — two overlapping rounded rectangles, distinct from the
folder-shaped `MoveToCategoryIcon`). Passed from `ListDetailsPage` only when
`isUpdating`, same gating as the category button.

**New `src/components/modals/MoveOrCopyItemToListForm.jsx`** (structurally a
sibling of `MoveItemCategoryForm.jsx`, rendered inline inside the same edit
`Modal`, not its own modal):

Props: `itemText`, `lists` (`{ id, listName, ownerId }[]`), `currentUserId`,
`ownerNicknames` (map), `onCopy(targetListId)`, `onMove(targetListId)`
(both async, throw on failure), `onCancel()` (closes just this sub-form),
`onDone()` (closes the whole edit modal, called after the user dismisses a
success state).

Behavior:
- `lists.length === 0`: prompt text `item.moveOrCopyNoOtherLists` + a single
  Cancel button.
- Otherwise: each list rendered as a full-width selectable row (button,
  toggle-style like `SuggestionChip` but block-level with a selected/pressed
  visual state) showing `listName`, plus `(ownerNicknames[ownerId])` when
  `ownerId !== currentUserId`. Selecting one enables the footer's Copy/Move
  buttons (both disabled until a selection exists).
- Clicking Copy or Move: disables the form, calls the matching handler; on
  success sets a local `result = { mode, listName }` and switches the form to
  a success view — `SuccessText` (`item.moveOrCopySuccessCopied` /
  `...Moved`, interpolating the target list's name) plus a single Close
  button wired to `onDone`. On failure, shows the thrown error's message
  inline (same `ErrorText` pattern as `MoveItemCategoryForm`) and leaves the
  picker interactive so the user can retry.

## Locale keys

New keys in both `sk.json`/`en.json` (parity enforced by `locales.test.js`):
- `item.moveOrCopyToList`: "Kopírovať alebo presunúť do iného zoznamu" /
  "Copy or move to another list" (the new button's `altName`)
- `item.moveOrCopyModalTitle`: "Kopírovať alebo presunúť do zoznamu" /
  "Copy or move to list"
- `item.moveOrCopyModalPrompt`: "Kopírovať alebo presunúť
  <1>{{itemText}}</1> do zoznamu:" / "Copy or move <1>{{itemText}}</1> to
  list:"
- `item.moveOrCopyNoOtherLists`: "Nemáte žiadny iný zoznam." / "You don't
  have any other list."
- `item.moveOrCopyCopyButton`: "Kopírovať" / "Copy"
- `item.moveOrCopyMoveButton`: "Presunúť" / "Move"
- `item.moveOrCopySuccessCopied`: "Položka bola skopírovaná do zoznamu
  {{list}}." / "Item copied to {{list}}."
- `item.moveOrCopySuccessMoved`: "Položka bola presunutá do zoznamu
  {{list}}." / "Item moved to {{list}}."

## Testing

- `ListsContext.test.jsx`: `copyItemToList` calls `serviceCreateItem` with
  the *target* list id (not `currentListId`), the acting user's uid, and the
  passed `categoryId`; `moveItemToList` calls copy then the existing
  `deleteItem` against `currentListId`.
- `MoveOrCopyItemToListForm.test.jsx`: renders one row per list with owner
  tags where applicable; Copy/Move disabled until a row is selected; selecting
  then clicking Copy/Move calls the right prop with the right target id;
  success state shows the right message and a Close button that calls
  `onDone`; empty-`lists` state renders the no-other-lists message; a
  rejected `onCopy`/`onMove` shows the error and keeps the form usable.
- `ListDetailsPage.test.jsx`: the new button only appears while editing an
  existing item; clicking it swaps in the picker (and closes the category
  form if open); `handleCopyItemToList`/`handleMoveItemToList` resolve
  `categoryId` via `resolveOwnCategoryId` when the item has one, and pass
  `undefined` when it doesn't or the name can't be found in `categories`.
- e2e (`e2e/*.spec.js`): alice has two lists; add an item to list A, move it
  to list B — it disappears from A and appears in B; copy the same way but
  assert it now exists in both.

## Rollout

Normal PR: lint + build on CI, no `firestore.rules` changes to deploy. Per
standing project practice, bump `package.json`'s version in this PR.
