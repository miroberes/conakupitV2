# Item notes: owner disable-toggle (Issue #72, Slice 3)

Date: 2026-08-05

## Context

GitHub issue [#72](https://github.com/miroberes/conakupitV2/issues/72) describes item discussion notes. Slice 1 (PR #118, merged) shipped core notes CRUD: any list member can add/view a note via a "discussion" icon on `ListRow` that opens `NotesModal`; a note can be deleted by its author or the list owner; item deletion cascades to notes. Slice 2 (PR #121, merged) added a per-user unread "notification dot" on the discussion icon, backed by `lastNoteAt`/`notesViewedBy` fields on the item document, plus a manual "mark as unread" action.

Both prior specs deferred the same two remaining items: an owner disable-toggle for notes and note editing. This spec covers **Slice 3 only**: the owner disable-toggle, at both the whole-list and individual-item level. Note editing remains deferred.

Today, items live at `lists/{listId}/items/{itemId}`, notes live in a `notes` subcollection under each item, and `firestore.rules` already has `isMember()`/`isListOwner()` helpers defined inside `match /items/{itemId}` (re-fetching the parent list doc via `get()`). `ListsContext.jsx` exposes `updateList(listId, name, listSlug)` (list rename only — no existing list-level settings toggle) and a generic `updateItem(listId, itemId, fields)` passthrough. No modal in this codebase has a checkbox/toggle UI today; `ListModal.jsx` is a single text `Input` plus submit.

## Scope

In scope:

- A list owner can disable notes for the whole list via a checkbox in the existing rename/edit `ListModal`.
- A list owner can disable notes for an individual item via a checkbox inside that item's `NotesModal`.
- List-level disable **overrides** item-level: if the list has notes disabled, every item's discussion is disabled regardless of its own flag. If the list has notes enabled, each item's own flag governs it individually.
- When disabled (by either scope), the discussion icon stays visible and clickable, gains a muted color plus a diagonal strike-through visual, and its tooltip/aria-label says who disabled it and at what scope (e.g. "notes disabled by list owner" / "notes disabled for this item by list owner").
- Opening `NotesModal` on a disabled item/list still shows existing notes (viewable, and deletable by author-or-owner as today) and a banner explaining the disabled scope, but hides the add-note form.
- Existing notes are never deleted or hidden by disabling — disabling only blocks *new* note creation.

Out of scope (still deferred):

- Editing an existing note's text.
- Firestore rules-unit-testing harness — tracked separately (issue #114).
- Any list-level (list-of-lists screen) indicator that a list has notes disabled.
- Disabling notes retroactively removing/hiding already-created notes.

## Design

### 1. Data model & security rules

Two new optional boolean fields, both absent-means-enabled (no backfill/migration needed):

```
lists/{listId}.notesEnabled: boolean            ← list-wide toggle; owner-only write
lists/{listId}/items/{itemId}.notesEnabled: boolean   ← per-item toggle; owner-only write (UI-restricted)
```

Effective enabled state for an item is computed client-side (and mirrored server-side in the note-create rule):

```
effectiveNotesEnabled(list, item) =
  list.notesEnabled !== false && item.notesEnabled !== false
```

**List rule** (`match /lists/{listId}`): extend the existing owner-gated field set. Today:

```
allow update: if request.auth != null && request.auth.uid in resource.data.members
              && (
                !request.resource.data.diff(resource.data).affectedKeys().hasAny(['sharedWith', 'members'])
                || resource.data.ownerId == request.auth.uid
              );
```

Add `'notesEnabled'` to the `hasAny([...])` array so only the owner can flip it, same mechanism already used for `sharedWith`/`members`.

**Item rule**: no change needed. The existing `allow update` already grants `isListOwner()` (and `isCreator()`) unrestricted field writes, which covers writing `notesEnabled` on an item. The UI restricts the toggle's visibility to the list owner only (see below) — item creators technically retain the same write access they already have to every other item field, consistent with current behavior, so this isn't a new capability being introduced.

**Notes create rule**: add a helper and require it:

```
function notesEnabled() {
  let list = get(/databases/$(database)/documents/lists/$(listId)).data;
  let item = get(/databases/$(database)/documents/lists/$(listId)/items/$(itemId)).data;
  return list.get('notesEnabled', true) != false && item.get('notesEnabled', true) != false;
}
```

```
match /notes/{noteId} {
  ...
  allow create: if request.auth != null && isMember()
                && request.resource.data.createdBy == request.auth.uid
                && notesEnabled();
  allow delete: if request.auth != null && isMember()
                && (isListOwner() || isNoteCreator());
}
```

Read and delete rules for notes are unchanged — existing notes stay reachable and deletable (by author or owner) regardless of the disabled state, matching the "icon stays, read-only" UX decision.

### 2. Service layer & context API

`lists.real.js` / `lists.mock.js` (mirrored in `mockStore.js`):

- `updateList(listId, name, listSlug, notesEnabled)` — gains a fourth param, written alongside `listName`/`listSlug` in the same `updateDoc`/mock update. Existing callers that don't care about this field pass the list's current value through (see `ListModal` wiring below — it always round-trips the current value).
- `updateItem(listId, itemId, fields)` is already generic; no new service function needed to write `{ notesEnabled }` on an item.

`ListsContext.jsx`:

- `updateList` signature grows to match the service layer; existing internal call sites pass through the current list's `notesEnabled`.
- New `setItemNotesEnabled(itemId, enabled)` — thin wrapper: `updateItem(currentListId, itemId, { notesEnabled: enabled })`. Consumed by `NotesModal`'s owner-only per-item checkbox.

### 3. UI components

- **`ListModal.jsx`**: when `listModalAction === "updateList"` (rename/edit mode only — a brand-new list has nothing to toggle yet), render a checkbox labeled with the list-wide notes-enabled state, defaulting to the current list's `notesEnabled !== false`. Its value is held in the same local form state as the name field and submitted together via the existing single submit button — no new submit action.
- **`NotesModal.jsx`**: receives `listNotesEnabled` and `itemNotesEnabled` props (raw flags, not pre-combined, since the banner text needs to distinguish which scope is responsible) plus `isListOwner` (existing prop) and `onSetItemNotesEnabled` (wired to `setItemNotesEnabled`).
  - Effective-disabled = `listNotesEnabled === false || itemNotesEnabled === false`.
  - When effective-disabled: the add-note textarea/submit button are replaced with a banner. If `listNotesEnabled === false`, banner text says notes are off for the whole list (owner-only fixable from `ListModal`, no item-level control shown — it would be moot). Otherwise (only the item is off), banner says notes are off for this item.
  - Existing notes list and per-note delete buttons render exactly as today, unaffected by the disabled state.
  - Owner-only checkbox "disable notes for this item," shown whenever `listNotesEnabled !== false` (hidden when the list itself is disabled, since it would be moot), reflecting `itemNotesEnabled !== false`, calling `onSetItemNotesEnabled`.
- **`IconButton.jsx`**: new optional `notesDisabled` boolean prop (parallel to the existing `badge` prop). When true, renders a muted icon color and a diagonal strike-through line via a new absolutely-positioned pseudo-element/styled span, using existing `theme` tokens (e.g. `theme.colors.textMuted` for the line). The button remains a normal, clickable button — this is a visual-only state, not an HTML `disabled` attribute, per the "icon stays clickable" decision.
- **`ListRow.jsx`**: discussion `IconButton` gains `notesDisabled={notesDisabled}` and an `altName`/tooltip that varies by why it's disabled (list-wide vs. item-level), passed down as a prop from `ListOfItems` rather than computed inline, so the exact "disabled by list owner" / "disabled for this item by list owner" copy lives in one place.
- **`ListOfItems.jsx`**: already computes `isListOwner`/`canEditOrDelete`/`itemHasUnreadNotes` per item; add the same per-item computation for `notesDisabled` (and which scope caused it) from the list's `notesEnabled` (passed down as a new prop from `ListDetailsPage`) and the item's own `notesEnabled`, passed to `ListRow`.
- **`ListDetailsPage.jsx`**: passes the current list's `notesEnabled` down to `ListOfItems`, and `listNotesEnabled`/`itemNotesEnabled`/`onSetItemNotesEnabled` into `NotesModal`. Its `ListModal` submit handler passes the list's `notesEnabled` (from local edit-form state) through to `updateList`.
- New Slovak (and English) i18n strings: `ListModal` checkbox label, `NotesModal` list-disabled banner, `NotesModal` item-disabled banner, `NotesModal` per-item toggle checkbox label, discussion icon tooltip variants (list-wide vs. item-level disabled).

### 4. Testing

Unit/component (Vitest), following the existing per-slice pattern:

- `mockStore.test.js`: `notesEnabled` defaults to enabled when absent on both list and item; `createNote` throws/rejects (mirroring how the mock enforces other rule-equivalents) when either the list or the item has `notesEnabled: false`; toggling either flag back to `true`/absent restores note creation.
- `ListsContext.test.jsx`: `updateList` forwards `notesEnabled`; `setItemNotesEnabled` calls `updateItem` with the right ids/fields.
- `ListModal.test.jsx`: checkbox renders only in rename/edit mode, reflects the current list's state, and its value is included in the submitted payload.
- `NotesModal.test.jsx`: add-note form hidden and correct banner shown for list-disabled vs. item-disabled vs. enabled; owner-only per-item checkbox visibility and wiring to `onSetItemNotesEnabled`; existing notes/delete buttons still render when disabled.
- `IconButton.test.jsx`: strike-through visual renders only when `notesDisabled` is true; button remains clickable.
- `ListRow.test.jsx` / `ListOfItems.test.jsx`: `notesDisabled` prop computation and forwarding, including the list-overrides-item precedence case.

E2E (Playwright, `dev:mock`):

- Owner disables notes for the whole list: discussion icon shows the disabled visual for every member, `NotesModal` shows the list-disabled banner and no add form, existing notes remain visible; owner re-enables and the add form returns.
- Owner disables notes for one item only: that item's icon/modal show disabled, other items in the same list are unaffected; owner re-enables and it recovers.
- List-level disable overrides an item whose own flag is still enabled (or unset): with the list disabled, that item's discussion is disabled too, even though its individual flag was never turned off.

## Follow-ups (not this slice)

- Editing an existing note's text.
- Firestore rules-unit-testing harness (`@firebase/rules-unit-testing`) — tracked as issue #114.
