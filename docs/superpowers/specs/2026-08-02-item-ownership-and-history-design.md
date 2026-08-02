# Item Ownership, Edit/Delete Permissions & Done History — Design Spec

**Issue:** #71 — Items in a shared list can be deleted only by the owner of the list
**Date:** 2026-08-02
**Status:** Approved for implementation

---

## Overview

Today, any member of a shared list can freely add, edit, mark-done, and delete any item — the only ownership gate in the whole list/item model is "only the list owner can delete the list itself." Issue #71 asks for tighter control: a shared member should be able to contribute items and check things off, but not rewrite or remove content someone else put there.

This design:
1. Adds per-item authorship (`createdBy`) so edit/delete can be scoped to "you added it, or you own the list."
2. Adds a done/undone audit trail (`doneBy` / `undoneBy`) so it's visible who checked an item off or un-checked it, for shared lists only.
3. Surfaces the list owner's identity on the detail page for non-owners (parity with the existing tag on the list overview page).

---

## Data Model Changes

### Item Document — add three fields

```
lists/{listId}/items/{itemId}
  listItemText: string
  listItemDone: boolean
  createdAt: Timestamp
  createdBy: string (uid)             ← NEW: who added this item
  doneBy: { uid, email, at }[]        ← NEW: appended each time marked done
  undoneBy: { uid, email, at }[]      ← NEW: appended each time marked undone
```

- `createdBy` is set once, at creation, to the acting user's uid.
- `doneBy`/`undoneBy` entries: `{ uid: string, email: string, at: Timestamp }`. `email` is denormalized at write time (same pattern as `ownerEmail`/`sharedWith` on the list document), so history renders correctly even if list membership later changes.
- `at` is a client-generated `Timestamp` (e.g. `Timestamp.fromDate(new Date())`), not `serverTimestamp()` — Firestore's server-timestamp sentinel isn't supported inside array elements written via `arrayUnion`. This mirrors the trust level already given to client-supplied data elsewhere in this app (e.g. `ownerEmail`).
- **No backfill migration.** Existing items simply lack these fields:
  - Missing `createdBy` → treated as owner-created only (i.e. only the owner can edit/delete it; no member can claim authorship after the fact).
  - Missing `doneBy`/`undoneBy` → treated as empty history (nothing to show).

---

## Permission Model

| Action | Who can do it |
|---|---|
| Read items | Any list member (unchanged) |
| Create item (fresh or from catalog) | Any list member |
| Mark item done / undone | Any list member |
| Edit item text | List owner, or the item's `createdBy` |
| Delete item | List owner, or the item's `createdBy` |
| Delete the list | List owner only (unchanged) |

Category reassignment stays gated to the existing `isListOwner` + `canManageCatalogItem` check — unrelated to this issue, not changed.

---

## Firestore Rules Changes

```
match /items/{itemId} {
  function isMember() {
    return request.auth.uid in
      get(/databases/$(database)/documents/lists/$(listId)).data.members;
  }
  function isListOwner() {
    return get(/databases/$(database)/documents/lists/$(listId)).data.ownerId
      == request.auth.uid;
  }
  function isCreator() {
    return resource.data.get('createdBy', null) == request.auth.uid;
  }

  allow read: if request.auth != null && isMember();

  allow create: if request.auth != null && isMember()
                && request.resource.data.createdBy == request.auth.uid;

  allow update: if request.auth != null && isMember()
                && (
                  request.resource.data.diff(resource.data)
                    .affectedKeys().hasOnly(['listItemDone', 'doneBy', 'undoneBy'])
                  || isListOwner()
                  || isCreator()
                );

  allow delete: if request.auth != null && isMember()
                && (isListOwner() || isCreator());
}
```

Notes:
- The `update` rule's first branch lets **any** member toggle done/undone (which also appends to `doneBy`/`undoneBy`) without needing to be the owner or creator. It does not validate the *contents* of the appended history entry (e.g. that `uid` in the new entry matches `request.auth.uid`) — consistent with this app's existing trust level for member-supplied data. A malicious member could in principle write a fake entry, but that's already true of e.g. `sharedWith` email spoofing at the app layer; not a new class of risk this feature introduces.
- The second/third branches (`isListOwner() || isCreator()`) allow the owner or creator to change anything, including `listItemText`.

---

## UI Changes

### `ListsContext` / services (`createItem`)
- `createItem(text)` → `createItem(text, uid)`, threading the current user's uid down to `serviceCreateItem`, which writes `createdBy: uid` (real, mock, and mockStore implementations).

### `listItemMarkDoneClickHandler` (ListDetailsPage)
- On toggling done: `updateItem(id, { listItemDone: true, doneBy: arrayUnion({ uid, email, at }) })`.
- On toggling undone: `updateItem(id, { listItemDone: false, undoneBy: arrayUnion({ uid, email, at }) })`.
- `updateItem` in the mock store appends to the corresponding in-memory array to match.

### `ListRow`
- New prop `canEditOrDelete` (boolean), computed in `ListOfItems`/`ListDetailsPage` per item as `isListOwner || item.createdBy === currentUserId`.
- Delete button and click-to-edit (the `ListItem`'s `onClick`) only render/fire when `canEditOrDelete` is true. When false, the item text renders as plain (non-clickable) text.
- Mark-done checkbox always renders regardless of `canEditOrDelete`.
- New optional history affordance: **only rendered when the list is shared** (`list.members.length > 1`, passed down as `isSharedList`). Small expandable/tooltip control on the row (e.g. an info icon in `.row-actions`) that lists `doneBy`/`undoneBy` entries newest-first, formatted as "{email prefix} · done/undone · {relative time}".

### `ListDetailsPage` header
- Add an `OwnerTag` next to `ListNameHeading` for non-owners, showing `list.ownerEmail.split("@")[0]` in parens — same component/style as `ListOfLists`' existing owner tag (consider extracting a shared `OwnerTag` styled-component if trivial; otherwise duplicate the small styled-component, following existing repo tolerance for small duplication over premature abstraction).

---

## Testing

### Unit/Component
- `ListRow`: delete/edit controls render only when `canEditOrDelete` is true; mark-done always renders; history control only renders when `isSharedList` is true.
- History rendering: given a `doneBy`/`undoneBy` array, renders entries in the right order with email + relative time.
- `ListDetailsPage`: owner tag renders for non-owners only, matching `ListOfLists`' behavior.
- `createItem`/`updateItem` service layer (mock): verify `createdBy` is stamped on create, and `doneBy`/`undoneBy` arrays accumulate entries on repeated toggles.

### E2E
- Bob (non-owner member of Alice's shared list) can add a fresh item and an item from the catalog.
- Bob can mark any item (his own or Alice's) done and undone.
- Bob has no delete button and can't click-to-edit on an item Alice created; Bob does have both controls on an item he created himself.
- Alice (owner) retains delete/edit on every item in her list, including ones Bob added.
- Toggling done as Bob, then checking the history affordance (as Alice or Bob) shows Bob's email in the log.
- A solo (non-shared) list never shows the history affordance, even after toggling items done/undone.

---

## Edge Cases & Decisions

**1. Legacy items with no `createdBy`.** Only the owner can edit/delete them — members can never "claim" an older item. Matches "treat missing as owner."

**2. Owner override.** The list owner can always edit/delete any item, regardless of who created it — matches the issue's framing that item control ultimately belongs to the list owner, layered with per-member authorship for members' own additions.

**3. History shown only for shared lists.** A list with a single member (just the owner, never shared) never shows the doneBy/undoneBy affordance — nothing useful to show, avoids UI clutter for the common solo-list case.

**4. No migration script.** Unlike the `listSlug` backfill, this feature needs no one-time backfill: absent fields degrade gracefully (empty history, owner-only edit rights) rather than needing to be filled in.

**5. Client-side timestamps for history entries.** Acceptable given these are informational/audit-flavored (not used for access control), and Firestore's `arrayUnion` doesn't support the `serverTimestamp()` sentinel inside array elements.

---

## Success Criteria

- ✓ Shared (non-owner) members can add items (fresh + from catalog) and toggle done/undone on any item.
- ✓ Shared (non-owner) members cannot edit text or delete items they didn't create.
- ✓ The list owner can edit/delete any item in their list.
- ✓ Only the list owner can delete the list (unchanged).
- ✓ Firestore rules enforce the above server-side, not just in the UI.
- ✓ Done/undone history accumulates per item and is visible (shared lists only) as who + when.
- ✓ Non-owners see the list owner's identity on the list detail page.
