# Item Notes (Issue #72, Slice 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let any list member add, view, and delete discussion notes on a list item via a "discussion" icon that opens a modal, with delete allowed for a note's author or the list owner, and notes cascade-deleting when their item is deleted.

**Architecture:** A new `notes` Firestore subcollection under each item (`lists/{listId}/items/{itemId}/notes/{noteId}`), following the exact layered pattern the codebase already uses for items: `mockStore.js`/`lists.real.js` implement storage, `lists.mock.js` re-exports the mock, `ListsContext` owns the "currently open" notes subscription lifecycle and exposes CRUD functions, and a new `NotesModal` component (opened from a new icon on `ListRow`) renders them. Cascade delete on item removal uses a Firestore `writeBatch` for atomicity.

**Tech Stack:** React 18, styled-components, react-i18next, Firebase Firestore (`onSnapshot`, `writeBatch`), Vitest + Testing Library, Playwright.

## Global Constraints

- All UI strings are Slovak-first; every new i18n key must be added to both `src/locales/sk.json` and `src/locales/en.json` — `locales.test.js` fails the build if their key sets diverge.
- Design tokens (colors, radius, shadow) come only from `src/theme.js` — never hardcode a color/radius value in a styled-component.
- `createdBy` (uid) is the authoritative identifier for permission checks; `createdByEmail` is denormalized, display-only.
- No note editing, no owner disable-toggle, no unread-dot notification, and no Firestore rules-unit-testing harness in this slice — see `docs/superpowers/specs/2026-08-04-item-notes-design.md` "Follow-ups" section.
- Cascade delete of an item's notes must be atomic (a `writeBatch`, not a sequential loop of `deleteDoc` calls).
- Every PR bumps `package.json`'s `version` field — this plan's final task does it (feature ⇒ minor bump).

---

### Task 1: Firestore security rules for the notes subcollection

**Files:**

- Modify: `firestore.rules:24-63` (inside the existing `match /items/{itemId} { ... }` block)

**Interfaces:**

- Produces: a `notes` document shape `{noteText: string, createdBy: string, createdByEmail: string, createdAt: Timestamp}` that all later tasks write/read against.

- [ ] **Step 1: Add the nested `notes` rules block**

Insert this new `match` block directly after the closing `}` of the existing `allow delete` rule for `items/{itemId}` (i.e., as a sibling to nothing else inside `items/{itemId}`, right before that block's own closing `}` at line 63), reusing the already-defined `isMember()` and `isListOwner()` helper functions from the enclosing scope:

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

No `allow update` — notes are immutable once created in this slice.

- [ ] **Step 2: Verify the rules file is still syntactically valid**

Run: `firebase deploy --only firestore --dry-run 2>&1 | head -30 || npx firebase-tools deploy --only firestore --dry-run 2>&1 | head -30`

If neither firebase CLI form is available in the environment, instead visually diff the new block against the sibling `items/{itemId}` block to confirm matching brace nesting (the file has no automated rules test — see Global Constraints).

- [ ] **Step 3: Commit**

```bash
git add firestore.rules
git commit -m "feat: add Firestore rules for item notes subcollection"
```

---

### Task 2: Mock store support for notes (storage + cascade delete)

**Files:**

- Modify: `src/services/mockStore.js`
- Test: `src/services/mockStore.test.js`

**Interfaces:**

- Consumes: existing `nextId()`, `nextCreatedAt()`, `createTopic()`, `ensureStore()`, `itemsByListId` (module state).
- Produces: module-level functions `subscribeToNotes(listId, itemId, onNext)`, `createNote(listId, itemId, noteText, uid, email)`, `deleteNote(listId, itemId, noteId)`, and an updated `deleteItem(listId, itemId)` that also removes the item's notes. Note shape: `{noteText, createdBy, createdByEmail, createdAt}`.

- [ ] **Step 1: Write the failing tests**

Add to `src/services/mockStore.test.js`, inside (or as a sibling to) the existing `describe("mockStore lists and items", ...)` block — place this new `describe` right after it:

```js
describe("mockStore notes", () => {
  function setupListWithItem() {
    const alice = store.findUserByEmail("alice@example.com");
    let aliceLists;
    store.subscribeToLists(alice.uid, (data) => {
      aliceLists = data;
    });
    store.createList(alice.uid, alice.email, "Zoznam s poznámkami");
    const listId = Object.keys(aliceLists).find(
      (id) => aliceLists[id].listName === "Zoznam s poznámkami",
    );
    let items;
    store.subscribeToItems(listId, (data) => {
      items = data;
    });
    store.createItem(listId, "Položka", alice.uid);
    const itemId = Object.keys(items)[0];
    return { alice, listId, itemId };
  }

  it("creates and lists notes in createdAt order, stamping createdBy/createdByEmail", () => {
    const { alice, listId, itemId } = setupListWithItem();
    const bob = store.findUserByEmail("bob@example.com");

    let notes;
    store.subscribeToNotes(listId, itemId, (data) => {
      notes = data;
    });

    store.createNote(listId, itemId, "Skús eshop X", alice.uid, alice.email);
    store.createNote(listId, itemId, "Radšej lacnejšie", bob.uid, bob.email);

    const values = Object.values(notes);
    expect(values.map((n) => n.noteText)).toEqual([
      "Skús eshop X",
      "Radšej lacnejšie",
    ]);
    expect(values[0].createdBy).toBe(alice.uid);
    expect(values[0].createdByEmail).toBe(alice.email);
  });

  it("deletes a single note", () => {
    const { alice, listId, itemId } = setupListWithItem();
    let notes;
    store.subscribeToNotes(listId, itemId, (data) => {
      notes = data;
    });
    store.createNote(listId, itemId, "Poznámka", alice.uid, alice.email);
    const [noteId] = Object.keys(notes);

    store.deleteNote(listId, itemId, noteId);

    expect(notes[noteId]).toBeUndefined();
  });

  it("cascade-deletes an item's notes when the item itself is deleted", () => {
    const { alice, listId, itemId } = setupListWithItem();
    let notes;
    store.subscribeToNotes(listId, itemId, (data) => {
      notes = data;
    });
    store.createNote(listId, itemId, "Poznámka", alice.uid, alice.email);
    expect(Object.keys(notes)).toHaveLength(1);

    store.deleteItem(listId, itemId);

    expect(notes).toEqual({});
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/services/mockStore.test.js -t "mockStore notes"`
Expected: FAIL with `store.subscribeToNotes is not a function` (or similar — the functions don't exist yet).

- [ ] **Step 3: Implement notes storage in mockStore.js**

Add new module-level state alongside the existing `itemsByListId` declaration (around line 4):

```js
let notesByItemKey; // Map<`${listId}:${itemId}`, Map<noteId, note>>
let notesTopics; // Map<`${listId}:${itemId}`, Topic>
```

In `resetStore()` (around line 225-244), add initialization alongside the other `Map`/topic resets:

```js
notesByItemKey = new Map();
notesTopics = new Map();
```

Add a helper next to `getItemsTopic` (around line 80-85):

```js
function noteKey(listId, itemId) {
  return `${listId}:${itemId}`;
}

function getNotesTopic(listId, itemId) {
  const key = noteKey(listId, itemId);
  if (!notesTopics.has(key)) {
    notesTopics.set(key, createTopic());
  }
  return notesTopics.get(key);
}
```

Add the notes functions in the "---- Items ----" section, right after the existing `deleteItem` function (around line 467-471):

```js
export function subscribeToNotes(listId, itemId, onNext) {
  ensureStore();
  return getNotesTopic(listId, itemId).subscribe(() => {
    const notes = notesByItemKey.get(noteKey(listId, itemId)) ?? new Map();
    const data = {};
    [...notes.entries()]
      .sort((a, b) => a[1].createdAt - b[1].createdAt)
      .forEach(([id, note]) => {
        data[id] = note;
      });
    onNext(data);
  });
}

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
}

export function deleteNote(listId, itemId, noteId) {
  ensureStore();
  notesByItemKey.get(noteKey(listId, itemId))?.delete(noteId);
  getNotesTopic(listId, itemId).publish();
}
```

Update the existing `deleteItem` (around line 467-471) to cascade:

```js
export function deleteItem(listId, itemId) {
  ensureStore();
  itemsByListId.get(listId).delete(itemId);
  const key = noteKey(listId, itemId);
  notesByItemKey.delete(key);
  notesTopics.delete(key);
  getItemsTopic(listId).publish();
}
```

(Deleting `notesTopics`' entry means any open subscription's `getNotesTopic` call would recreate a fresh empty topic on next access — fine, since the notes modal for a deleted item has nothing left to show. The `subscribeToNotes` callback that was live when the item was deleted does NOT get a final "empty" publish from this path; that's acceptable because `ListsContext.closeNotes()` (Task 4) unsubscribes on modal close, and the modal itself closes via the item's own row disappearing from `ListOfItems` when `deleteItem` republishes items.)

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/services/mockStore.test.js -t "mockStore notes"`
Expected: PASS (3 tests)

- [ ] **Step 5: Run the full test file to check for regressions**

Run: `npx vitest run src/services/mockStore.test.js`
Expected: PASS (all tests, including the pre-existing ones)

- [ ] **Step 6: Commit**

```bash
git add src/services/mockStore.js src/services/mockStore.test.js
git commit -m "feat: add notes storage and cascade delete to mockStore"
```

---

### Task 3: Service layer — `lists.mock.js` and `lists.real.js` notes functions

**Files:**

- Modify: `src/services/lists.mock.js`
- Modify: `src/services/lists.real.js`

**Interfaces:**

- Consumes: `store.subscribeToNotes`, `store.createNote`, `store.deleteNote` from Task 2; Firestore SDK functions already imported in `lists.real.js` (`collection`, `doc`, `deleteDoc`, `addDoc`, `onSnapshot`, `orderBy`, `query`, `serverTimestamp`, `getDocs`) plus a new `writeBatch` import.
- Produces: `subscribeToNotes(listId, itemId, onNext, onError)`, `createNote(listId, itemId, noteText, uid, email)`, `deleteNote(listId, itemId, noteId)` — same signatures in both files, matching the mock/real pairing already used for `subscribeToItems`/`createItem`/etc. Also produces an updated `deleteItem(listId, itemId)` in `lists.real.js` that atomically removes notes + the item.

No dedicated test file for either — matches the existing convention (`lists.mock.js` and `lists.real.js` have no test files of their own; they're exercised indirectly through `ListsContext.test.jsx`, which mocks `../services/lists`, and through e2e tests against `dev:mock`).

- [ ] **Step 1: Add notes functions to `lists.mock.js`**

Add these three functions after the existing `deleteItem` wrapper (currently lines 43-45):

```js
export function subscribeToNotes(listId, itemId, onNext) {
  return store.subscribeToNotes(listId, itemId, onNext);
}

export async function createNote(listId, itemId, noteText, uid, email) {
  store.createNote(listId, itemId, noteText, uid, email);
}

export async function deleteNote(listId, itemId, noteId) {
  store.deleteNote(listId, itemId, noteId);
}
```

- [ ] **Step 2: Add notes functions to `lists.real.js`**

Add `writeBatch` to the existing Firestore import list at the top of the file (currently lines 1-18):

```js
import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  updateDoc,
  where,
  serverTimestamp,
  writeBatch,
} from "firebase/firestore";
```

Add the notes functions after the existing `subscribeToNotes`... no such function yet — add them right after the existing `updateItem` function (currently lines 122-127), before `markItemDone`:

```js
export function subscribeToNotes(listId, itemId, onNext, onError) {
  const db = getFirebaseDb();
  const notesQuery = query(
    collection(db, "lists", listId, "items", itemId, "notes"),
    orderBy("createdAt"),
  );

  return onSnapshot(
    notesQuery,
    (snapshot) => {
      const data = {};
      snapshot.forEach((d) => {
        data[d.id] = d.data();
      });
      onNext(data);
    },
    onError,
  );
}

export async function createNote(listId, itemId, noteText, uid, email) {
  await addDoc(
    collection(getFirebaseDb(), "lists", listId, "items", itemId, "notes"),
    {
      noteText,
      createdBy: uid,
      createdByEmail: email,
      createdAt: serverTimestamp(),
    },
  );
}

export async function deleteNote(listId, itemId, noteId) {
  await deleteDoc(
    doc(getFirebaseDb(), "lists", listId, "items", itemId, "notes", noteId),
  );
}
```

- [ ] **Step 3: Replace `deleteItem` in `lists.real.js` with an atomic cascade-delete**

Replace the existing `deleteItem` function (currently lines 143-145):

```js
export async function deleteItem(listId, itemId) {
  await deleteDoc(doc(getFirebaseDb(), "lists", listId, "items", itemId));
}
```

with:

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

- [ ] **Step 4: Run the existing test suite to confirm no regressions**

Run: `npm test`
Expected: PASS (these two files have no dedicated tests, but `ListsContext.test.jsx` and any e2e-adjacent unit tests must still pass since `lists.mock.js`'s existing exports are unchanged, only extended)

- [ ] **Step 5: Commit**

```bash
git add src/services/lists.mock.js src/services/lists.real.js
git commit -m "feat: add notes CRUD to the lists service layer; make item deletion cascade atomically"
```

---

### Task 4: `ListsContext` — notes subscription lifecycle and CRUD

**Files:**

- Modify: `src/contexts/ListsContext.jsx`
- Test: `src/contexts/ListsContext.test.jsx`

**Interfaces:**

- Consumes: `subscribeToNotes`, `createNote`, `deleteNote` from `../services/lists` (Task 3); `currentListId`, `user` (existing context state).
- Produces: context values `openNotesItemId`, `notes`, `loadingNotes`, `openNotes(itemId)`, `closeNotes()`, `addNote(text)`, `removeNote(noteId)`.

- [ ] **Step 1: Write the failing tests**

Add to `src/contexts/ListsContext.test.jsx`. First, extend the `vi.mock("../services/lists", ...)` factory (currently lines 23-38) to include the three new functions:

```js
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
}));
```

Add the import for the new mocks at the top alongside the existing ones (currently lines 5-15):

```js
import {
  createItem,
  createList,
  createNote,
  deleteList,
  deleteNote,
  findUserByEmail,
  hasItems,
  markItemDone,
  markItemUndone,
  shareList,
  subscribeToItems,
  subscribeToLists,
  subscribeToNotes,
} from "../services/lists";
```

Add a `beforeEach` reset for the new mocks and a `latestNotesOnNext`/`emitNotes` helper, next to the existing `latestItemsOnNext`/`emitItems` (currently lines 43-77):

```js
let latestNotesOnNext;

// inside the existing beforeEach, alongside the other .mockReset() calls:
subscribeToNotes.mockReset();
subscribeToNotes.mockImplementation((listId, itemId, onNext) => {
  latestNotesOnNext = onNext;
  return () => {};
});
createNote.mockReset();
deleteNote.mockReset();

function emitNotes(notes) {
  act(() => {
    latestNotesOnNext(notes);
  });
}
```

Add a probe component next to the existing probes (e.g. after `MarkUndoneProbe`, currently lines 154-161):

```js
function NotesProbe({ itemId }) {
  const {
    openNotes,
    closeNotes,
    addNote,
    removeNote,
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
      <span data-testid="openNotesItemId">{openNotesItemId ?? "null"}</span>
      <span data-testid="loadingNotes">{String(loadingNotes)}</span>
      <span data-testid="noteCount">
        {notes ? Object.keys(notes).length : "null"}
      </span>
    </div>
  );
}
```

Add a new `describe` block at the end of the file:

```js
describe("ListsContext notes", () => {
  it("opens notes for an item, subscribes, and reflects incoming notes", async () => {
    render(
      <ListsProvider>
        <CanDeleteListProbe listId="list-1" listName="Nákup" />
        <NotesProbe itemId="item-1" />
      </ListsProvider>,
    );
    emitLists({ "list-1": { listName: "Nákup" } });
    await userEvent.click(screen.getByText("select"));

    await userEvent.click(screen.getByText("open notes"));

    expect(screen.getByTestId("openNotesItemId")).toHaveTextContent("item-1");
    expect(subscribeToNotes).toHaveBeenCalledWith(
      "list-1",
      "item-1",
      expect.any(Function),
      expect.any(Function),
    );

    emitNotes({ "note-1": { noteText: "Skús eshop X" } });

    expect(screen.getByTestId("noteCount")).toHaveTextContent("1");
  });

  it("closeNotes clears the open item and notes", async () => {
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

    expect(screen.getByTestId("openNotesItemId")).toHaveTextContent("null");
    expect(screen.getByTestId("noteCount")).toHaveTextContent("null");
  });

  it("addNote calls the service layer with the current list, open item, uid, and email", async () => {
    render(
      <ListsProvider>
        <CanDeleteListProbe listId="list-1" listName="Nákup" />
        <NotesProbe itemId="item-1" />
      </ListsProvider>,
    );
    emitLists({ "list-1": { listName: "Nákup" } });
    await userEvent.click(screen.getByText("select"));
    await userEvent.click(screen.getByText("open notes"));

    await userEvent.click(screen.getByText("add note"));

    expect(createNote).toHaveBeenCalledWith(
      "list-1",
      "item-1",
      "Skús eshop X",
      "test-uid",
      "alice@example.com",
    );
  });

  it("removeNote calls the service layer with the current list, open item, and note id", async () => {
    render(
      <ListsProvider>
        <CanDeleteListProbe listId="list-1" listName="Nákup" />
        <NotesProbe itemId="item-1" />
      </ListsProvider>,
    );
    emitLists({ "list-1": { listName: "Nákup" } });
    await userEvent.click(screen.getByText("select"));
    await userEvent.click(screen.getByText("open notes"));

    await userEvent.click(screen.getByText("remove note"));

    expect(deleteNote).toHaveBeenCalledWith("list-1", "item-1", "note-1");
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/contexts/ListsContext.test.jsx -t "ListsContext notes"`
Expected: FAIL — `openNotes is not a function` (context doesn't expose it yet).

- [ ] **Step 3: Implement notes state in `ListsContext.jsx`**

Add the import for the three new service functions to the existing import block (currently lines 10-25):

```js
import {
  createItem as serviceCreateItem,
  createList as serviceCreateList,
  createNote as serviceCreateNote,
  deleteItem as serviceDeleteItem,
  deleteList as serviceDeleteList,
  deleteNote as serviceDeleteNote,
  findUserByEmail,
  hasItems,
  markItemDone as serviceMarkItemDone,
  markItemUndone as serviceMarkItemUndone,
  removeShare as serviceRemoveShare,
  shareList as serviceShareList,
  subscribeToItems,
  subscribeToLists,
  subscribeToNotes,
  updateItem as serviceUpdateItem,
  updateList as serviceUpdateList,
} from "../services/lists";
```

Add new state, next to the existing `items`/`loadingItems`/`itemsUnsubRef` declarations (currently lines 38-42):

```js
const [openNotesItemId, setOpenNotesItemId] = useState(null);
const [notes, setNotes] = useState(null);
const [loadingNotes, setLoadingNotes] = useState(false);

const notesUnsubRef = useRef(null);
```

Add `openNotes`/`closeNotes` as plain functions (not an effect keyed off state, since — unlike `currentListId` — there's no URL-driven reason for this to be an effect; it's a direct user action to open/close a modal), placed after the existing `markItemUndone` function (currently lines 174-176):

```js
const openNotes = (itemId) => {
  if (notesUnsubRef.current) {
    notesUnsubRef.current();
    notesUnsubRef.current = null;
  }
  setOpenNotesItemId(itemId);
  setLoadingNotes(true);
  notesUnsubRef.current = subscribeToNotes(
    currentListId,
    itemId,
    (data) => {
      setNotes(data);
      setLoadingNotes(false);
    },
    (err) => {
      setListsError(err.message);
      setLoadingNotes(false);
    },
  );
};

const closeNotes = () => {
  if (notesUnsubRef.current) {
    notesUnsubRef.current();
    notesUnsubRef.current = null;
  }
  setOpenNotesItemId(null);
  setNotes(null);
  setLoadingNotes(false);
};

const addNote = async (text) => {
  if (!currentListId || !openNotesItemId || !user) return;
  await serviceCreateNote(
    currentListId,
    openNotesItemId,
    text,
    user.uid,
    user.email,
  );
};

const removeNote = async (noteId) => {
  if (!currentListId || !openNotesItemId) return;
  await serviceDeleteNote(currentListId, openNotesItemId, noteId);
};
```

Unsubscribe on unmount by extending the existing top-level cleanup — add a new `useEffect` right after the `currentListId`/`items` effect (currently ending at line 101), so a component unmount while notes are open doesn't leak the listener:

```js
useEffect(
  () => () => {
    if (notesUnsubRef.current) {
      notesUnsubRef.current();
      notesUnsubRef.current = null;
    }
  },
  [],
);
```

Add the six new values to the `value` object (currently lines 193-215):

```js
const value = {
  lists,
  loadingLists,
  currentListId,
  currentListName,
  items,
  loadingItems,
  listsError,
  selectList,
  createList,
  updateList,
  findListBySlug,
  deleteList,
  canDeleteList,
  createItem,
  updateItem,
  deleteItem,
  markItemDone,
  markItemUndone,
  shareList,
  removeShare,
  clearListsError,
  openNotesItemId,
  notes,
  loadingNotes,
  openNotes,
  closeNotes,
  addNote,
  removeNote,
};
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/contexts/ListsContext.test.jsx`
Expected: PASS (all tests, including the four new ones and every pre-existing one)

- [ ] **Step 5: Commit**

```bash
git add src/contexts/ListsContext.jsx src/contexts/ListsContext.test.jsx
git commit -m "feat: add notes subscription lifecycle and CRUD to ListsContext"
```

---

### Task 5: Discussion icon on `ListRow`

**Files:**

- Modify: `src/components/ui/icons.jsx`
- Modify: `src/components/lists/ListRow.jsx`
- Modify: `src/locales/sk.json`
- Modify: `src/locales/en.json`
- Test: `src/components/lists/ListRow.test.jsx`

**Interfaces:**

- Consumes: `IconButton` (existing), a new `onOpenNotes` prop (function, no args — pre-bound by the caller, following the same pattern as `markdone`/`onDelete` which are pre-bound to the item id by `ListOfItems`).
- Produces: a discussion `IconButton` visible whenever `itemKey` is set, calling `onOpenNotes()` on click. `ListOfItems.jsx` is NOT modified in this task — that prop-threading happens in Task 7 alongside the page wiring, since `ListRow.test.jsx` can exercise the button in isolation first.

- [ ] **Step 1: Add the i18n key to both locale files**

In `src/locales/sk.json`, add after the `"item.historyToggle"` line (currently line 33):

```json
  "item.discussionToggle": "diskusia k položke",
```

In `src/locales/en.json`, add after the `"item.historyToggle"` line (currently line 33):

```json
  "item.discussionToggle": "item discussion",
```

- [ ] **Step 2: Write the failing test**

Add to `src/components/lists/ListRow.test.jsx`, as a new `describe` block at the end of the file:

```js
describe("ListRow discussion icon", () => {
  it("renders the discussion icon and calls onOpenNotes when clicked", async () => {
    const onOpenNotes = vi.fn();
    render(
      <ThemeProvider theme={theme}>
        <ListRow
          itemKey="item-1"
          content="Mlieko"
          done={false}
          clicked={vi.fn()}
          markdone={vi.fn()}
          onDelete={vi.fn()}
          onOpenNotes={onOpenNotes}
        />
      </ThemeProvider>,
    );

    const button = screen.getByRole("button", { name: "diskusia k položke" });
    expect(button).toBeInTheDocument();

    await userEvent.click(button);

    expect(onOpenNotes).toHaveBeenCalledTimes(1);
  });

  it("does not render the discussion icon when itemKey is not set", () => {
    render(
      <ThemeProvider theme={theme}>
        <ListRow content="Mlieko" done={false} onOpenNotes={vi.fn()} />
      </ThemeProvider>,
    );

    expect(
      screen.queryByRole("button", { name: "diskusia k položke" }),
    ).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `npx vitest run src/components/lists/ListRow.test.jsx -t "ListRow discussion icon"`
Expected: FAIL — no button with name "diskusia k položke" found.

- [ ] **Step 4: Add `DiscussionIcon` to `icons.jsx`**

Add after the existing `HistoryIcon` function (currently lines 173-183):

```jsx
export function DiscussionIcon(props) {
  return (
    <svg {...base} {...props}>
      <path
        d="M4 5.5h12a1 1 0 011 1V13a1 1 0 01-1 1H8l-3.5 3V14H4a1 1 0 01-1-1V6.5a1 1 0 011-1z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}
```

- [ ] **Step 5: Wire the icon into `ListRow.jsx`**

Add `DiscussionIcon` to the existing icon import (currently line 9):

```js
import {
  DeleteIcon,
  DiscussionIcon,
  HistoryIcon,
  MoveToCategoryIcon,
} from "../ui/icons";
```

Add `onOpenNotes` to the component's props (currently lines 76-90):

```js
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
  canReassignCategory,
  categoryNames,
  onReassignCategory,
  onOpenNotes,
}) {
```

Add the button inside `.row-actions`, after the history-toggle button and before the delete button (currently lines 180-193):

```jsx
{
  itemKey ? (
    <div className="row-actions">
      {canReassignCategory && (
        <IconButton
          icon={MoveToCategoryIcon}
          altName={t("catalog.moveItem")}
          clicked={startReassign}
        />
      )}
      {showHistoryToggle && (
        <IconButton
          icon={HistoryIcon}
          altName={t("item.historyToggle")}
          clicked={() => setShowHistory((prev) => !prev)}
        />
      )}
      <IconButton
        icon={DiscussionIcon}
        altName={t("item.discussionToggle")}
        clicked={onOpenNotes}
      />
      {canEditOrDelete && (
        <IconButton
          icon={DeleteIcon}
          altName={t("item.delete")}
          clicked={() => onDelete(itemKey)}
        />
      )}
    </div>
  ) : null;
}
```

- [ ] **Step 6: Run the test to verify it passes**

Run: `npx vitest run src/components/lists/ListRow.test.jsx`
Expected: PASS (all tests, including the two new ones)

- [ ] **Step 7: Run the full locale parity test**

Run: `npx vitest run src/locales/locales.test.js`
Expected: PASS

- [ ] **Step 8: Commit**

```bash
git add src/components/ui/icons.jsx src/components/lists/ListRow.jsx src/components/lists/ListRow.test.jsx src/locales/sk.json src/locales/en.json
git commit -m "feat: add discussion icon to list item rows"
```

---

### Task 6: `NotesModal` component

**Files:**

- Create: `src/components/modals/NotesModal.jsx`
- Test: `src/components/modals/NotesModal.test.jsx`
- Modify: `src/locales/sk.json`
- Modify: `src/locales/en.json`

**Interfaces:**

- Consumes: `Modal`, `Button`, `DeleteModal` (existing, from `../ui/Modal`, `../ui/Button`, `./DeleteModal`), `IconButton` + `DeleteIcon` (from `../ui/IconButton`, `../ui/icons`), `formatRelativeTime` (from `../../utils/formatRelativeTime`).
- Produces: `NotesModal` component with props `itemText` (string), `notes` (object keyed by id, each `{noteText, createdBy, createdByEmail, createdAt}` — `createdAt` may be a Firestore `Timestamp`-like object with `.toMillis()` in production or a plain number in the mock/tests; see Step 4 handling), `loadingNotes` (bool), `currentUserId` (string), `isListOwner` (bool), `onAddNote(text)`, `onDeleteNote(noteId)`, `onClose()`.

- [ ] **Step 1: Add i18n keys to both locale files**

In `src/locales/sk.json`, add a new `notes.*` block after the `"share.*"` block (currently ending at line 90, before `"userMenu.logout"`):

```json
  "notes.title": "Diskusia: {{itemText}}",
  "notes.empty": "Zatiaľ žiadne poznámky",
  "notes.placeholder": "Napíšte poznámku...",
  "notes.submit": "Pridať poznámku",
  "notes.delete": "zmazať poznámku",
```

In `src/locales/en.json`, add the matching block in the same position:

```json
  "notes.title": "Discussion: {{itemText}}",
  "notes.empty": "No notes yet",
  "notes.placeholder": "Write a note...",
  "notes.submit": "Add note",
  "notes.delete": "delete note",
```

- [ ] **Step 2: Write the failing tests**

Create `src/components/modals/NotesModal.test.jsx`:

```jsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../../i18n";
import theme from "../../theme";
import NotesModal from "./NotesModal";

function renderModal(props = {}) {
  const onAddNote = vi.fn().mockResolvedValue();
  const onDeleteNote = vi.fn().mockResolvedValue();
  const onClose = vi.fn();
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
        {...props}
      />
    </ThemeProvider>,
  );
  return { onAddNote, onDeleteNote, onClose };
}

describe("NotesModal", () => {
  it("shows the translated title interpolated with the item text, and the empty state", () => {
    renderModal();

    expect(screen.getByText("Diskusia: Mlieko")).toBeInTheDocument();
    expect(screen.getByText("Zatiaľ žiadne poznámky")).toBeInTheDocument();
  });

  it("renders each note's text and author email", () => {
    renderModal({
      notes: {
        "note-1": {
          noteText: "Skús eshop X",
          createdBy: "bob-uid",
          createdByEmail: "bob@example.com",
          createdAt: 1000,
        },
      },
    });

    expect(screen.getByText("Skús eshop X")).toBeInTheDocument();
    expect(screen.getByText(/bob@example.com/)).toBeInTheDocument();
  });

  it("submits the typed note text via onAddNote and clears the field", async () => {
    const { onAddNote } = renderModal();

    await userEvent.type(
      screen.getByPlaceholderText("Napíšte poznámku..."),
      "Nová poznámka",
    );
    await userEvent.click(screen.getByText("Pridať poznámku"));

    expect(onAddNote).toHaveBeenCalledWith("Nová poznámka");
    expect(screen.getByPlaceholderText("Napíšte poznámku...")).toHaveValue("");
  });

  it("shows a delete button for the current user's own note", () => {
    renderModal({
      currentUserId: "alice-uid",
      notes: {
        "note-1": {
          noteText: "Moja poznámka",
          createdBy: "alice-uid",
          createdByEmail: "alice@example.com",
          createdAt: 1000,
        },
      },
    });

    expect(
      screen.getByRole("button", { name: "zmazať poznámku" }),
    ).toBeInTheDocument();
  });

  it("shows a delete button for the list owner on someone else's note", () => {
    renderModal({
      currentUserId: "alice-uid",
      isListOwner: true,
      notes: {
        "note-1": {
          noteText: "Bobova poznámka",
          createdBy: "bob-uid",
          createdByEmail: "bob@example.com",
          createdAt: 1000,
        },
      },
    });

    expect(
      screen.getByRole("button", { name: "zmazať poznámku" }),
    ).toBeInTheDocument();
  });

  it("hides the delete button for a non-owner viewing someone else's note", () => {
    renderModal({
      currentUserId: "alice-uid",
      isListOwner: false,
      notes: {
        "note-1": {
          noteText: "Bobova poznámka",
          createdBy: "bob-uid",
          createdByEmail: "bob@example.com",
          createdAt: 1000,
        },
      },
    });

    expect(
      screen.queryByRole("button", { name: "zmazať poznámku" }),
    ).not.toBeInTheDocument();
  });

  it("calls onDeleteNote with the note id when its delete button is clicked", async () => {
    const { onDeleteNote } = renderModal({
      currentUserId: "alice-uid",
      notes: {
        "note-1": {
          noteText: "Moja poznámka",
          createdBy: "alice-uid",
          createdByEmail: "alice@example.com",
          createdAt: 1000,
        },
      },
    });

    await userEvent.click(
      screen.getByRole("button", { name: "zmazať poznámku" }),
    );

    expect(onDeleteNote).toHaveBeenCalledWith("note-1");
  });

  it("calls onClose when the close button is clicked", async () => {
    const { onClose } = renderModal();

    await userEvent.click(screen.getByText("Zatvoriť"));

    expect(onClose).toHaveBeenCalled();
  });
});
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `npx vitest run src/components/modals/NotesModal.test.jsx`
Expected: FAIL — `Cannot find module './NotesModal'`

- [ ] **Step 4: Implement `NotesModal.jsx`**

Create `src/components/modals/NotesModal.jsx`:

```jsx
import React, { useState } from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import Button from "../ui/Button";
import Modal from "../ui/Modal";
import IconButton from "../ui/IconButton";
import { DeleteIcon } from "../ui/icons";
import formatRelativeTime from "../../utils/formatRelativeTime";

const Title = styled.h3`
  font-family: ${(props) => props.theme.font.display};
  margin: 0 0 16px;
  font-size: 1.05rem;
  color: ${(props) => props.theme.colors.text};
`;

const NoteList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-bottom: 16px;
`;

const EmptyMessage = styled.p`
  color: ${(props) => props.theme.colors.textMuted};
  font-size: 0.9rem;
  margin: 0 0 16px;
`;

const NoteRow = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 8px;
  padding: 8px 0;
  border-bottom: 1px solid ${(props) => props.theme.colors.border};
`;

const NoteBody = styled.div`
  min-width: 0;
`;

const NoteText = styled.p`
  margin: 0 0 4px;
  color: ${(props) => props.theme.colors.text};
  font-size: 0.92rem;
  overflow-wrap: break-word;
`;

const NoteMeta = styled.p`
  margin: 0;
  color: ${(props) => props.theme.colors.textMuted};
  font-size: 0.78rem;
`;

const NoteTextarea = styled.textarea`
  width: 100%;
  box-sizing: border-box;
  min-height: 70px;
  outline: none;
  resize: vertical;
  font: inherit;
  font-size: 1rem;
  color: ${(props) => props.theme.colors.text};
  background: ${(props) => props.theme.colors.bg};
  border: 1px solid ${(props) => props.theme.colors.border};
  border-radius: ${(props) => props.theme.radius.sm};
  padding: 8px 10px;
  margin-bottom: 10px;

  &:focus {
    border-color: ${(props) => props.theme.colors.ink};
  }
`;

const ButtonRow = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
`;

function noteTimestampMs(createdAt) {
  if (createdAt && typeof createdAt.toMillis === "function") {
    return createdAt.toMillis();
  }
  return createdAt;
}

function NotesModal({
  itemText,
  notes,
  loadingNotes,
  currentUserId,
  isListOwner,
  onAddNote,
  onDeleteNote,
  onClose,
}) {
  const { t, i18n } = useTranslation();
  const [text, setText] = useState("");

  const entries = notes
    ? Object.entries(notes).sort(
        (a, b) =>
          noteTimestampMs(a[1].createdAt) - noteTimestampMs(b[1].createdAt),
      )
    : [];

  const handleSubmit = async () => {
    if (!text.trim()) return;
    await onAddNote(text.trim());
    setText("");
  };

  return (
    <Modal onClose={onClose}>
      <Title>{t("notes.title", { itemText })}</Title>

      {!loadingNotes && entries.length === 0 && (
        <EmptyMessage>{t("notes.empty")}</EmptyMessage>
      )}

      {entries.length > 0 && (
        <NoteList>
          {entries.map(([id, note]) => {
            const canDelete = note.createdBy === currentUserId || isListOwner;
            return (
              <NoteRow key={id}>
                <NoteBody>
                  <NoteText>{note.noteText}</NoteText>
                  <NoteMeta>
                    {note.createdByEmail}
                    {" – "}
                    {formatRelativeTime(
                      noteTimestampMs(note.createdAt),
                      i18n.language,
                    )}
                  </NoteMeta>
                </NoteBody>
                {canDelete && (
                  <IconButton
                    icon={DeleteIcon}
                    altName={t("notes.delete")}
                    clicked={() => onDeleteNote(id)}
                  />
                )}
              </NoteRow>
            );
          })}
        </NoteList>
      )}

      <NoteTextarea
        placeholder={t("notes.placeholder")}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />

      <ButtonRow>
        <Button visible clicked={handleSubmit}>
          {t("notes.submit")}
        </Button>
        <Button visible btnType="ghost" clicked={onClose}>
          {t("common.close")}
        </Button>
      </ButtonRow>
    </Modal>
  );
}

export default NotesModal;
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npx vitest run src/components/modals/NotesModal.test.jsx`
Expected: PASS (all 8 tests)

- [ ] **Step 6: Run the locale parity test**

Run: `npx vitest run src/locales/locales.test.js`
Expected: PASS

- [ ] **Step 7: Commit**

```bash
git add src/components/modals/NotesModal.jsx src/components/modals/NotesModal.test.jsx src/locales/sk.json src/locales/en.json
git commit -m "feat: add NotesModal component"
```

---

### Task 7: Wire notes into `ListOfItems`, `ListRow` callers, and `ListDetailsPage`

**Files:**

- Modify: `src/components/lists/ListOfItems.jsx`
- Modify: `src/pages/ListDetailsPage.jsx`
- Test: `src/pages/ListDetailsPage.test.jsx`

**Interfaces:**

- Consumes: `onOpenNotes` prop on `ListRow` (Task 5); `openNotesItemId`, `notes`, `loadingNotes`, `openNotes`, `closeNotes`, `addNote`, `removeNote` from `useLists()` (Task 4); `NotesModal` (Task 6).
- Produces: `ListOfItems` gains an `onOpenNotes(itemId)` prop, passed through to each `ListRow`. `ListDetailsPage` renders `NotesModal` when `openNotesItemId` is set.

- [ ] **Step 1: Thread `onOpenNotes` through `ListOfItems.jsx`**

Add `onOpenNotes` to the component's destructured props (currently lines 98-119, after `onOpenCatalogPicker`):

```js
function ListOfItems({
  loadingListItems,
  currentListName,
  listItems,
  categories = [],
  categorySuggestionNames = [],
  currentUserId,
  isListOwner,
  isSharedList = false,
  onReassignItemCategory,
  clicked,
  markdone,
  onDelete,
  isDeleteModalVisible,
  listItemDeletingKey,
  confirmDelete,
  cancelDelete,
  isCreateListItemButtonHidden,
  onCreateButtonClick,
  isListModalVisible,
  onOpenCatalogPicker,
  onOpenNotes,
}) {
```

Pass it to `ListRow` inside `renderGroups` (currently lines 204-221), pre-binding the item id the same way `clicked` and `onReassignCategory` already are:

```jsx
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
  canReassignCategory={canEditOrDelete}
  categoryNames={categorySuggestionNames}
  onReassignCategory={(newCategoryName) =>
    onReassignItemCategory(id, item.listItemText, newCategoryName)
  }
  onOpenNotes={() => onOpenNotes(id)}
/>
```

- [ ] **Step 2: Write the failing test**

`ListDetailsPage.test.jsx` already defines a `baseLists` object (used as `...baseLists` in every test's `useLists.mockReturnValue(...)` call) and a `renderAt(path)` helper that wraps `ListDetailsPage` in a `MemoryRouter` at `/list-editor/:userId/:listSlug`. Extend `baseLists` with the six new context fields, so every existing test in the file — which all spread `...baseLists` — picks them up automatically:

```js
const baseLists = {
  lists: {},
  loadingLists: false,
  items: null,
  loadingItems: false,
  listsError: null,
  selectList: vi.fn(),
  findListBySlug: findListBySlugFor({}),
  updateList: vi.fn(),
  deleteList: vi.fn(),
  canDeleteList: vi.fn(() => true),
  createItem: vi.fn(),
  updateItem: vi.fn(),
  deleteItem: vi.fn(),
  markItemDone: vi.fn(),
  markItemUndone: vi.fn(),
  shareList: vi.fn(),
  removeShare: vi.fn(),
  clearListsError: vi.fn(),
  openNotesItemId: null,
  notes: null,
  loadingNotes: false,
  openNotes: vi.fn(),
  closeNotes: vi.fn(),
  addNote: vi.fn(),
  removeNote: vi.fn(),
};
```

Add a new `describe` block at the end of the file, following the exact `useAuth`/`useLists`/`useCatalog`/`useNavigate` mocking and `renderAt` pattern the existing `"ListDetailsPage valid list"` tests use:

```jsx
describe("ListDetailsPage notes modal", () => {
  const LIST = {
    listName: "Nákup",
    ownerId: "user-1",
    listSlug: "nakup",
    members: ["user-1"],
  };

  it("opens notes for the clicked item's discussion icon", async () => {
    const openNotes = vi.fn();
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: LIST },
      items: { item1: { listItemText: "Mlieko", listItemDone: false } },
      findListBySlug: findListBySlugFor({ list1: LIST }),
      openNotes,
    });
    useCatalog.mockReturnValue(baseCatalog);
    useNavigate.mockReturnValue(vi.fn());

    renderAt("/list-editor/user-1/nakup");

    await userEvent.click(
      screen.getByRole("button", { name: "diskusia k položke" }),
    );

    expect(openNotes).toHaveBeenCalledWith("item1");
  });

  it("renders NotesModal with the open item's text when openNotesItemId is set, and closes it via closeNotes", async () => {
    const closeNotes = vi.fn();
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
      closeNotes,
    });
    useCatalog.mockReturnValue(baseCatalog);
    useNavigate.mockReturnValue(vi.fn());

    renderAt("/list-editor/user-1/nakup");

    expect(screen.getByText("Diskusia: Mlieko")).toBeInTheDocument();

    await userEvent.click(screen.getByText("Zatvoriť"));

    expect(closeNotes).toHaveBeenCalled();
  });

  it("does not render NotesModal when openNotesItemId is null", () => {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: LIST },
      items: { item1: { listItemText: "Mlieko", listItemDone: false } },
      findListBySlug: findListBySlugFor({ list1: LIST }),
    });
    useCatalog.mockReturnValue(baseCatalog);
    useNavigate.mockReturnValue(vi.fn());

    renderAt("/list-editor/user-1/nakup");

    expect(screen.queryByText(/^Diskusia:/)).not.toBeInTheDocument();
  });
});
```

Note: the "renders NotesModal..." test above will match two elements with the "Zatvoriť" text once `NotesModal` is wired in (`ListDetailsPage`'s own header has no close button, but `NotesModal` and the always-mounted `ListOfItems`'s `DeleteModal`/other conditionally-rendered modals could each contribute one if visible — in this specific test only `NotesModal` is open, so exactly one "Zatvoriť" button exists; `screen.getByText` will correctly find the single match).

- [ ] **Step 3: Run the test to verify it fails**

Run: `npx vitest run src/pages/ListDetailsPage.test.jsx -t "ListDetailsPage notes modal"`
Expected: FAIL — no button named "diskusia k položke" / `NotesModal` not rendered.

- [ ] **Step 4: Wire notes into `ListDetailsPage.jsx`**

Add the six new context values to the `useLists()` destructure (currently lines 75-94):

```js
const {
  lists,
  loadingLists,
  items,
  loadingItems,
  listsError,
  selectList,
  findListBySlug,
  updateList,
  deleteList,
  canDeleteList,
  createItem,
  updateItem,
  deleteItem,
  markItemDone,
  markItemUndone,
  shareList,
  removeShare,
  clearListsError,
  openNotesItemId,
  notes,
  loadingNotes,
  openNotes,
  closeNotes,
  addNote,
  removeNote,
} = useLists();
```

Add the `NotesModal` import next to the other modal imports (currently lines 11-16):

```js
import NotesModal from "../components/modals/NotesModal";
```

Pass `onOpenNotes` to `ListOfItems` (currently lines 548-575), alongside the existing `onOpenCatalogPicker`:

```jsx
<ListOfItems
  currentListName={list.listName}
  listItems={items}
  categories={categories}
  categorySuggestionNames={categorySuggestionNames}
  currentUserId={user.uid}
  isListOwner={isCurrentListOwner}
  isSharedList={list.members.length > 1}
  onReassignItemCategory={handleReassignItemCategory}
  loadingListItems={loadingItems}
  clicked={listItemClickHandler}
  markdone={listItemMarkDoneClickHandler}
  onDelete={listItemDeleteClickHandler}
  isDeleteModalVisible={!!deletingItemId}
  listItemDeletingKey={deletingItemId}
  confirmDelete={listItemDeleteConfirmedHandler}
  cancelDelete={listItemDeleteCanceledHandler}
  onCreateButtonClick={() => {
    setIsCreatingListItem(true);
    setDeletingItemId(null);
    setLocalError(null);
  }}
  isCreateListItemButtonHidden={
    isCreatingListItem || isUpdating || !!deletingItemId
  }
  isListModalVisible={isListModalVisible}
  onOpenCatalogPicker={handleOpenCatalogPicker}
  onOpenNotes={openNotes}
/>
```

Render `NotesModal` at the end of the JSX tree, after the `CatalogManageModal` block (currently lines 601-622), guarded by `openNotesItemId`:

```jsx
{
  openNotesItemId && (
    <NotesModal
      itemText={items[openNotesItemId]?.listItemText ?? ""}
      notes={notes}
      loadingNotes={loadingNotes}
      currentUserId={user.uid}
      isListOwner={isCurrentListOwner}
      onAddNote={addNote}
      onDeleteNote={removeNote}
      onClose={closeNotes}
    />
  );
}
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `npx vitest run src/pages/ListDetailsPage.test.jsx`
Expected: PASS (all tests, including the new one)

- [ ] **Step 6: Run the full unit/component test suite**

Run: `npm test`
Expected: PASS

- [ ] **Step 7: Run lint**

Run: `npm run lint`
Expected: no errors. Fix any airbnb/prettier issues surfaced (e.g. prop ordering, missing `key`) before proceeding.

- [ ] **Step 8: Commit**

```bash
git add src/components/lists/ListOfItems.jsx src/pages/ListDetailsPage.jsx src/pages/ListDetailsPage.test.jsx
git commit -m "feat: wire the notes modal into ListDetailsPage"
```

---

### Task 8: End-to-end coverage

**Files:**

- Create: `e2e/item-notes.spec.js`

**Interfaces:**

- Consumes: `login`, `ALICE`, `BOB` from `e2e/helpers.js` (existing); the seeded mock-mode "Nákup" list shared between Alice and Bob, containing an item "Chlieb" (existing seed data in `mockStore.js`, unmodified by this plan).

- [ ] **Step 1: Write the e2e spec**

Create `e2e/item-notes.spec.js`:

```js
// e2e/item-notes.spec.js
import { test, expect } from "@playwright/test";
import { ALICE, BOB, login, openNav } from "./helpers.js";

test.describe("item notes", () => {
  test("a shared member adds a note, the author sees and deletes it, and a non-author/non-owner member cannot delete someone else's note", async ({
    page,
  }) => {
    await login(page, BOB);
    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    const chliebRow = page.locator("text=Chlieb").locator("xpath=../..");
    await chliebRow.getByRole("button", { name: "diskusia k položke" }).click();

    await expect(page.getByText("Zatiaľ žiadne poznámky")).toBeVisible();

    await page.getByPlaceholder("Napíšte poznámku...").fill("Skús eshop X");
    await page.getByText("Pridať poznámku").click();

    await expect(page.getByText("Skús eshop X")).toBeVisible();
    await expect(page.getByText(/bob@example.com/)).toBeVisible();

    // Bob authored this note, so he can delete it himself.
    await expect(
      page.getByRole("button", { name: "zmazať poznámku" }),
    ).toBeVisible();

    await page.getByText("Zatvoriť").click();

    // Switch to Alice (list owner) and confirm she sees Bob's note and can
    // also delete it (owner override), without deleting it yet.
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

    const chliebRowAsAlice = page.locator("text=Chlieb").locator("xpath=../..");
    await chliebRowAsAlice
      .getByRole("button", { name: "diskusia k položke" })
      .click();

    await expect(page.getByText("Skús eshop X")).toBeVisible();
    await page.getByRole("button", { name: "zmazať poznámku" }).click();

    await expect(page.getByText("Zatiaľ žiadne poznámky")).toBeVisible();
  });

  test("deleting an item removes its notes too", async ({ page }) => {
    await login(page, BOB);
    await page.click("text=Nákup");
    await page.waitForSelector("text=Vajcia");

    const vajciaRow = page.locator("text=Vajcia").locator("xpath=../..");
    await vajciaRow.getByRole("button", { name: "diskusia k položke" }).click();
    await page.getByPlaceholder("Napíšte poznámku...").fill("Bio vajcia");
    await page.getByText("Pridať poznámku").click();
    await expect(page.getByText("Bio vajcia")).toBeVisible();
    await page.getByText("Zatvoriť").click();

    await vajciaRow.getByRole("button", { name: "delete list item" }).click();
    await page.getByRole("button", { name: "Zmazať", exact: true }).click();
    await expect(page.getByText(/do katalógu\?/)).toBeVisible();
    await page.getByRole("button", { name: "Preskočiť" }).click();

    await expect(page.getByText("Vajcia")).toHaveCount(0);
    // Re-add an item with the same text to confirm no orphaned note carries
    // over onto a fresh item sharing the same display text.
    await page
      .getByRole("button", { name: "Pridať novú položku do zoznamu" })
      .click();
    await page.fill("textarea", "Vajcia");
    await page.click('button:has-text("Pridať")');
    await expect(page.getByText(/do katalógu\?/)).toBeVisible();
    await page.getByRole("button", { name: "Preskočiť" }).click();

    const newVajciaRow = page.locator("text=Vajcia").locator("xpath=../..");
    await newVajciaRow
      .getByRole("button", { name: "diskusia k položke" })
      .click();
    await expect(page.getByText("Zatiaľ žiadne poznámky")).toBeVisible();
  });
});
```

- [ ] **Step 2: Run the e2e spec**

Run: `npx playwright test e2e/item-notes.spec.js`
Expected: PASS (2 tests). If Playwright isn't installed/configured in this environment, run `npm run test:e2e -- e2e/item-notes.spec.js` instead, which starts `dev:mock` automatically per `playwright.config.js`.

- [ ] **Step 3: Commit**

```bash
git add e2e/item-notes.spec.js
git commit -m "test: add e2e coverage for item notes"
```

---

### Task 9: Documentation and version bump

**Files:**

- Modify: `CLAUDE.md`
- Modify: `package.json`

**Interfaces:**

- None — this task only updates docs and the version field; no code interfaces change.

- [ ] **Step 1: Document the notes subcollection in `CLAUDE.md`**

In the "Firestore data model" section (`CLAUDE.md:51-74`), replace:

```
lists/{listId}/items/{itemId}
  listItemText: string
  listItemDone: boolean
  createdAt: Timestamp
  createdBy: string (uid)        ← who added the item; only they or the list owner may edit/delete it
  doneBy: { uid, email, at }[]   ← appended each time the item is marked done
  undoneBy: { uid, email, at }[] ← appended each time the item is marked undone

users/{uid}
  email: string
```

with:

```
lists/{listId}/items/{itemId}
  listItemText: string
  listItemDone: boolean
  createdAt: Timestamp
  createdBy: string (uid)        ← who added the item; only they or the list owner may edit/delete it
  doneBy: { uid, email, at }[]   ← appended each time the item is marked done
  undoneBy: { uid, email, at }[] ← appended each time the item is marked undone

lists/{listId}/items/{itemId}/notes/{noteId}
  noteText: string
  createdBy: string (uid)        ← authoritative identifier for permission checks
  createdByEmail: string         ← denormalized, display-only
  createdAt: Timestamp

users/{uid}
  email: string
```

Then replace the "Security rules" line directly below it:

```
Security rules: any `members` uid can read and toggle-done items; only the `ownerId` or the item's `createdBy` uid may edit or delete an item; only the `ownerId` can modify `sharedWith`/`members` or delete the list.
```

with:

```
Security rules: any `members` uid can read and toggle-done items; only the `ownerId` or the item's `createdBy` uid may edit or delete an item; only the `ownerId` can modify `sharedWith`/`members` or delete the list. Notes follow the same member/owner/author split: any member can read and create a note (as its own author), and either the note's author or the list owner may delete it; notes are immutable (no update rule) and are removed atomically alongside their item on item deletion.
```

- [ ] **Step 2: Bump the version**

In `package.json`, change:

```json
  "version": "0.19.13",
```

to:

```json
  "version": "0.20.0",
```

(Minor bump — matches the convention for shipped features, e.g. the `0.19.0`/`0.18.0`/`0.17.0` bumps in git history, as opposed to patch bumps used for fixes.)

- [ ] **Step 3: Run the full test suite and lint one final time**

Run: `npm test && npm run lint`
Expected: PASS, no errors.

- [ ] **Step 4: Commit**

```bash
git add CLAUDE.md package.json
git commit -m "docs: document item notes in CLAUDE.md; bump version to 0.20.0"
```
