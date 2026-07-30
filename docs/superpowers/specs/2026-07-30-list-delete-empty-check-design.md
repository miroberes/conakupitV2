# List deletion: show "not empty" error immediately (issue #46)

## Context

[github.com/miroberes/conakupitV2/issues/46](https://github.com/miroberes/conakupitV2/issues/46): deleting a non-empty list currently opens the delete-confirmation modal first, and only after the user confirms does the "list is not empty" error appear (the modal closes, and the error renders at the top of the page). The error should instead appear immediately when the user clicks the delete icon, without ever opening the confirmation modal, when the list has items.

## Current behavior

- `ListOfLists.jsx` only renders the delete icon (and the other row actions — rename, share) for the *currently selected* list (`isCurrentList`). A list's delete action is never available unless that list is already open/selected.
- Clicking delete (`ListEditorPage.listDeleteClickHandler`) sets `deletingListId`, which opens the confirm modal (`DeleteModal` via `isDeleteListModalVisible={!!deletingListId}`).
- On confirm (`listDeleteConfirmedHandler`), `ListsContext.deleteList(listId)` runs. It calls the async `hasItems(listId)` service function (a Firestore `getDocs` query in the real backend); if the list has items, it sets `listsError` (the translated `list.notEmpty` message) and returns without deleting. The modal has already closed by this point (`setDeletingListId(null)` runs unconditionally after the `deleteList` call), so the error appears alone, after the fact.

## Scope

Only the non-empty case changes: the error must show immediately on click, with no confirm modal ever appearing. The empty-list flow (confirm modal appears, user confirms, list is deleted) is unchanged.

## Design

### `ListsContext`: new `canDeleteList(listId)`

A synchronous check — no Firestore call — since the list being deleted is always the currently-selected one, and its items are already loaded client-side via the existing `subscribeToItems` subscription (`items` state, already part of the context).

```js
const canDeleteList = (listId) => {
  const listHasItems = !!items && Object.keys(items).length > 0;
  if (listHasItems) {
    const listName = lists?.[listId]?.listName || listId;
    setListsError(t("list.notEmpty", { name: listName }));
    return false;
  }
  return true;
};
```

This relies on the invariant enforced by `ListOfLists.jsx` (delete only ever available for `isCurrentList`) that `items` corresponds to the list being deleted. `canDeleteList` is exposed on the context's `value` alongside the existing `deleteList`.

`deleteList` itself is **unchanged** — it keeps its own `hasItems()` Firestore re-check as a defense-in-depth safety net for the rare race where a collaborator on a shared list adds an item in the moment between this user's click and their confirmation.

### `ListEditorPage`: gate modal opening on the check

`listDeleteClickHandler` calls `canDeleteList(listId)` before setting `deletingListId`:

```js
const listDeleteClickHandler = (list) => {
  setNewListName("");
  setLocalError(null);
  setIsCreatingListItem(false);
  setEditingItem(null);
  setListModalMode(null);
  setDeletingItemId(null);
  clearListsError();
  if (canDeleteList(list[0])) {
    setDeletingListId(list[0]);
  }
};
```

If `canDeleteList` returns `false`, the handler stops there — no modal state is touched, and the error (already set by `canDeleteList`) renders via the existing top-of-page `<ErrorText>`, the same rendering path used today.

## Data flow

Click delete → `canDeleteList` reads `items`/`lists` synchronously → **non-empty:** `listsError` set, modal never opens, error renders immediately → **empty:** confirm modal opens as before → confirm → `deleteList` re-verifies via Firestore → deletes, or (rare race) surfaces the same error at that point instead, exactly as it does today.

## Error handling

No new error paths. Reuses the existing `listsError` state, the existing `list.notEmpty` translation key (both `sk.json` and `en.json`, already present), and the existing error display. The only behavioral change is *when* the error is set — on click instead of on confirm, for the common case.

## Testing

- `ListsContext.test.jsx`: new test(s) for `canDeleteList` — returns `false` and sets the translated not-empty error for a list with items; returns `true` for an empty list, with no error set. The existing `deleteList` not-empty test (`"surfaces the translated not-empty error with the interpolated list name"`) is unchanged — it still covers the confirm-time defense-in-depth path.
- `ListEditorPage.test.jsx`: new test asserting that clicking delete on a non-empty (current) list shows the error and the confirm modal never appears (its confirm button/heading stays absent from the DOM).

## Out of scope

- No change to the empty-list confirm flow.
- No change to `deleteList`'s own Firestore-backed re-check.
- No proactive UI change (e.g. disabling the delete icon for non-empty lists) — confirmed out of scope during brainstorming; the fix is reactive (checked on click), matching the issue's literal request.
