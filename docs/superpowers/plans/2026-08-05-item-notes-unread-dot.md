# Item Notes: Unread Notification Dot (Issue #72, Slice 2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show a small unread-dot badge on an item's discussion icon when that item has notes newer than the last time the current user viewed that item's discussion, clear it on view, and let users manually re-flag a discussion as unread.

**Architecture:** Two new fields ride the existing `items` document/subscription (`lastNoteAt`, `notesViewedBy: {uid: Timestamp}`) — no new Firestore listeners. `hasUnreadNotes(item, uid)` is a pure client-side comparison. The service layer (mock + real) stamps these fields on note creation, on modal close (viewed), and on a new manual "mark as unread" action. `ListsContext` owns the viewed-stamp side effects; `ListOfItems`/`ListRow`/`IconButton` render the dot; `NotesModal` gains the manual re-flag button and now auto-closes after a successful submit (fixing a pre-existing bug where it stayed open showing an empty textarea).

**Tech Stack:** React 18, Firestore (`firebase/firestore` v9 modular SDK), styled-components, react-i18next, Vitest + Testing Library, Playwright.

## Global Constraints

- All UI strings are in Slovak (sk.json is the primary locale); every new user-facing string needs both `src/locales/sk.json` and `src/locales/en.json` entries.
- Design tokens (colors, radius, etc.) come exclusively from `src/theme.js` — never hardcode a color. The badge dot uses the existing `theme.colors.ink` token.
- No new Firestore listeners may be added per item — the unread check must ride the existing `items` subscription.
- Firestore security rules changes have no automated test harness in this repo (Slice 1 precedent) — reviewed by hand, covered indirectly by mock-store/context tests and e2e.
- `lists.real.js` has no unit test file in this repo (it talks to live Firestore, exercised only against a real project, not `dev:mock`) — changes there are verified by code review against the design spec and by the mirrored, fully-tested `lists.mock.js`/`mockStore.js` behavior, not by an automated test in this plan.
- Every PR bumps the version (per project convention) — not part of these tasks; handled at PR time.
- Run `npm run lint` and `npm test` before considering the branch done.

---

### Task 1: `hasUnreadNotes` pure utility

**Files:**
- Create: `src/utils/hasUnreadNotes.js`
- Test: `src/utils/hasUnreadNotes.test.js`

**Interfaces:**
- Produces: `export default function hasUnreadNotes(item, uid)` — `item` is an items-collection document (may be `null`/`undefined`, may lack `lastNoteAt`/`notesViewedBy`); `uid` is a string. Returns a boolean. Handles both a Firestore `Timestamp`-like value (`{ toMillis: () => number }`) and a plain number (mock/tests) for both `lastNoteAt` and `notesViewedBy[uid]`.

- [ ] **Step 1: Write the failing tests**

```javascript
// src/utils/hasUnreadNotes.test.js
import { describe, expect, it } from "vitest";
import hasUnreadNotes from "./hasUnreadNotes";

describe("hasUnreadNotes", () => {
  it("is false when the item has no lastNoteAt (never had a note)", () => {
    expect(hasUnreadNotes({}, "alice-uid")).toBe(false);
    expect(hasUnreadNotes(null, "alice-uid")).toBe(false);
  });

  it("is true when lastNoteAt is set and the user has never viewed", () => {
    const item = { lastNoteAt: 100 };
    expect(hasUnreadNotes(item, "alice-uid")).toBe(true);
  });

  it("is false when the user viewed at or after the last note", () => {
    const item = { lastNoteAt: 100, notesViewedBy: { "alice-uid": 100 } };
    expect(hasUnreadNotes(item, "alice-uid")).toBe(false);

    const itemViewedLater = {
      lastNoteAt: 100,
      notesViewedBy: { "alice-uid": 150 },
    };
    expect(hasUnreadNotes(itemViewedLater, "alice-uid")).toBe(false);
  });

  it("is true when the user viewed before the last note", () => {
    const item = { lastNoteAt: 200, notesViewedBy: { "alice-uid": 100 } };
    expect(hasUnreadNotes(item, "alice-uid")).toBe(true);
  });

  it("ignores another user's viewed stamp", () => {
    const item = { lastNoteAt: 200, notesViewedBy: { "bob-uid": 999 } };
    expect(hasUnreadNotes(item, "alice-uid")).toBe(true);
  });

  it("handles Firestore Timestamp-like values via toMillis()", () => {
    const item = {
      lastNoteAt: { toMillis: () => 200 },
      notesViewedBy: { "alice-uid": { toMillis: () => 100 } },
    };
    expect(hasUnreadNotes(item, "alice-uid")).toBe(true);

    const viewedItem = {
      lastNoteAt: { toMillis: () => 200 },
      notesViewedBy: { "alice-uid": { toMillis: () => 300 } },
    };
    expect(hasUnreadNotes(viewedItem, "alice-uid")).toBe(false);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/utils/hasUnreadNotes.test.js`
Expected: FAIL — `Failed to resolve import "./hasUnreadNotes"`

- [ ] **Step 3: Implement**

```javascript
// src/utils/hasUnreadNotes.js
function toMillis(value) {
  if (value && typeof value.toMillis === "function") {
    return value.toMillis();
  }
  return value ?? 0;
}

export default function hasUnreadNotes(item, uid) {
  if (!item?.lastNoteAt) return false;
  return toMillis(item.lastNoteAt) > toMillis(item.notesViewedBy?.[uid]);
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/utils/hasUnreadNotes.test.js`
Expected: PASS (7 tests)

- [ ] **Step 5: Commit**

```bash
git add src/utils/hasUnreadNotes.js src/utils/hasUnreadNotes.test.js
git commit -m "feat: add hasUnreadNotes pure comparison util for item notes dot"
```

---

### Task 2: `mockStore.js` — stamp `lastNoteAt`/`notesViewedBy`, add viewed/unread mutators

**Files:**
- Modify: `src/services/mockStore.js` (`createNote`, and new `markNotesViewed`/`markNotesUnread` — place them right after the existing `deleteNote` function, before the `// ---- Catalog ----` section, i.e. after line 526 in the current file)
- Test: `src/services/mockStore.test.js` (extend the existing `describe("mockStore notes", ...)` block, which already has a `setupListWithItem()` helper returning `{ alice, listId, itemId }`)

**Interfaces:**
- Consumes: existing `itemsByListId` (`Map<listId, Map<itemId, item>>`), `getItemsTopic(listId)`, `nextCreatedAt()`, `ensureStore()` — all already defined in this file.
- Produces: `createNote(listId, itemId, noteText, uid, email)` now also updates the parent item's `lastNoteAt` and `notesViewedBy[uid]`, and publishes the items topic. New `markNotesViewed(listId, itemId, uid)` and `markNotesUnread(listId, itemId, uid)`, both operating on `itemsByListId` and publishing the items topic. These three are consumed by Task 3 (`lists.mock.js`).

- [ ] **Step 1: Write the failing tests**

Add to the `describe("mockStore notes", ...)` block in `src/services/mockStore.test.js`, after the existing `"cascade-deletes an item's notes..."` test (after line 530):

```javascript
  it("stamps the parent item's lastNoteAt and the author's notesViewedBy on note creation", () => {
    const { alice, listId, itemId } = setupListWithItem();
    let items;
    store.subscribeToItems(listId, (data) => {
      items = data;
    });

    store.createNote(listId, itemId, "Skús eshop X", alice.uid, alice.email);

    expect(items[itemId].lastNoteAt).toBeDefined();
    expect(items[itemId].notesViewedBy[alice.uid]).toBe(items[itemId].lastNoteAt);
  });

  it("does not stamp notesViewedBy for a different member when a note is created", () => {
    const { alice, listId, itemId } = setupListWithItem();
    const bob = store.findUserByEmail("bob@example.com");
    let items;
    store.subscribeToItems(listId, (data) => {
      items = data;
    });

    store.createNote(listId, itemId, "Skús eshop X", alice.uid, alice.email);

    expect(items[itemId].notesViewedBy[bob.uid]).toBeUndefined();
  });

  it("markNotesViewed stamps just the given user's notesViewedBy key to now", () => {
    const { alice, listId, itemId } = setupListWithItem();
    const bob = store.findUserByEmail("bob@example.com");
    store.createNote(listId, itemId, "Skús eshop X", bob.uid, bob.email);

    let items;
    store.subscribeToItems(listId, (data) => {
      items = data;
    });
    store.markNotesViewed(listId, itemId, alice.uid);

    expect(items[itemId].notesViewedBy[alice.uid]).toBeDefined();
    expect(items[itemId].notesViewedBy[bob.uid]).toBeDefined();
  });

  it("markNotesUnread clears only the given user's notesViewedBy key", () => {
    const { alice, listId, itemId } = setupListWithItem();
    store.createNote(listId, itemId, "Skús eshop X", alice.uid, alice.email);

    let items;
    store.subscribeToItems(listId, (data) => {
      items = data;
    });
    store.markNotesUnread(listId, itemId, alice.uid);

    expect(items[itemId].notesViewedBy[alice.uid]).toBeUndefined();
    expect(items[itemId].lastNoteAt).toBeDefined();
  });

  it("full cycle: add -> view -> new note from another user -> still unread for the first user", () => {
    const { alice, listId, itemId } = setupListWithItem();
    const bob = store.findUserByEmail("bob@example.com");
    let items;
    store.subscribeToItems(listId, (data) => {
      items = data;
    });

    store.createNote(listId, itemId, "Skús eshop X", bob.uid, bob.email);
    store.markNotesViewed(listId, itemId, alice.uid);
    const viewedAt = items[itemId].notesViewedBy[alice.uid];

    store.createNote(listId, itemId, "Radšej lacnejšie", bob.uid, bob.email);

    expect(items[itemId].lastNoteAt).toBeGreaterThan(viewedAt);
    expect(items[itemId].notesViewedBy[alice.uid]).toBe(viewedAt);
  });
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/services/mockStore.test.js`
Expected: FAIL — `store.markNotesViewed is not a function` / `store.markNotesUnread is not a function`, and the stamping assertions fail (`items[itemId].lastNoteAt` is `undefined`).

- [ ] **Step 3: Implement**

Replace the existing `createNote` function in `src/services/mockStore.js`:

```javascript
export function createNote(listId, itemId, noteText, uid, email) {
  ensureStore();
  const key = noteKey(listId, itemId);
  if (!notesByItemKey.has(key)) notesByItemKey.set(key, new Map());
  notesByItemKey.get(key).set(nextId(), {
    noteText,
    createdBy: uid,
    createdByEmail: email,
    createdAt: nextCreatedAt(),
  });
  getNotesTopic(listId, itemId).publish();

  const items = itemsByListId.get(listId);
  const item = items.get(itemId);
  const stampedAt = nextCreatedAt();
  items.set(itemId, {
    ...item,
    lastNoteAt: stampedAt,
    notesViewedBy: { ...(item.notesViewedBy || {}), [uid]: stampedAt },
  });
  getItemsTopic(listId).publish();
}
```

Add two new functions immediately after `deleteNote` (before `// ---- Catalog ----`):

```javascript
export function markNotesViewed(listId, itemId, uid) {
  ensureStore();
  const items = itemsByListId.get(listId);
  const item = items.get(itemId);
  items.set(itemId, {
    ...item,
    notesViewedBy: { ...(item.notesViewedBy || {}), [uid]: nextCreatedAt() },
  });
  getItemsTopic(listId).publish();
}

export function markNotesUnread(listId, itemId, uid) {
  ensureStore();
  const items = itemsByListId.get(listId);
  const item = items.get(itemId);
  const notesViewedBy = { ...(item.notesViewedBy || {}) };
  delete notesViewedBy[uid];
  items.set(itemId, { ...item, notesViewedBy });
  getItemsTopic(listId).publish();
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/services/mockStore.test.js`
Expected: PASS (all `mockStore notes` tests, including the 5 new ones)

- [ ] **Step 5: Commit**

```bash
git add src/services/mockStore.js src/services/mockStore.test.js
git commit -m "feat: stamp lastNoteAt/notesViewedBy on note creation in mock store"
```

---

### Task 3: Service layer — `lists.mock.js`, `lists.real.js`, `firestore.rules`

**Files:**
- Modify: `src/services/lists.mock.js`
- Modify: `src/services/lists.real.js`
- Modify: `firestore.rules`

**Interfaces:**
- Consumes: `store.markNotesViewed`/`store.markNotesUnread` from Task 2 (mock side); Firestore v9 `updateDoc`, `deleteField`, `serverTimestamp`, `writeBatch`, `doc`, `collection` (already imported in `lists.real.js`).
- Produces: both `lists.mock.js` and `lists.real.js` export `async function markNotesViewed(listId, itemId, uid)` and `async function markNotesUnread(listId, itemId, uid)` with identical signatures — consumed by Task 5 (`ListsContext.jsx`, which imports from `../services/lists`, the barrel that re-exports whichever of these two is active).

No dedicated automated test for this task (per Global Constraints — `lists.real.js` has no unit tests in this repo, and `lists.mock.js` is a thin pass-through already covered by Task 2's `mockStore.test.js` and Task 5's `ListsContext.test.jsx`). Verify by lint + manual review of the diff against the design spec's exact rule text.

- [ ] **Step 1: Add wrapper exports to `lists.mock.js`**

Add at the end of `src/services/lists.mock.js` (after `removeShare`):

```javascript
export async function markNotesViewed(listId, itemId, uid) {
  store.markNotesViewed(listId, itemId, uid);
}

export async function markNotesUnread(listId, itemId, uid) {
  store.markNotesUnread(listId, itemId, uid);
}
```

- [ ] **Step 2: Rewrite `createNote` in `lists.real.js` as a batch, and add the two new functions**

Replace the existing `createNote` in `src/services/lists.real.js`:

```javascript
export async function createNote(listId, itemId, noteText, uid, email) {
  const db = getFirebaseDb();
  const batch = writeBatch(db);
  const noteRef = doc(
    collection(db, "lists", listId, "items", itemId, "notes"),
  );
  batch.set(noteRef, {
    noteText,
    createdBy: uid,
    createdByEmail: email,
    createdAt: serverTimestamp(),
  });
  batch.update(doc(db, "lists", listId, "items", itemId), {
    lastNoteAt: serverTimestamp(),
    [`notesViewedBy.${uid}`]: serverTimestamp(),
  });
  await batch.commit();
}
```

Add after `deleteNote` in the same file:

```javascript
export async function markNotesViewed(listId, itemId, uid) {
  await updateDoc(doc(getFirebaseDb(), "lists", listId, "items", itemId), {
    [`notesViewedBy.${uid}`]: serverTimestamp(),
  });
}

export async function markNotesUnread(listId, itemId, uid) {
  await updateDoc(doc(getFirebaseDb(), "lists", listId, "items", itemId), {
    [`notesViewedBy.${uid}`]: deleteField(),
  });
}
```

(No new imports needed — `doc`, `collection`, `writeBatch`, `updateDoc`, `deleteField`, `serverTimestamp` are already imported at the top of `lists.real.js`.)

- [ ] **Step 3: Update `firestore.rules`**

In the `match /items/{itemId}` block, add a new helper function right after `isAppendOnlyToggle()` (around line 43):

```
        function isOwnNotesViewedByKeyOnly() {
          return request.resource.data.get('notesViewedBy', {})
            .diff(resource.data.get('notesViewedBy', {}))
            .affectedKeys().hasOnly([request.auth.uid]);
        }
```

Then extend the existing `allow update` clause (currently lines 50–59) to add a fourth alternative:

```
        allow update: if request.auth != null && isMember()
                      && (
                        (
                          request.resource.data.diff(resource.data)
                            .affectedKeys().hasOnly(['listItemDone', 'doneBy', 'undoneBy'])
                          && isAppendOnlyToggle()
                        )
                        || isListOwner()
                        || isCreator()
                        || (
                          request.resource.data.diff(resource.data)
                            .affectedKeys().hasOnly(['lastNoteAt', 'notesViewedBy'])
                          && isOwnNotesViewedByKeyOnly()
                        )
                      );
```

- [ ] **Step 4: Verify**

Run: `npm run lint` — expect no new errors.
Manually re-read the diff in `firestore.rules` against the design spec (`docs/superpowers/specs/2026-08-05-item-notes-unread-dot-design.md`, section "1. Data model & security rules") to confirm the clause text matches exactly.

- [ ] **Step 5: Commit**

```bash
git add src/services/lists.mock.js src/services/lists.real.js firestore.rules
git commit -m "feat: add markNotesViewed/markNotesUnread service layer and rules clause"
```

---

### Task 4: `ListsContext` — viewed-on-close, manual mark-unread

**Files:**
- Modify: `src/contexts/ListsContext.jsx`
- Test: `src/contexts/ListsContext.test.jsx`

**Interfaces:**
- Consumes: `markNotesViewed`, `markNotesUnread` from `../services/lists` (Task 3). Existing `notes` state (the currently-open item's notes map, already populated by `subscribeToNotes`), `currentListId`, `openNotesItemId`, `user`.
- Produces: `closeNotes()` (now `async`) calls `markNotesViewed` first when `notes` is non-empty. New `markNotesUnreadAndClose()` (`async`, no args) — calls `markNotesUnread` then clears local state directly (does NOT call `closeNotes()`). Both added to the context value object. Consumed by Task 9 (`ListDetailsPage.jsx`, which passes `markNotesUnreadAndClose` to `NotesModal` as `onMarkUnread`).

- [ ] **Step 1: Write the failing tests**

In `src/contexts/ListsContext.test.jsx`:

Update the `vi.mock("../services/lists", ...)` block (around line 26) to add the two new mocked exports:

```javascript
vi.mock("../services/lists", () => ({
  subscribeToLists: vi.fn(),
  subscribeToItems: vi.fn(),
  createList: vi.fn(),
  updateList: vi.fn(),
  hasItems: vi.fn(),
  deleteList: vi.fn(),
  createItem: vi.fn(),
  updateItem: vi.fn(),
  deleteItem: vi.fn(),
  markItemDone: vi.fn(),
  markItemUndone: vi.fn(),
  findUserByEmail: vi.fn(),
  shareList: vi.fn(),
  removeShare: vi.fn(),
  subscribeToNotes: vi.fn(),
  createNote: vi.fn(),
  deleteNote: vi.fn(),
  markNotesViewed: vi.fn(),
  markNotesUnread: vi.fn(),
}));
```

Update the top-of-file import list (around line 6) to also import `markNotesUnread` and `markNotesViewed` from `../services/lists`.

Update `beforeEach` (around line 72–79) to reset the two new mocks:

```javascript
  subscribeToNotes.mockReset();
  subscribeToNotes.mockImplementation((listId, itemId, onNext) => {
    latestNotesOnNext = onNext;
    return () => {};
  });
  createNote.mockReset();
  deleteNote.mockReset();
  markNotesViewed.mockReset();
  markNotesUnread.mockReset();
```

Update the `NotesProbe` component (around line 184) to add a mark-unread button:

```javascript
function NotesProbe({ itemId }) {
  const {
    openNotes,
    closeNotes,
    addNote,
    removeNote,
    markNotesUnreadAndClose,
    openNotesItemId,
    notes,
    loadingNotes,
  } = useLists();
  return (
    <div>
      <button type="button" onClick={() => openNotes(itemId)}>
        open notes
      </button>
      <button type="button" onClick={closeNotes}>
        close notes
      </button>
      <button type="button" onClick={() => addNote("Skús eshop X")}>
        add note
      </button>
      <button type="button" onClick={() => removeNote("note-1")}>
        remove note
      </button>
      <button type="button" onClick={markNotesUnreadAndClose}>
        mark unread
      </button>
      <span data-testid="openNotesItemId">{openNotesItemId ?? "null"}</span>
      <span data-testid="loadingNotes">{String(loadingNotes)}</span>
      <span data-testid="noteCount">{notes ? Object.keys(notes).length : "null"}</span>
    </div>
  );
}
```

Add to the `describe("ListsContext notes", ...)` block (after the existing `"removeNote calls the service layer..."` test, around line 562):

```javascript
  it("closeNotes calls markNotesViewed with the current list/item/uid when the item has notes", async () => {
    render(
      <ListsProvider>
        <CanDeleteListProbe listId="list-1" listName="Nákup" />
        <NotesProbe itemId="item-1" />
      </ListsProvider>,
    );
    emitLists({ "list-1": { listName: "Nákup" } });
    await userEvent.click(screen.getByText("select"));
    await userEvent.click(screen.getByText("open notes"));
    emitNotes({ "note-1": { noteText: "Skús eshop X" } });

    await userEvent.click(screen.getByText("close notes"));

    expect(markNotesViewed).toHaveBeenCalledWith(
      "list-1",
      "item-1",
      "test-uid",
    );
  });

  it("closeNotes skips markNotesViewed when the item has no notes", async () => {
    render(
      <ListsProvider>
        <CanDeleteListProbe listId="list-1" listName="Nákup" />
        <NotesProbe itemId="item-1" />
      </ListsProvider>,
    );
    emitLists({ "list-1": { listName: "Nákup" } });
    await userEvent.click(screen.getByText("select"));
    await userEvent.click(screen.getByText("open notes"));
    emitNotes({});

    await userEvent.click(screen.getByText("close notes"));

    expect(markNotesViewed).not.toHaveBeenCalled();
  });

  it("markNotesUnreadAndClose calls markNotesUnread and clears local state without calling markNotesViewed", async () => {
    render(
      <ListsProvider>
        <CanDeleteListProbe listId="list-1" listName="Nákup" />
        <NotesProbe itemId="item-1" />
      </ListsProvider>,
    );
    emitLists({ "list-1": { listName: "Nákup" } });
    await userEvent.click(screen.getByText("select"));
    await userEvent.click(screen.getByText("open notes"));
    emitNotes({ "note-1": { noteText: "Skús eshop X" } });

    await userEvent.click(screen.getByText("mark unread"));

    expect(markNotesUnread).toHaveBeenCalledWith("list-1", "item-1", "test-uid");
    expect(markNotesViewed).not.toHaveBeenCalled();
    expect(screen.getByTestId("openNotesItemId")).toHaveTextContent("null");
    expect(screen.getByTestId("noteCount")).toHaveTextContent("null");
  });
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/contexts/ListsContext.test.jsx`
Expected: FAIL — `markNotesUnreadAndClose is not a function` (destructured as `undefined`, calling it throws), and `markNotesViewed`/`markNotesUnread` are never called.

- [ ] **Step 3: Implement**

Add to the import list at the top of `src/contexts/ListsContext.jsx` (alongside the other `../services/lists` imports):

```javascript
  markNotesUnread as serviceMarkNotesUnread,
  markNotesViewed as serviceMarkNotesViewed,
```

(Keep the existing alphabetical-ish grouping used in the file — insert these next to `markItemDone as serviceMarkItemDone` / `markItemUndone as serviceMarkItemUndone`.)

Replace the existing `closeNotes` function:

```javascript
  const closeNotes = async () => {
    if (
      currentListId &&
      openNotesItemId &&
      user &&
      notes &&
      Object.keys(notes).length > 0
    ) {
      await serviceMarkNotesViewed(currentListId, openNotesItemId, user.uid);
    }
    if (notesUnsubRef.current) {
      notesUnsubRef.current();
      notesUnsubRef.current = null;
    }
    setOpenNotesItemId(null);
    setNotes(null);
    setLoadingNotes(false);
  };
```

Add a new function right after `removeNote`:

```javascript
  const markNotesUnreadAndClose = async () => {
    if (!currentListId || !openNotesItemId || !user) return;
    await serviceMarkNotesUnread(currentListId, openNotesItemId, user.uid);
    if (notesUnsubRef.current) {
      notesUnsubRef.current();
      notesUnsubRef.current = null;
    }
    setOpenNotesItemId(null);
    setNotes(null);
    setLoadingNotes(false);
  };
```

Add `markNotesUnreadAndClose` to the context `value` object (next to `addNote`, `removeNote`):

```javascript
    addNote,
    removeNote,
    markNotesUnreadAndClose,
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/contexts/ListsContext.test.jsx`
Expected: PASS (all tests, including the 3 new ones)

- [ ] **Step 5: Commit**

```bash
git add src/contexts/ListsContext.jsx src/contexts/ListsContext.test.jsx
git commit -m "feat: mark notes viewed on close, add manual mark-unread to ListsContext"
```

---

### Task 5: `IconButton` badge dot

**Files:**
- Modify: `src/components/ui/IconButton.jsx`
- Test: `src/components/ui/IconButton.test.jsx`

**Interfaces:**
- Produces: `IconButton` gains an optional `badge` boolean prop (default falsy). When true, renders a small dot (`<span data-testid="unread-dot">`) absolutely positioned at the button's top-right corner, colored `theme.colors.ink`. Consumed by Task 6 (`ListRow.jsx`, passing `badge={hasUnreadNotes}` to the discussion icon).

- [ ] **Step 1: Write the failing tests**

Add to `src/components/ui/IconButton.test.jsx`, inside the `describe("IconButton", ...)` block (after the last existing test):

```javascript
  it("renders no unread-dot badge by default", () => {
    const { container } = renderButton();
    expect(container.querySelector('[data-testid="unread-dot"]')).toBeNull();
  });

  it("renders an unread-dot badge when badge is true", () => {
    const { container } = renderButton({ badge: true });
    expect(
      container.querySelector('[data-testid="unread-dot"]'),
    ).toBeInTheDocument();
  });

  it("colors the badge dot with the ink theme token", () => {
    const { container } = renderButton({ badge: true });
    expect(
      container.querySelector('[data-testid="unread-dot"]'),
    ).toHaveStyle({ background: theme.colors.ink });
  });
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/components/ui/IconButton.test.jsx`
Expected: FAIL — badge tests fail (no such element renders; the `badge` prop is currently ignored).

- [ ] **Step 3: Implement**

In `src/components/ui/IconButton.jsx`, add `position: relative;` as the first declaration inside `StyledIconButton`'s template literal (right after the opening backtick), and add a new styled component plus prop handling:

```javascript
const StyledIconButton = styled.button`
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  padding: 0;
  border: none;
  border-radius: ${(props) => props.theme.radius.sm};
  background: transparent;
  color: ${(props) =>
    props.$accent
      ? props.theme.colors[props.$accent]
      : props.theme.colors.textMuted};
  cursor: pointer;

  svg {
    width: 24px;
    height: 24px;
    transform: rotate(${(props) => (props.$open ? "90deg" : "0deg")});
    transition: transform 0.15s ease;
  }

  &:hover {
    background: ${(props) => props.theme.colors.surfaceSunken};
    color: ${(props) =>
      props.$accent
        ? (props.theme.colors[`${props.$accent}Hover`] ??
          props.theme.colors[props.$accent])
        : props.theme.colors.text};
  }

  &:focus-visible {
    outline: 2px solid ${(props) => props.theme.colors.ink};
    outline-offset: 1px;
  }

  @media (max-width: 499px) {
    width: 40px;
    height: 40px;

    svg {
      width: 21px;
      height: 21px;
    }
  }
`;

const Badge = styled.span`
  position: absolute;
  top: 6px;
  right: 6px;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: ${(props) => props.theme.colors.ink};
`;

function IconButton({ clicked, icon: Icon, altName, open, accent, badge }) {
  return (
    <StyledIconButton
      type="button"
      onClick={clicked}
      aria-label={altName}
      title={altName}
      $open={open}
      $accent={accent}
    >
      <Icon />
      {badge && <Badge data-testid="unread-dot" />}
    </StyledIconButton>
  );
}

export default IconButton;
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/components/ui/IconButton.test.jsx`
Expected: PASS (all tests, including the 3 new ones)

- [ ] **Step 5: Commit**

```bash
git add src/components/ui/IconButton.jsx src/components/ui/IconButton.test.jsx
git commit -m "feat: add optional unread-dot badge to IconButton"
```

---

### Task 6: `ListOfItems` computes unread state, `ListRow` renders the badge

**Files:**
- Modify: `src/components/lists/ListOfItems.jsx`
- Modify: `src/components/lists/ListRow.jsx`
- Test: `src/components/lists/ListOfItems.test.jsx`
- Test: `src/components/lists/ListRow.test.jsx`

**Interfaces:**
- Consumes: `hasUnreadNotes` default export from `../../utils/hasUnreadNotes` (Task 1); `IconButton`'s `badge` prop (Task 5).
- Produces: `ListRow` gains an optional `hasUnreadNotes` boolean prop (default `false`), forwarded as `badge` to its discussion `IconButton`. `ListOfItems` computes this per item (same pattern as its existing `canEditOrDelete` computation) and passes it to each `ListRow`.

- [ ] **Step 1: Write the failing test for `ListRow`**

Add to `src/components/lists/ListRow.test.jsx`, inside the `describe("ListRow discussion icon", ...)` block (after the existing two tests, around line 227):

```javascript
  it("shows the unread-dot badge on the discussion icon when hasUnreadNotes is true", () => {
    const { container } = render(
      <ThemeProvider theme={theme}>
        <ListRow
          itemKey="item-1"
          content="Mlieko"
          done={false}
          clicked={vi.fn()}
          markdone={vi.fn()}
          onDelete={vi.fn()}
          onOpenNotes={vi.fn()}
          hasUnreadNotes
        />
      </ThemeProvider>,
    );

    expect(
      container.querySelector('[data-testid="unread-dot"]'),
    ).toBeInTheDocument();
  });

  it("hides the unread-dot badge on the discussion icon when hasUnreadNotes is false or omitted", () => {
    const { container } = render(
      <ThemeProvider theme={theme}>
        <ListRow
          itemKey="item-1"
          content="Mlieko"
          done={false}
          clicked={vi.fn()}
          markdone={vi.fn()}
          onDelete={vi.fn()}
          onOpenNotes={vi.fn()}
        />
      </ThemeProvider>,
    );

    expect(container.querySelector('[data-testid="unread-dot"]')).toBeNull();
  });
```

Note: `render` needs to be imported alongside `screen` at the top of the file — it already is (`import { render, screen } from "@testing-library/react";`).

- [ ] **Step 2: Run the ListRow test to verify it fails**

Run: `npx vitest run src/components/lists/ListRow.test.jsx`
Expected: FAIL — the badge test finds no `[data-testid="unread-dot"]` element (prop is not wired yet).

- [ ] **Step 3: Wire `hasUnreadNotes` through `ListRow`**

In `src/components/lists/ListRow.jsx`, add `hasUnreadNotes = false` to the destructured props (alongside `isSharedList = false`):

```javascript
function ListRow({
  clicked,
  content,
  done,
  markdone,
  onDelete,
  itemKey,
  canEditOrDelete = true,
  doneBy = [],
  undoneBy = [],
  isSharedList = false,
  hasUnreadNotes = false,
  onOpenNotes,
}) {
```

Update the discussion `IconButton` to pass `badge={hasUnreadNotes}`:

```javascript
            <IconButton
              icon={DiscussionIcon}
              altName={t("item.discussionToggle")}
              clicked={onOpenNotes}
              badge={hasUnreadNotes}
            />
```

- [ ] **Step 4: Run the ListRow test to verify it passes**

Run: `npx vitest run src/components/lists/ListRow.test.jsx`
Expected: PASS (all tests, including the 2 new ones)

- [ ] **Step 5: Write the failing test for `ListOfItems`**

Add to `src/components/lists/ListOfItems.test.jsx`, as a new `describe` block after `"ListOfItems item ownership gating"` (after line 586):

```javascript
describe("ListOfItems unread notes badge", () => {
  it("shows the badge on an item whose lastNoteAt is newer than the current user's notesViewedBy stamp", () => {
    const listItems = {
      item1: {
        listItemText: "Mlieko",
        listItemDone: false,
        lastNoteAt: 200,
        notesViewedBy: { "member-uid": 100 },
      },
    };

    const { container } = renderListOfItems({
      listItems,
      currentUserId: "member-uid",
    });

    const discussionButton = screen.getByRole("button", {
      name: "diskusia k položke",
    });
    expect(
      discussionButton.querySelector('[data-testid="unread-dot"]'),
    ).toBeInTheDocument();
    expect(container).toBeInTheDocument();
  });

  it("hides the badge on an item the current user has already viewed", () => {
    const listItems = {
      item1: {
        listItemText: "Mlieko",
        listItemDone: false,
        lastNoteAt: 100,
        notesViewedBy: { "member-uid": 200 },
      },
    };

    renderListOfItems({ listItems, currentUserId: "member-uid" });

    const discussionButton = screen.getByRole("button", {
      name: "diskusia k položke",
    });
    expect(
      discussionButton.querySelector('[data-testid="unread-dot"]'),
    ).toBeNull();
  });

  it("hides the badge on an item that has never had a note", () => {
    const listItems = {
      item1: { listItemText: "Mlieko", listItemDone: false },
    };

    renderListOfItems({ listItems, currentUserId: "member-uid" });

    const discussionButton = screen.getByRole("button", {
      name: "diskusia k položke",
    });
    expect(
      discussionButton.querySelector('[data-testid="unread-dot"]'),
    ).toBeNull();
  });
});
```

Note: `ListOfItems` does not currently receive an `onOpenNotes` prop in `renderListOfItems`'s defaults, but the discussion icon button always renders regardless (see `ListRow.jsx`'s `itemKey ?` branch) — `onOpenNotes` just needs to not throw when undefined-called, which it won't be here since these tests don't click it. No changes to `renderListOfItems` are needed.

- [ ] **Step 6: Run the ListOfItems test to verify it fails**

Run: `npx vitest run src/components/lists/ListOfItems.test.jsx`
Expected: FAIL — `discussionButton.querySelector('[data-testid="unread-dot"]')` is not in the document for the first test (not computed/passed yet).

- [ ] **Step 7: Implement in `ListOfItems`**

Add the import at the top of `src/components/lists/ListOfItems.jsx`:

```javascript
import hasUnreadNotes from "../../utils/hasUnreadNotes";
```

In `getContentComponents`, inside the `renderGroups` closure, compute and pass the new prop alongside `canEditOrDelete`:

```javascript
              isOpen &&
                entries.map(({ id, item }) => {
                  const canEditOrDelete =
                    isListOwner || item.createdBy === currentUserId;
                  const itemHasUnreadNotes = hasUnreadNotes(item, currentUserId);
                  return (
                    <ListRow
                      key={id}
                      itemKey={id}
                      clicked={() => clicked(id)}
                      content={item.listItemText}
                      done={item.listItemDone}
                      onDelete={onDelete}
                      markdone={markdone}
                      canEditOrDelete={canEditOrDelete}
                      doneBy={item.doneBy}
                      undoneBy={item.undoneBy}
                      isSharedList={isSharedList}
                      hasUnreadNotes={itemHasUnreadNotes}
                      onOpenNotes={() => onOpenNotes(id)}
                    />
                  );
                })}
```

- [ ] **Step 8: Run the ListOfItems test to verify it passes**

Run: `npx vitest run src/components/lists/ListOfItems.test.jsx`
Expected: PASS (all tests, including the 3 new ones)

- [ ] **Step 9: Commit**

```bash
git add src/components/lists/ListOfItems.jsx src/components/lists/ListRow.jsx \
  src/components/lists/ListOfItems.test.jsx src/components/lists/ListRow.test.jsx
git commit -m "feat: show unread-notes badge on item discussion icons"
```

---

### Task 7: `NotesModal` — auto-close on submit, manual mark-as-unread button, i18n

**Files:**
- Modify: `src/components/modals/NotesModal.jsx`
- Modify: `src/locales/sk.json`
- Modify: `src/locales/en.json`
- Test: `src/components/modals/NotesModal.test.jsx`

**Interfaces:**
- Consumes: `t("notes.markUnread")` (new i18n key).
- Produces: `NotesModal` gains a required `onMarkUnread` prop (function, no args). `handleSubmit` now calls `onClose()` after a successful `onAddNote(text)`. Consumed by Task 9 (`ListDetailsPage.jsx`, wiring `onMarkUnread={markNotesUnreadAndClose}` from Task 4).

- [ ] **Step 1: Add the i18n keys**

In `src/locales/sk.json`, add right after the existing `"notes.delete"` line (line 94):

```json
  "notes.delete": "zmazať poznámku",
  "notes.markUnread": "označiť ako neprečítané",
```

In `src/locales/en.json`, add right after the existing `"notes.delete"` line (line 94):

```json
  "notes.delete": "delete note",
  "notes.markUnread": "mark as unread",
```

- [ ] **Step 2: Write the failing tests**

Update `renderModal` in `src/components/modals/NotesModal.test.jsx` to include a default `onMarkUnread` mock:

```javascript
function renderModal(props = {}) {
  const onAddNote = vi.fn().mockResolvedValue();
  const onDeleteNote = vi.fn().mockResolvedValue();
  const onClose = vi.fn();
  const onMarkUnread = vi.fn();
  render(
    <ThemeProvider theme={theme}>
      <NotesModal
        itemText="Mlieko"
        notes={{}}
        loadingNotes={false}
        currentUserId="alice-uid"
        isListOwner={false}
        onAddNote={onAddNote}
        onDeleteNote={onDeleteNote}
        onClose={onClose}
        onMarkUnread={onMarkUnread}
        {...props}
      />
    </ThemeProvider>,
  );
  return { onAddNote, onDeleteNote, onClose, onMarkUnread };
}
```

Update the existing `"submits the typed note text via onAddNote and clears the field"` test (around line 108) to also assert the auto-close:

```javascript
  it("submits the typed note text via onAddNote, clears the field, and closes the modal", async () => {
    const { onAddNote, onClose } = renderModal();

    await userEvent.type(
      screen.getByPlaceholderText("Napíšte poznámku..."),
      "Nová poznámka",
    );
    await userEvent.click(screen.getByText("Pridať poznámku"));

    expect(onAddNote).toHaveBeenCalledWith("Nová poznámka");
    expect(onClose).toHaveBeenCalledTimes(1);
  });
```

Add a new test after the existing `"calls onClose when the close button is clicked"` test (end of file, before the closing `});`):

```javascript
  it("does not close the modal when onAddNote rejects", async () => {
    const onAddNote = vi
      .fn()
      .mockRejectedValue(new Error("Zlyhalo pridanie poznámky"));
    const { onClose } = renderModal({ onAddNote });

    await userEvent.type(
      screen.getByPlaceholderText("Napíšte poznámku..."),
      "Nová poznámka",
    );
    await userEvent.click(screen.getByText("Pridať poznámku"));

    await screen.findByText("Zlyhalo pridanie poznámky");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("renders a translated mark-as-unread button that calls onMarkUnread when clicked", async () => {
    const { onMarkUnread } = renderModal();

    await userEvent.click(screen.getByText("označiť ako neprečítané"));

    expect(onMarkUnread).toHaveBeenCalledTimes(1);
  });
```

- [ ] **Step 3: Run tests to verify they fail**

Run: `npx vitest run src/components/modals/NotesModal.test.jsx`
Expected: FAIL — `onClose` not called after successful submit (modal doesn't auto-close yet); `"označiť ako neprečítané"` text not found (button doesn't exist yet).

- [ ] **Step 4: Implement**

In `src/components/modals/NotesModal.jsx`, update the function signature to accept `onMarkUnread`:

```javascript
function NotesModal({
  itemText,
  notes,
  loadingNotes,
  currentUserId,
  isListOwner,
  onAddNote,
  onDeleteNote,
  onMarkUnread,
  onClose,
}) {
```

Update `handleSubmit`:

```javascript
  const handleSubmit = async () => {
    if (!text.trim()) return;
    setLocalError(null);
    setSubmitting(true);
    try {
      await onAddNote(text.trim());
      setText("");
      onClose();
    } catch (err) {
      setLocalError(err.message);
    } finally {
      setSubmitting(false);
    }
  };
```

Add a styled button group and use it in the `ButtonRow` (replace the existing `ButtonRow` JSX block):

```javascript
const ButtonGroup = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
`;
```

(Add this styled component near the other styled declarations, e.g. right after `const ButtonRow = styled.div\`...\`;`.)

```javascript
      <ButtonRow>
        <Button visible clicked={handleSubmit} disabled={submitting}>
          {t("notes.submit")}
        </Button>
        <ButtonGroup>
          <Button visible btnType="ghost" clicked={onMarkUnread}>
            {t("notes.markUnread")}
          </Button>
          <Button visible btnType="ghost" clicked={onClose}>
            {t("common.close")}
          </Button>
        </ButtonGroup>
      </ButtonRow>
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx vitest run src/components/modals/NotesModal.test.jsx`
Expected: PASS (all tests, including the 2 new ones and the updated submit test)

- [ ] **Step 6: Commit**

```bash
git add src/components/modals/NotesModal.jsx src/components/modals/NotesModal.test.jsx \
  src/locales/sk.json src/locales/en.json
git commit -m "fix: close NotesModal after successful note submit; add mark-as-unread button"
```

---

### Task 8: `ListDetailsPage` wiring

**Files:**
- Modify: `src/pages/ListDetailsPage.jsx`
- Test: `src/pages/ListDetailsPage.test.jsx`

**Interfaces:**
- Consumes: `markNotesUnreadAndClose` from `useLists()` (Task 4); `NotesModal`'s new `onMarkUnread` prop (Task 7).

- [ ] **Step 1: Write the failing test**

In `src/pages/ListDetailsPage.test.jsx`, add `markNotesUnreadAndClose: vi.fn()` to the `baseLists` fixture object (around line 57, alongside `removeNote: vi.fn()`):

```javascript
  addNote: vi.fn(),
  removeNote: vi.fn(),
  markNotesUnreadAndClose: vi.fn(),
```

Add a new test inside the existing `describe("ListDetailsPage notes modal", ...)` block (after the `"renders NotesModal with the open item's text..."` test, around line 918) — this block already defines its own local `LIST` fixture (`{ listName: "Nákup", ownerId: "user-1", listSlug: "nakup", members: ["user-1"] }`) and renders via the file's `renderAt(path)` helper, matching the two existing tests in this block exactly:

```javascript
  it("calls markNotesUnreadAndClose when the notes modal's mark-as-unread button is clicked", async () => {
    const markNotesUnreadAndClose = vi.fn();
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: LIST },
      items: { item1: { listItemText: "Mlieko", listItemDone: false } },
      findListBySlug: findListBySlugFor({ list1: LIST }),
      openNotesItemId: "item1",
      notes: {},
      markNotesUnreadAndClose,
    });
    useCatalog.mockReturnValue(baseCatalog);
    useNavigate.mockReturnValue(vi.fn());

    renderAt("/list-editor/user-1/nakup");

    await userEvent.click(screen.getByText("označiť ako neprečítané"));

    expect(markNotesUnreadAndClose).toHaveBeenCalledTimes(1);
  });
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run src/pages/ListDetailsPage.test.jsx`
Expected: FAIL — `"označiť ako neprečítané"` text not found (NotesModal isn't passed `onMarkUnread` yet, so the button either isn't rendered the same way or clicking does nothing observable).

- [ ] **Step 3: Implement**

In `src/pages/ListDetailsPage.jsx`, add `markNotesUnreadAndClose` to the destructured `useLists()` result (alongside `addNote`, `removeNote`):

```javascript
    addNote,
    removeNote,
    markNotesUnreadAndClose,
```

Update the `NotesModal` render at the bottom of the component:

```javascript
      {openNotesItemId && (
        <NotesModal
          itemText={items?.[openNotesItemId]?.listItemText ?? ""}
          notes={notes}
          loadingNotes={loadingNotes}
          currentUserId={user.uid}
          isListOwner={isCurrentListOwner}
          onAddNote={addNote}
          onDeleteNote={removeNote}
          onMarkUnread={markNotesUnreadAndClose}
          onClose={closeNotes}
        />
      )}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run src/pages/ListDetailsPage.test.jsx`
Expected: PASS (all tests, including the new one)

- [ ] **Step 5: Run the full unit/component suite**

Run: `npm test`
Expected: PASS, all files green.

- [ ] **Step 6: Commit**

```bash
git add src/pages/ListDetailsPage.jsx src/pages/ListDetailsPage.test.jsx
git commit -m "feat: wire mark-as-unread action from NotesModal through ListDetailsPage"
```

---

### Task 9: e2e coverage

**Files:**
- Modify: `e2e/item-notes.spec.js`

**Interfaces:**
- Consumes: `ALICE`, `BOB`, `login`, `openNav` from `./helpers.js` (already imported in this file).

- [ ] **Step 1: Update the first existing test for the new auto-close behavior**

In `e2e/item-notes.spec.js`, in the test `"a shared member adds a note, the author sees and deletes it, and the list owner can also delete it (owner override)"`, replace this block:

```javascript
    await page.getByPlaceholder("Napíšte poznámku...").fill("Skús eshop X");
    await page.getByText("Pridať poznámku").click();

    await expect(page.getByText("Skús eshop X")).toBeVisible();
    await expect(page.getByText(/bob@example.com/)).toBeVisible();

    // Bob authored this note, so he can delete it himself.
    await expect(
      page.getByRole("button", { name: "zmazať poznámku" }),
    ).toBeVisible();

    await page.getByText("Zatvoriť").click();
```

with:

```javascript
    await page.getByPlaceholder("Napíšte poznámku...").fill("Skús eshop X");
    await page.getByText("Pridať poznámku").click();

    // Submitting a note now auto-closes the modal.
    await expect(
      page.getByPlaceholder("Napíšte poznámku..."),
    ).toHaveCount(0);

    // Reopen to confirm the note saved.
    await chliebRow.getByRole("button", { name: "diskusia k položke" }).click();
    await expect(page.getByText("Skús eshop X")).toBeVisible();
    await expect(page.getByText(/bob@example.com/)).toBeVisible();

    // Bob authored this note, so he can delete it himself.
    await expect(
      page.getByRole("button", { name: "zmazať poznámku" }),
    ).toBeVisible();

    await page.getByText("Zatvoriť").click();
```

- [ ] **Step 2: Update the second existing test for the new auto-close behavior**

In the same file, in the test `"deleting an item removes its notes too"`, replace this block:

```javascript
    await page.getByPlaceholder("Napíšte poznámku...").fill("Bio vajcia");
    await page.getByText("Pridať poznámku").click();
    await expect(page.getByText("Bio vajcia")).toBeVisible();
    await page.getByText("Zatvoriť").click();
```

with:

```javascript
    await page.getByPlaceholder("Napíšte poznámku...").fill("Bio vajcia");
    await page.getByText("Pridať poznámku").click();

    // Submitting a note now auto-closes the modal; reopen to confirm it saved.
    await vajciaRow.getByRole("button", { name: "diskusia k položke" }).click();
    await expect(page.getByText("Bio vajcia")).toBeVisible();
    await page.getByText("Zatvoriť").click();
```

- [ ] **Step 3: Run the existing (updated) tests to verify they pass**

Run: `npx playwright test e2e/item-notes.spec.js`
Expected: Both existing tests PASS with the new flow.

- [ ] **Step 4: Append the new unread-dot e2e test**

Add this test at the end of the `test.describe("item notes", ...)` block in `e2e/item-notes.spec.js` (after the `"deleting an item removes its notes too"` test, before the final closing `});`):

```javascript
  test("unread notification dot reflects new notes, clears on view, and can be manually re-flagged", async ({
    page,
  }) => {
    await login(page, BOB);
    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    let chliebRow = page.locator("text=Chlieb").locator("xpath=../..");
    await chliebRow.getByRole("button", { name: "diskusia k položke" }).click();
    await page.getByPlaceholder("Napíšte poznámku...").fill("Skús eshop X");
    await page.getByText("Pridať poznámku").click();

    // Bob authored the note himself, so no dot appears for him.
    await expect(
      chliebRow
        .getByRole("button", { name: "diskusia k položke" })
        .getByTestId("unread-dot"),
    ).toHaveCount(0);

    // Switch to Alice.
    await openNav(page);
    await page.getByRole("button", { name: /^bob/ }).click();
    await page.getByRole("link", { name: "Odhlásiť" }).click();
    await page.waitForURL("**/");
    await page.getByRole("link", { name: "Prihlásenie" }).click();
    await page.getByPlaceholder("e-mailová adresa").fill(ALICE.email);
    await page.getByPlaceholder("heslo").fill(ALICE.password);
    await page.getByRole("button", { name: "Prihlásenie" }).click();
    await page.waitForURL("**/list-editor");
    await page.getByText("Moje zoznamy").waitFor();
    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    chliebRow = page.locator("text=Chlieb").locator("xpath=../..");
    await expect(
      chliebRow
        .getByRole("button", { name: "diskusia k položke" })
        .getByTestId("unread-dot"),
    ).toBeVisible();

    await chliebRow.getByRole("button", { name: "diskusia k položke" }).click();
    await expect(page.getByText("Skús eshop X")).toBeVisible();
    await page.getByText("Zatvoriť").click();

    await expect(
      chliebRow
        .getByRole("button", { name: "diskusia k položke" })
        .getByTestId("unread-dot"),
    ).toHaveCount(0);

    // Switch back to Bob to add a second note.
    await openNav(page);
    await page.getByRole("button", { name: /^alice/ }).click();
    await page.getByRole("link", { name: "Odhlásiť" }).click();
    await page.waitForURL("**/");
    await page.getByRole("link", { name: "Prihlásenie" }).click();
    await page.getByPlaceholder("e-mailová adresa").fill(BOB.email);
    await page.getByPlaceholder("heslo").fill(BOB.password);
    await page.getByRole("button", { name: "Prihlásenie" }).click();
    await page.waitForURL("**/list-editor");
    await page.getByText("Moje zoznamy").waitFor();
    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    chliebRow = page.locator("text=Chlieb").locator("xpath=../..");
    await chliebRow.getByRole("button", { name: "diskusia k položke" }).click();
    await page.getByPlaceholder("Napíšte poznámku...").fill("Radšej lacnejšie");
    await page.getByText("Pridať poznámku").click();

    // Switch back to Alice.
    await openNav(page);
    await page.getByRole("button", { name: /^bob/ }).click();
    await page.getByRole("link", { name: "Odhlásiť" }).click();
    await page.waitForURL("**/");
    await page.getByRole("link", { name: "Prihlásenie" }).click();
    await page.getByPlaceholder("e-mailová adresa").fill(ALICE.email);
    await page.getByPlaceholder("heslo").fill(ALICE.password);
    await page.getByRole("button", { name: "Prihlásenie" }).click();
    await page.waitForURL("**/list-editor");
    await page.getByText("Moje zoznamy").waitFor();
    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    chliebRow = page.locator("text=Chlieb").locator("xpath=../..");
    await expect(
      chliebRow
        .getByRole("button", { name: "diskusia k položke" })
        .getByTestId("unread-dot"),
    ).toBeVisible();

    await chliebRow.getByRole("button", { name: "diskusia k položke" }).click();
    await expect(page.getByText("Radšej lacnejšie")).toBeVisible();
    await page.getByText("označiť ako neprečítané").click();

    // markNotesUnreadAndClose closes the modal as a side effect.
    await expect(
      page.getByPlaceholder("Napíšte poznámku..."),
    ).toHaveCount(0);

    await page.reload();
    await page.waitForSelector("text=Chlieb");
    chliebRow = page.locator("text=Chlieb").locator("xpath=../..");
    await expect(
      chliebRow
        .getByRole("button", { name: "diskusia k položke" })
        .getByTestId("unread-dot"),
    ).toBeVisible();
  });
```

- [ ] **Step 5: Run the new test to verify it passes**

Run: `npx playwright test e2e/item-notes.spec.js`
Expected: All 3 tests PASS.

- [ ] **Step 6: Run the full e2e suite to check for regressions**

Run: `npm run test:e2e`
Expected: PASS, no regressions in other spec files.

- [ ] **Step 7: Commit**

```bash
git add e2e/item-notes.spec.js
git commit -m "test: cover unread-notes dot lifecycle and NotesModal auto-close in e2e"
```

---

## Final verification

- [ ] Run `npm run lint` — no errors.
- [ ] Run `npm test` — full unit/component suite green.
- [ ] Run `npm run test:e2e` — full e2e suite green.
- [ ] Bump the version per project convention before opening the PR (see `feedback_bump_version_per_feature` memory).
