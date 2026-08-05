# Item Notes: Cross-List Unread Notifications (Issue #72, Slice 3)

## Context

GitHub issue [#72](https://github.com/miroberes/conakupitV2/issues/72) describes item discussion notes. Prior slices shipped:

- Slice 1 (PR #118): core notes CRUD via a discussion icon on `ListRow`, author-or-owner delete, cascade delete on item removal.
- Slice 2 (PR #121): per-item unread notification dot, scoped to items inside the currently-open list. `lists/{listId}/items/{itemId}` carries `lastNoteAt` and `notesViewedBy: { [uid]: Timestamp }`; `hasUnreadNotes(item, uid)` is a pure client-side comparison of the two. `ListsContext.closeNotes()` marks an item viewed; a manual "mark as unread" action exists in `NotesModal`.
- Slice with owner disable-toggle (PR #122): `notesEnabled` on lists/items, unrelated to this slice.

This spec covers the third open item from the issue: a global, always-visible indicator (independent of which list is currently open) telling a user they have unread notes somewhere among the lists they belong to, plus a way to jump straight to any such item.

## Scope

In scope:

- A small dot indicator, visible at all times regardless of which list (if any) is open, when the signed-in user has at least one unread note anywhere among lists they're a member of (owned or shared — no distinction).
- Clicking the indicator's trigger reveals a panel: a heading plus a list of items with unread notes, each showing the item's text and its list's name, sorted most-recently-noted first.
- Clicking an item in that list navigates to the item's list and opens that item's `NotesModal` directly. Closing the modal marks it read via the existing Slice-2 `closeNotes()` path, which removes it from the panel's list on next open.
- Clicking an item in the panel does **not** itself mark it read — only actually viewing (and closing) its notes does, per existing Slice-2 semantics.

Out of scope:

- Any new Firestore fields or security-rule changes — this slice is purely a client-side aggregation of data Slice 2 already writes (`lastNoteAt`, `notesViewedBy`), read via read access members already have.
- A visible unread *count* on the trigger — the dot is binary, same as the per-item dot.
- Pagination or a cap on the panel's item list.

## Design

### 1. Where the dot lives

The app has no single header element that's visible at every breakpoint:

- `SideMenuToggle` (the "burger" icon, `src/components/navigation/SideMenuToggle.jsx`) is the only persistently-visible icon below 500px — `NavigationItems` (which includes `UserMenu`) is hidden there until the panel is opened.
- `UserMenu`'s trigger (`src/components/navigation/UserMenu.jsx`) is the only persistently-visible account-related icon at ≥500px, rendered inline in `Header`.

So the dot renders on **both** triggers — `SideMenuToggle` for mobile, `UserMenu`'s `Trigger` button for desktop — each already always-rendered at its own breakpoint. The panel content (heading + item list) is a single shared component, `UnreadNotesList`, placed in two different containers:

- Mobile: as a new section in `SideMenu.jsx`, shown directly inside the slide-in panel once the burger is clicked (no extra click needed) — above `NavigationItems`, only rendered when there's at least one unread item.
- Desktop: as a new section inside `UserMenu`'s existing `Dropdown`, above the "logout" link, only rendered when there's at least one unread item.

Both call the same `onSelectItem(entry)` handler that navigates and closes the containing panel/dropdown.

### 2. Data: reuse existing per-item fields, add cross-list subscriptions

No new Firestore fields. The unread check is the same `hasUnreadNotes(item, uid)` helper from Slice 2. What's missing is that `ListsContext` today only subscribes to items for `currentListId` (the one open list) — needed here across every list the user belongs to.

`ListsContext` gains:

- `otherListsItems: { [listId]: { [itemId]: item } }` — a map of item snapshots for every list in `lists` **except** `currentListId` (which is already covered by the existing `items` subscription).
- An effect keyed on `[lists, currentListId, user]` that diffs the desired set of "other" list ids against a ref of live `subscribeToItems` unsubscribe functions, starting/stopping listeners as list membership or the open list changes. This adds one Firestore listener per *list* the user belongs to (not per item) — the same order of magnitude as the existing `subscribeToLists` listener, and explicitly the trade-off chosen over denormalizing a per-user map onto list documents (which would require one member's write to touch another member's field, harder to secure).
- A derived `unreadNoteItems` array (`useMemo` over `lists`, `items`, `otherListsItems`, `currentListId`, `user`): for every list, run `hasUnreadNotes` over its items (current list uses `items`, others use `otherListsItems[listId]`), and for each unread item produce `{ listId, ownerId, listSlug, listName, itemId, itemText, lastNoteAt }` (`listSlug` falls back to `slugify(listName)`, matching `findListBySlug`'s existing convention). Sorted by `lastNoteAt` descending.

### 3. Navigation on click

Each entry links to `/list-editor/${ownerId}/${listSlug}?openNotes=${itemId}`. `ListDetailsPage`:

- Reads `openNotes` from `useSearchParams` once its `items` are loaded.
- If `items[openNotes]` exists, calls the existing `openNotes(itemId)` context method (same one `ListRow`'s discussion icon uses) and then strips the query param via `navigate(..., { replace: true })`, so back/refresh doesn't reopen it.
- If the target list is already the open one, this still works uniformly (no special-case needed) — the effect just fires once `items` are available, which they already are.

### 4. UI components

- New shared `NotificationDot` styled component (small dot, `theme.colors.ink`, extracted from the existing `Badge` used in `IconButton` for the per-item dot) — used by `SideMenuToggle` and `UserMenu`'s `Trigger`, each conditioned on a new `hasUnreadNotes` boolean prop passed down from wherever they're rendered (`Header`, `SideMenu` → both already receive things from `Layout`, which reads `unreadNoteItems.length > 0` from `ListsContext`).
- New `UnreadNotesList` component (`src/components/navigation/UnreadNotesList.jsx`): takes `items` (the `unreadNoteItems` array) and `onSelect`; renders a heading (`nav.unreadNotesHeading`, sk: "Nové poznámky", en: "New notes") followed by a `<ul>` of `<button>`/`<Link>` rows, each showing `itemText` and `listName`. Renders `null` if `items` is empty (both call sites skip rendering the section entirely when there's nothing to show).
- `SideMenu.jsx`: renders `<UnreadNotesList items={unreadNoteItems} onSelect={handleSelect} />` above `NavigationItems`; `handleSelect` navigates then calls the existing `close` prop.
- `UserMenu.jsx`: renders the same component inside its `Dropdown`, above the logout `NavLink`; selecting an item navigates then calls `setOpen(false)` (and the existing `close` prop, mirroring the logout link's behavior).

### 5. Testing

- `ListsContext.test.jsx`: subscribing/unsubscribing to "other" lists as `lists` changes and as `currentListId` changes; `unreadNoteItems` aggregates correctly across the current list and other lists, sorted by `lastNoteAt`; an item with no unread notes for this user is excluded; a list the user is removed from stops contributing entries.
- `UnreadNotesList.test.jsx`: renders heading + rows when given items; renders nothing when given an empty array; clicking a row calls `onSelect` with that entry.
- `SideMenu.test.jsx` / `UserMenu.test.jsx`: dot shows/hides based on a new prop; selecting an unread item closes the panel/dropdown.
- `SideMenuToggle.test.jsx`: dot renders when passed `hasUnreadNotes`.
- `ListDetailsPage.test.jsx`: an `openNotes` search param, once items load, triggers `openNotes(itemId)` and is then stripped from the URL.
- New e2e case appended to `e2e/item-notes.spec.js`: Alice owns list L1 and shares it with Bob; Bob adds a note on an item in L1. Alice, currently viewing an unrelated list L2, sees the dot appear on her burger/UserMenu trigger without a page reload. Alice opens the panel, sees the item listed under L1's name, clicks it — she's navigated to L1 with the item's `NotesModal` open. She closes the modal; the dot disappears and the item no longer appears in the panel.
