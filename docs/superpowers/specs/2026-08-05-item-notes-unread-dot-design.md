# Item Notes: Unread Notification Dot (Issue #72, Slice 2)

## Context

GitHub issue [#72](https://github.com/miroberes/conakupitV2/issues/72) describes item discussion notes. Slice 1 (PR #118, merged) shipped core notes CRUD: any list member can add/view a note via a "discussion" icon on `ListRow` that opens `NotesModal`; a note can be deleted by its author or the list owner; item deletion cascades to notes.

That slice's spec explicitly deferred: an owner disable-toggle for notes, per-user unread "notification dot" tracking, and note editing. This spec covers **Slice 2 only**: the unread notification dot. The other two remain deferred.

Today, items live at `lists/{listId}/items/{itemId}` and are streamed to every list member via a single `onSnapshot` query in `subscribeToItems` (`src/services/lists.real.js`), consumed by `ListsContext`. Notes live in a `notes` subcollection under each item, with their own separate subscription that only activates for the currently-open item (`ListsContext.openNotes`/`closeNotes`). This slice must add "does this item have unread notes for me" without adding a per-item notes-subcollection listener for every item in a list — that would multiply Firestore listeners by item count.

## Scope

In scope:

- Any list member sees a small unread-dot badge on an item's discussion icon when that item has notes newer than the last time they personally viewed that item's discussion.
- Opening then closing an item's notes modal marks its notes as viewed for that user, clearing the dot.
- Adding a note marks it as already-viewed for its own author (an author never sees a dot appear for their own new note).
- A manual "mark as unread" action inside `NotesModal`, so a user can flag a discussion to revisit later even without a new note arriving.
- Fix: `NotesModal` currently stays open after a note is submitted, showing an empty textarea. It now closes automatically after a successful add (which, as a side effect, also stamps the item as viewed for the adder).

Out of scope (still deferred to further follow-ups):

- Owner disable-toggle for notes (whole list / individual item).
- Editing an existing note's text.
- Any list-level (list-of-lists screen) aggregate "this list has unread notes somewhere" indicator — the dot is scoped to item rows inside an opened list only.
- A visible note *count* — the dot is binary (has unread / doesn't), not a badge number.
- Firestore rules-unit-testing harness — tracked separately (issue referenced in Slice 1's spec).

## Design

### 1. Data model & security rules

Two new fields on `lists/{listId}/items/{itemId}` (the item document itself, not the `notes` subcollection):

```
lastNoteAt: Timestamp                    ← bumped every time a note is created on this item
notesViewedBy: { [uid]: Timestamp }      ← per-user "I looked at this item's notes at time T"
```

Both fields ride the existing `items` subscription that every list member already has open, so no new Firestore listeners are needed anywhere. The unread check is a pure client-side comparison:

```
hasUnreadNotes(item, uid) =
  item.lastNoteAt != null && toMillis(item.lastNoteAt) > toMillis(item.notesViewedBy?.[uid] ?? 0)
```

(`toMillis` handles both a Firestore `Timestamp`-like object with `.toMillis()` in production and a plain number in the mock/tests, matching the existing helper already used in `NotesModal` for note timestamps.)

`firestore.rules` gains one more clause in `items/{itemId}`'s `allow update`, alongside the existing append-only `doneBy`/`undoneBy` clause, so any member can update `lastNoteAt` and/or *only their own* key in `notesViewedBy` — never another member's key:

```
function isOwnNotesViewedByKeyOnly() {
  return request.resource.data.get('notesViewedBy', {})
    .diff(resource.data.get('notesViewedBy', {}))
    .affectedKeys().hasOnly([request.auth.uid]);
}
```

```
allow update: if request.auth != null && isMember()
  && (
    (existing clauses: append-only toggle, isListOwner(), isCreator())
    || (
      request.resource.data.diff(resource.data).affectedKeys().hasOnly(['lastNoteAt', 'notesViewedBy'])
      && isOwnNotesViewedByKeyOnly()
    )
  );
```

This single clause covers three distinct writes:
- Note creation: both `lastNoteAt` and the author's own `notesViewedBy` key change together.
- Viewing (closing the modal): only the viewer's own `notesViewedBy` key changes.
- Manual "mark as unread": only the user's own `notesViewedBy` key changes (removed/reset) — same shape as viewing, so no separate rule is needed.

### 2. Service layer (`lists.mock.js` / `lists.real.js`)

- `createNote(listId, itemId, noteText, uid, email)`: in `lists.real.js`, becomes a `writeBatch` that both adds the note document (as today) and updates the parent item with `{ lastNoteAt: serverTimestamp(), [\`notesViewedBy.${uid}\`]: serverTimestamp() }`. In `lists.mock.js`/`mockStore.js`, the equivalent plain-object update happens synchronously alongside note creation.
- New `markNotesViewed(listId, itemId, uid)`: updates just `notesViewedBy.<uid>` to "now."
- New `markNotesUnread(listId, itemId, uid)`: removes/clears `notesViewedBy.<uid>` (real: `deleteField()`; mock: delete the map key), which is sufficient to make `hasUnreadNotes` true again as long as `lastNoteAt` is set (which it will be, for any item that has ever had a note).

### 3. `ListsContext`

- `closeNotes()` is the **only** path that marks notes viewed: it now calls `markNotesViewed(currentListId, openNotesItemId, user.uid)` before clearing local state — but only if the item actually has any notes (skip the write for an item with zero notes, since there's nothing to mark viewed).
- New `markNotesUnreadAndClose()`: calls `markNotesUnread(currentListId, openNotesItemId, user.uid)`, then clears local state directly — it does **not** go through `closeNotes()`, so it does not also stamp "viewed" and cancel itself out.
- `addNote(text)` gets no signature change; the viewed-stamp for the author happens inside `createNote` at the service layer (item 2 above), not in the context.

### 4. UI

- `IconButton` (`src/components/ui/IconButton.jsx`) gains an optional `badge` boolean prop. When true, renders a small dot absolutely-positioned at the icon's top-right corner, using `theme.colors.ink` (existing token, no new token needed).
- `ListOfItems` computes `hasUnreadNotes` per item the same way it already computes `canEditOrDelete` per item (from `items`, `currentUserId`), and passes it to `ListRow` as a new `hasUnreadNotes` prop.
- `ListRow` passes `badge={hasUnreadNotes}` to the discussion `IconButton`.
- `NotesModal`:
  - `handleSubmit` now calls `onClose()` after a successful `onAddNote(text)`, instead of just clearing the textarea and staying open. (This also means the author's own viewed-stamp — already set at note-creation time in the service layer — isn't overwritten with a redundant `closeNotes()` viewed-stamp in a meaningfully different way; both end up "viewed now", which is correct.)
  - Gains a new "mark as unread" button next to the existing close button, calling a new `onMarkUnread` prop (wired to `ListsContext.markNotesUnreadAndClose` in `ListDetailsPage`). New i18n keys: `notes.markUnread` (sk: "označiť ako neprečítané", en: "mark as unread").

### 5. Testing

- `mockStore.test.js`: note creation bumps `lastNoteAt` and the author's `notesViewedBy` key; `markNotesViewed`/`markNotesUnread` mutate `notesViewedBy` correctly; an item's `hasUnreadNotes`-relevant fields survive a full add → view → new-note-from-another-user → still-unread-for-first-user cycle.
- `ListsContext.test.jsx`: `closeNotes` triggers a `markNotesViewed` call (and skips it when there were no notes); `markNotesUnreadAndClose` triggers `markNotesUnread` and does not also call `markNotesViewed`.
- `ListRow.test.jsx`: discussion icon shows/hides the badge based on a new `hasUnreadNotes` prop.
- `NotesModal.test.jsx`: submitting a note calls `onClose`; the mark-as-unread button calls `onMarkUnread`.
- `firestore.rules`: no automated rules test exists in this repo (per Slice 1's precedent) — covered indirectly via mock-store and e2e tests exercising the same permission logic (a member cannot write another member's `notesViewedBy` key — enforced client-side by construction, since the UI never offers that action for anyone but "yourself").
- New e2e case appended to `e2e/item-notes.spec.js`: Bob adds a note (dot doesn't appear for Bob); Alice sees the dot on that item, opens and closes the notes modal (dot clears for Alice); Bob adds another note (dot reappears for Alice); Alice opens the modal and clicks "mark as unread" then closes — dot is still present for Alice on reload.
