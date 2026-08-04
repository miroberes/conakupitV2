# Item notes (discussion) — Slice 1: core notes

Date: 2026-08-04

## Context

GitHub issue [#72](https://github.com/miroberes/conakupitV2/issues/72): "add possibility to discuss list items." The full issue describes notes CRUD, per-list/per-item owner toggles to disable notes, and per-user unread "notification dot" tracking. This spec covers **Slice 1 only**: the core ability to add, view, and delete notes on an item via a modal opened from a "discussion" icon. The owner disable-toggle and unread-dot notification are deferred to a follow-up issue/spec.

Today, items live at `lists/{listId}/items/{itemId}` (see `src/services/lists.real.js`, `firestore.rules`). Item rows (`ListRow.jsx`) already show per-item icons for move-to-category, done/undone history, and delete, gated by membership/ownership/authorship checks computed in `ListOfItems.jsx`. Notes follow the same authorship pattern already used for items (`createdBy`) and done/undone history (`{uid, email, at}` entries).

## Scope

In scope:

- Any list member can add a note (free text) to an item.
- A "discussion" icon on each item row opens a modal listing that item's notes (author email, relative timestamp, text) and a form to add a new note.
- A note can be deleted by its author or by the list owner. No editing.
- Deleting an item cascades to deleting all of its notes, atomically.

Out of scope (deferred to a follow-up issue):

- List owner disabling notes for a whole list or for individual items.
- Per-user unread "notification dot" tracking on items with new notes.
- Editing an existing note's text.
- A note-count badge on the discussion icon (would require reading each item's notes subcollection up front, which this slice doesn't subscribe to).
- A Firestore rules-unit-testing harness (`@firebase/rules-unit-testing`) — the repo has none today; rule correctness for this feature is covered indirectly via mock-store and e2e tests exercising the same permission logic. Tracked as a separate follow-up issue.

## Design

### 1. Data model & security rules

New subcollection `lists/{listId}/items/{itemId}/notes/{noteId}`:

```
noteText: string
createdBy: string (uid)        ← authoritative identifier for permission checks
createdByEmail: string          ← denormalized, display-only
createdAt: Timestamp
```

`createdBy` is what rules and UI compare against `request.auth.uid` / `currentUserId`; `createdByEmail` exists purely so the modal can render "alice@example.com" without an extra user lookup — same division of labor as the existing `doneBy`/`undoneBy` entries (`{uid, email, at}`).

`firestore.rules` gets a `match /notes/{noteId}` block nested inside the existing `match /items/{itemId}`, mirroring its `isMember()`/`isListOwner()` helpers:

```
match /notes/{noteId} {
  function isNoteCreator() {
    return resource.data.get('createdBy', null) == request.auth.uid;
  }

  allow read: if request.auth != null && isMember();
  allow create: if request.auth != null && isMember()
                && request.resource.data.createdBy == request.auth.uid;
  allow delete: if request.auth != null && isMember()
                && (isListOwner() || isNoteCreator());
}
```

No `update` rule — notes are immutable once created in this slice.

### 2. Cascade delete (atomic)

A plain sequential loop of `deleteDoc` calls is not atomic — a dropped connection mid-loop could leave notes orphaned or the item deleted with notes remaining. `deleteItem` in `lists.real.js` instead uses a `writeBatch`:

```js
export async function deleteItem(listId, itemId) {
  const db = getFirebaseDb();
  const notesSnap = await getDocs(
    collection(db, "lists", listId, "items", itemId, "notes"),
  );
  const batch = writeBatch(db);
  notesSnap.forEach((noteDoc) => batch.delete(noteDoc.ref));
  batch.delete(doc(db, "lists", listId, "items", itemId));
  await batch.commit();
}
```

All deletes succeed or none do. A single item's note count will never approach the 500-operation batch limit.

`lists.mock.js` / `mockStore.js` get the equivalent: delete the item's notes array/entries and the item itself in one synchronous operation (no partial-failure concern in the in-memory mock).

### 3. Service layer & context API

`lists.real.js` (mirrored in `lists.mock.js`/`mockStore.js`):

- `subscribeToNotes(listId, itemId, onNext, onError)` — `onSnapshot` on the notes subcollection ordered by `createdAt`, same shape as `subscribeToItems`.
- `createNote(listId, itemId, noteText, uid, email)` — `addDoc` with `{noteText, createdBy: uid, createdByEmail: email, createdAt: serverTimestamp()}`.
- `deleteNote(listId, itemId, noteId)` — `deleteDoc`.

`ListsContext.jsx` gets state for the *currently open* notes modal only — not a subscription per item, which would be wasteful:

- `openNotesItemId`, `notes`, `loadingNotes`.
- `openNotes(itemId)` — sets `openNotesItemId`, subscribes via `subscribeToNotes`, same lifecycle pattern as the existing `currentListId` → `items` effect (unsub on change/unmount via a ref).
- `closeNotes()` — unsubscribes, clears `openNotesItemId`/`notes`.
- `addNote(text)` — calls `createNote` with `currentListId`, `openNotesItemId`, `user.uid`, `user.email`.
- `removeNote(noteId)` — calls `deleteNote` with `currentListId`, `openNotesItemId`, `noteId`.

### 4. UI components

- **`ListRow.jsx`**: new `DiscussionIcon` `IconButton` in `.row-actions`, visible to all members (not gated by `canEditOrDelete` — any member can discuss an item, only editing/deleting the item itself is restricted). `clicked={() => openNotes(itemKey)}`.
- **New `src/components/modals/NotesModal.jsx`**, following the existing `ShareListModal.jsx` pattern (list + form in one modal): renders each note (`createdByEmail`, relative time via the existing `formatRelativeTime` util, `noteText`), a delete `IconButton` per note shown only when `note.createdBy === currentUserId || isListOwner`, and a textarea + submit button wired to `addNote`. Mounted once in `ListEditorPage` alongside the other modals, visibility driven by `openNotesItemId` from context.
- New Slovak (and English) i18n strings: discussion icon `altName`, modal title, empty state, textarea placeholder, delete-note confirm text, submit button label.

### 5. Testing

Unit/component (Vitest):

- `lists.mock.js`/`mockStore.js`: create/list/delete notes; cascade delete removes an item's notes along with the item.
- `ListsContext`: `openNotes`/`closeNotes` subscribe/unsubscribe lifecycle; `addNote`/`removeNote` call through with the right ids.
- `NotesModal.test.jsx`: renders notes list; add-note form calls `addNote`; delete icon shown/hidden correctly for author vs. non-author vs. list owner; delete calls `removeNote`.
- `ListRow.test.jsx`: discussion icon renders and calls the click handler with the item key.

E2E (Playwright, `dev:mock`):

- Two shared users: user A adds a note, user B (shared member) sees it in the modal and adds their own reply; user A deletes their own note and it disappears for both.
- A non-owner, non-author member cannot delete another member's note (no delete icon shown).

## Follow-ups (not this slice)

- Owner disable-toggle for notes (whole list / individual item).
- Per-user unread "notification dot" on items with new notes.
- Firestore rules-unit-testing harness (`@firebase/rules-unit-testing`) — file as a separate GitHub issue.
