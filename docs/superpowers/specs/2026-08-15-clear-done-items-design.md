# Clear done items

Date: 2026-08-15

## Context

Marking items done accumulates them in the "Hotové (n)" section (`ListOfItems.jsx`) with no way to remove them in bulk — the only path is tapping each item's own delete icon (`ListRow.jsx`) one at a time. This is one of five "lower-hanging-fruit" features proposed across two earlier sessions (Aug 13 and today); this spec covers just this one. The other four (item-count badge, multi-item add, undo toast, search/filter) and the five higher-effort features (quantity/unit, drag-reorder, push notifications, smart suggestions, barcode scan) are tracked as backlog issues #192 and #191 respectively, not in scope here.

An earlier draft of this design (Aug 13 session) proposed a new `SaveDeletedItemsToCatalogModal` to prompt catalog-saving uncatalogued items after a bulk delete. Rejected in this revision: bulk clearing is a housekeeping action, not a curation moment, and a multi-row catalog modal adds a new component plus partial-save edge cases for a feature meant to be small. Uncatalogued items are deleted silently; the confirm dialog warns about this so a user who cares can back out and delete those items individually instead (which already prompts, unchanged).

## Scope

In scope:
- A new icon button in the "Hotové (n)" section banner (`ListOfItems.jsx`) that bulk-deletes every done item the current user is allowed to delete.
- A confirm step (reusing `DeleteModal`) whose message warns that uncatalogued items among them won't get the usual catalog-save prompt.
- Partial-failure handling: failed deletes stay in the list, an error banner reports the count.

Out of scope:
- Undo / soft-delete / trash.
- Any catalog-save prompt on this path (explicitly bypassed — see Context).
- Firestore rules changes (this is a client-side loop over the existing per-item delete, which is already permission-gated server-side).
- The other four items in issue #192.

## Design

**Permission & visibility.** `ListOfItems.jsx` already computes `canEditOrDelete = isListOwner || item.createdBy === currentUserId` per row when rendering `ListRow`s. The done-section banner render (`renderSectionBanner`, called for `sectionKey === "done"`) gains the same filter over `doneItems` to get the deletable subset; the new button only renders when that subset is non-empty, so it's never a dead button on a list where you can't delete any of the done items (e.g. a non-owner member whose done items were all created by others).

**Entry point.** `renderSectionBanner` in `ListOfItems.jsx` is shared by both the "active" and "done" sections. It gains one new parameter, `deletableIds` (passed as `[]` from the "active" call site, and the computed deletable-done-ids array from the "done" call site), and renders the new button only when `sectionKey === "done" && deletableIds.length > 0`, next to the existing collapse-all `IconButton`:

```jsx
{sectionKey === "done" && deletableIds.length > 0 && (
  <IconButton
    icon={DeleteIcon}
    accent={accent}
    altName={t("item.clearDone")}
    clicked={() => onClearDone(deletableIds)}
  />
)}
```

`deletableIds` for the "done" call site is computed once in `getContentComponents` (which already has `doneItems`, `isListOwner`, `currentUserId` in scope) as `Object.entries(doneItems).filter(([, item]) => isListOwner || item.createdBy === currentUserId).map(([id]) => id)`.

`DeleteIcon` is already imported elsewhere in this codebase from `../ui/icons` (used in `ListRow.jsx`) — added to `ListOfItems.jsx`'s existing icon import.

**State ownership**, mirroring the existing single-item delete pattern exactly (state in `ListDetailsPage.jsx`, rendering in `ListOfItems.jsx`):
- `ListDetailsPage.jsx` adds `const [clearingDoneIds, setClearingDoneIds] = useState(null);` (an array of item ids when the confirm modal is open, `null` when closed).
- `onClearDone(ids)` → `setClearingDoneIds(ids)`.
- `ListOfItems` receives new props `isClearDoneModalVisible={!!clearingDoneIds}`, `clearDoneCount={clearingDoneIds?.length}`, `confirmClearDone`, `cancelClearDone`, `onClearDone`, and renders a second `DeleteModal` instance (the existing one stays dedicated to single-item delete) with `caption={t("item.clearDoneCaption", { count: clearDoneCount })}`.

**Confirm message.** New `deleteModal`-style keys (not reusing the generic `deleteModal.confirm` `Trans`, since this needs an extra sentence):
- `item.clearDoneCaption`: `"{{count}} dokončených položiek"` (sk) / `"{{count}} done items"` (en) — passed as `caption` to the existing `DeleteModal`, same as any other caption.
- `item.clearDoneWarning`: `"Nekatalogizované položky budú vymazané bez ponuky na uloženie do katalógu. Ak na tom záleží, zmažte ich jednotlivo."` (sk) / `"Uncatalogued items will be deleted without the usual catalog-save prompt. If that matters, delete them individually instead."` (en).

`DeleteModal` needs one small extension to render an optional second line: a new `warning` prop, rendered as a second `<Message>` block below the existing confirm text when present. Single-item delete doesn't pass it, so its behavior is unchanged.

**Deletion flow.** `ListDetailsPage.jsx`'s `confirmClearDone`:

```js
const confirmClearDoneHandler = async () => {
  const ids = clearingDoneIds;
  const results = await Promise.allSettled(ids.map((id) => deleteItem(id)));
  const failedCount = results.filter((r) => r.status === "rejected").length;
  if (failedCount > 0) {
    setLocalError(
      t("item.clearDonePartialFailure", {
        succeeded: ids.length - failedCount,
        total: ids.length,
      }),
    );
  }
  setClearingDoneIds(null);
};
```

No `pendingCatalogSave` call on this path — that's the whole point of the warning. Items disappear reactively through the existing `items` subscription; no manual state sync needed, same as every other delete in this app.

**Error handling.** New key `item.clearDonePartialFailure`: `"{{succeeded}} z {{total}} položiek vymazaných, zvyšné zlyhali."` (sk) / `"{{succeeded}} of {{total}} items deleted, the rest failed."` (en) — rendered through the existing `error` banner (`listsError || localError`) already used for the single-item delete failure path, no new UI.

## Testing

- `ListOfItems.test.jsx`: the clear-done button renders only when at least one done item is deletable by the current user, is absent when the done section is collapsed or empty, and `onClearDone` is called with exactly the deletable subset (not the full done set) when a non-owner has done items created by others.
- `ListDetailsPage.test.jsx`: `confirmClearDoneHandler` calls `deleteItem` once per id via `Promise.allSettled`, sets the partial-failure error with the right counts when some fail, and does **not** open `pendingCatalogSave` for any deleted item regardless of catalog status.
- `DeleteModal.test.jsx`: a new test asserting the optional `warning` prop renders a second message line, and that omitting it (the existing single-item-delete usage) renders unchanged.
- `locales.test.js` (existing, unmodified) enforces `sk.json`/`en.json` key parity for the four new keys.
- e2e: a scenario in `e2e/*.spec.js` marking two items done, clearing done items, confirming both disappear and no catalog-save prompt appears — matching the coverage level of prior small features here (e.g. share-list self-invite guard).

## Rollout

Normal PR: lint + build on CI, no rules change, no deploy-order concerns. Per standing project practice, bump `package.json`'s version in this PR.
