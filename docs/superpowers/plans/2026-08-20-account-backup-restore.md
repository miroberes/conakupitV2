# Account backup & restore Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a user download a JSON backup of their own owned lists/items/categories from the Profile page, and restore that file back into their account as brand-new, independent lists.

**Architecture:** Two new pure functions in `src/utils/accountBackup.js` shape/validate the backup JSON (no I/O). A new `createListWithItems` service function (real + mock, modeled on the existing `acceptListSend`) does the actual Firestore/mock-store write, wrapped by a new `ListsContext.restoreList`. A new `BackupCard` component in `ProfilePage.jsx` orchestrates export (read already-loaded context state → build payload → trigger a Blob download) and restore (parse file → resolve categories via the existing `resolveOwnCategoryId` → compute collision-safe slugs via the existing `slugify`/`hasSlugCollision` → call `restoreList` once per list).

**Tech Stack:** React 18, styled-components, react-i18next, Vitest + Testing Library, Playwright.

## Global Constraints

- All new UI copy is Slovak in `sk.json`, mirrored in `en.json` — `locales.test.js` fails the build if the key sets ever diverge, so always add a key to both files in the same step.
- Design tokens (spacing, colors, radius) come only from `theme.js` via `props.theme...` — never hardcode a CSS value in a new styled-component.
- `react/prop-types` is disabled in this repo's ESLint config (`eslint.config.mjs:53`) — do not add PropTypes to new components; none of the existing page-level components use them.
- This repo's ESLint config (`eslint.config.mjs`) is `@eslint/js` recommended + react/react-hooks/jsx-a11y/import-x + prettier, **not** airbnb — there is no `no-restricted-syntax` or `no-await-in-loop` rule active, so plain `for` loops with `await` inside need no disable comments (mirrors `ListEditorPage.jsx`'s `acceptSendHandler`, which also has none).
- No `firestore.rules` changes: a user writing their own `lists`/`items`/`catalogCategories` docs is already permitted.
- Every task that adds behavior ends with its own test(s) — no deferring tests to a later task.
- Bump `package.json`'s `"version"` in this PR (final task) — standing project practice.

---

## Task 1: `createListWithItems` service function (mock store, mock/real service, re-export)

**Files:**
- Modify: `src/services/mockStore.js` (append after `acceptListSend`, currently ending at line 958)
- Modify: `src/services/mockStore.test.js` (append a new `describe` block)
- Modify: `src/services/lists.mock.js`
- Modify: `src/services/lists.real.js` (add `setDoc` import; add the function)
- Modify: `src/services/lists.real.test.js` (broaden the shared `firebase/firestore` mock; append a new `describe` block)
- Modify: `src/services/lists.js` (re-export)

**Interfaces:**
- Produces: `createListWithItems(uid, listName, listSlug, items)` where `items` is `Array<{ text: string, categoryId: string|null, done: boolean }>`. Returns (real/mock) the new list's id. Exported from `src/services/lists.js`, consumed by Task 2's `ListsContext.restoreList`.

Note on divergence from the design spec's literal code sample: the spec's snippet for `lists.real.js` batches the list-doc `set` and every item `set` into a single `writeBatch`. That's unsafe under this repo's actual security rules — the items' `create` rule calls `isMember()`, which does a `get()` on the parent list doc (`firestore.rules:33-35`), and Firestore's rule evaluation for `get()` only sees already-committed state, never other writes pending in the same batch. `listSends.real.js`'s `acceptListSend` (lines 69-112) already hit this and documents it: it creates the list via a standalone `setDoc` first, *then* batches the items separately. This task follows that same two-phase precedent instead of the spec's single-batch snippet.

- [ ] **Step 1: Write the failing test for the mock store function**

Append to `src/services/mockStore.test.js` (it already imports `* as store from "./mockStore"` and resets via `store.resetStore()` in a `beforeEach` — follow whatever exact import/reset pattern the top of that file uses, matching the neighboring `acceptListSend` tests around line 1118):

```js
describe("createListWithItems", () => {
  it("creates a new independent list with all items batched, preserving each item's done state and omitting categoryId when uncategorized", () => {
    const alice = store.findUserByEmail("alice@example.com");

    let aliceLists;
    store.subscribeToLists(alice.uid, (data) => {
      aliceLists = data;
    });

    const listId = store.createListWithItems(
      alice.uid,
      "Obnovené",
      "obnovene",
      [
        { text: "Mlieko", categoryId: "cat-1", done: true },
        { text: "Chlieb", categoryId: null, done: false },
      ],
    );

    expect(aliceLists[listId]).toMatchObject({
      listName: "Obnovené",
      listSlug: "obnovene",
      ownerId: alice.uid,
      members: [alice.uid],
    });

    let items;
    store.subscribeToItems(listId, (data) => {
      items = data;
    });
    const values = Object.values(items);
    expect(values).toHaveLength(2);
    expect(values[0]).toMatchObject({
      listItemText: "Mlieko",
      listItemDone: true,
      createdBy: alice.uid,
      categoryId: "cat-1",
    });
    expect(values[1]).toMatchObject({
      listItemText: "Chlieb",
      listItemDone: false,
      createdBy: alice.uid,
    });
    expect(values[1].categoryId).toBeUndefined();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run src/services/mockStore.test.js`
Expected: FAIL — `store.createListWithItems is not a function`.

- [ ] **Step 3: Add `createListWithItems` to the mock store**

In `src/services/mockStore.js`, append after the `acceptListSend` function (which currently ends at line 958 with `return listId; }`):

```js

export function createListWithItems(uid, listName, listSlug, items) {
  ensureStore();
  const listId = nextId();
  listsById.set(listId, {
    listName,
    listSlug,
    ownerId: uid,
    members: [uid],
    sharedWith: {},
    createdAt: nextCreatedAt(),
  });

  const storedItems = new Map();
  items.forEach(({ text, categoryId, done }) => {
    const fields = {
      listItemText: text,
      listItemDone: done,
      createdAt: nextCreatedAt(),
      createdBy: uid,
    };
    if (categoryId) fields.categoryId = categoryId;
    storedItems.set(nextId(), fields);
  });
  itemsByListId.set(listId, storedItems);

  listsTopic.publish();
  return listId;
}
```

- [ ] **Step 4: Run the test to verify it passes, then add the mock service wrapper**

Run: `npx vitest run src/services/mockStore.test.js`
Expected: PASS.

Then add to `src/services/lists.mock.js` (append):

```js
export async function createListWithItems(uid, listName, listSlug, items) {
  return store.createListWithItems(uid, listName, listSlug, items);
}
```

- [ ] **Step 5: Add the real service function**

In `src/services/lists.real.js`, add `setDoc` to the existing `firebase/firestore` import (currently lines 1-18):

```js
import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
  serverTimestamp,
  writeBatch,
} from "firebase/firestore";
```

Then append the function anywhere after the imports (e.g. at the end of the file, after `removeShare`):

```js

export async function createListWithItems(uid, listName, listSlug, items) {
  const db = getFirebaseDb();
  const listRef = doc(collection(db, "lists"));
  // Two-phase, not a single batch across the list doc and its items: the
  // items' create rule calls isMember() on the parent list doc via get(),
  // and get() inside security rules only sees already-committed state, not
  // other writes pending in the same batch — same reasoning documented on
  // listSends.real.js's acceptListSend. Creating the list first (its own
  // create rule needs no get() at all) guarantees it's visible before the
  // items batch runs.
  await setDoc(listRef, {
    listName,
    listSlug,
    ownerId: uid,
    members: [uid],
    sharedWith: {},
    createdAt: serverTimestamp(),
  });

  const batch = writeBatch(db);
  items.forEach(({ text, categoryId, done }) => {
    const itemRef = doc(collection(db, "lists", listRef.id, "items"));
    const fields = {
      listItemText: text,
      listItemDone: done,
      createdAt: serverTimestamp(),
      createdBy: uid,
    };
    if (categoryId) fields.categoryId = categoryId;
    batch.set(itemRef, fields);
  });
  await batch.commit();

  return listRef.id;
}
```

- [ ] **Step 6: Test the real service function**

In `src/services/lists.real.test.js`, replace the current `firebase/firestore` mock block and imports (lines 1-19) with a version that also mocks `setDoc`/`serverTimestamp` and gives `doc` an auto-id fallback for zero-segment calls (needed because `createListWithItems` calls `doc(collection(db, "lists"))` with no extra segments — mirrors `listSends.real.test.js`'s `doc` mock):

```js
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("firebase/firestore", () => ({
  collection: vi.fn((db, ...segments) => ({
    __type: "collection",
    path: segments.join("/"),
  })),
  doc: vi.fn((db, ...segments) => {
    const path = segments.length
      ? segments.join("/")
      : `auto/auto-${Math.random()}`;
    return { __type: "doc", path, id: path.split("/").pop() };
  }),
  getDocs: vi.fn(),
  deleteDoc: vi.fn(),
  setDoc: vi.fn(),
  writeBatch: vi.fn(),
  serverTimestamp: vi.fn(() => "SERVER_TIMESTAMP"),
}));
vi.mock("../firebase", () => ({ getFirebaseDb: vi.fn(() => ({})) }));

import { getDocs, deleteDoc, doc, setDoc, writeBatch } from "firebase/firestore";
import { createListWithItems, deleteList } from "./lists.real";
```

(Keep every existing helper function — `snapshot`, `docRef`, `seedItemsWithNotes` — and the existing `deleteList` tests below untouched; only the mock/import block and the `writeBatch` default implementation in the top-level `beforeEach` change shape as shown here. The existing `beforeEach` already does `writeBatch.mockReset(); writeBatch.mockImplementation(...)` for the delete-cascade tests — leave that as-is; the new describe block below sets its own local `writeBatch` implementation before each of its own tests.)

Append at the end of the file:

```js

describe("lists.real createListWithItems", () => {
  let batchSets;

  beforeEach(() => {
    batchSets = [];
    setDoc.mockReset();
    setDoc.mockResolvedValue(undefined);
    writeBatch.mockReset();
    writeBatch.mockImplementation(() => ({
      set: (ref, fields) => batchSets.push({ path: ref.path, fields }),
      commit: vi.fn().mockResolvedValue(undefined),
    }));
  });

  it("creates the list via setDoc before batching the items, preserving each item's done state and omitting categoryId when uncategorized", async () => {
    doc.mockImplementationOnce(() => ({
      __type: "doc",
      path: "lists/new-list-1",
      id: "new-list-1",
    }));

    const listId = await createListWithItems("uid-1", "Nákup", "nakup", [
      { text: "Mlieko", categoryId: "cat-1", done: true },
      { text: "Chlieb", categoryId: null, done: false },
    ]);

    expect(listId).toBe("new-list-1");
    expect(setDoc).toHaveBeenCalledWith(
      expect.objectContaining({ path: "lists/new-list-1" }),
      expect.objectContaining({
        listName: "Nákup",
        listSlug: "nakup",
        ownerId: "uid-1",
        members: ["uid-1"],
        sharedWith: {},
      }),
    );
    expect(batchSets).toHaveLength(2);
    expect(batchSets[0].fields).toMatchObject({
      listItemText: "Mlieko",
      listItemDone: true,
      createdBy: "uid-1",
      categoryId: "cat-1",
    });
    expect(batchSets[1].fields).toMatchObject({
      listItemText: "Chlieb",
      listItemDone: false,
      createdBy: "uid-1",
    });
    expect(batchSets[1].fields.categoryId).toBeUndefined();
  });
});
```

- [ ] **Step 7: Run both new test suites**

Run: `npx vitest run src/services/mockStore.test.js src/services/lists.real.test.js`
Expected: PASS (including the pre-existing `deleteList` cascade tests in `lists.real.test.js` — confirm they still pass after the shared mock block changed).

- [ ] **Step 8: Re-export from the mode-switching module**

In `src/services/lists.js`, add `createListWithItems` to the destructured export list (currently lines 6-25):

```js
export const {
  subscribeToLists,
  subscribeToItems,
  createList,
  createListWithItems,
  updateList,
  deleteList,
  createItem,
  updateItem,
  deleteItem,
  markItemDone,
  markItemUndone,
  subscribeToNotes,
  createNote,
  deleteNote,
  markNotesUnread,
  markNotesViewed,
  findUserByEmail,
  shareList,
  removeShare,
} = impl;
```

- [ ] **Step 9: Commit**

```bash
git add src/services/mockStore.js src/services/mockStore.test.js src/services/lists.mock.js src/services/lists.real.js src/services/lists.real.test.js src/services/lists.js
git commit -m "feat: add createListWithItems service function for account restore"
```

---

## Task 2: `ListsContext.restoreList`

**Files:**
- Modify: `src/contexts/ListsContext.jsx`
- Modify: `src/contexts/ListsContext.test.jsx`

**Interfaces:**
- Consumes: `createListWithItems(uid, listName, listSlug, items)` from Task 1's `src/services/lists.js`.
- Produces: `restoreList(listName, listSlug, items)` on the `useLists()` context value, for Task 6's `ProfilePage.jsx` to call once per list being restored.

- [ ] **Step 1: Add the failing probe + test**

In `src/contexts/ListsContext.test.jsx`, add `createListWithItems: vi.fn()` to the existing `vi.mock("../services/lists", ...)` factory (currently lines 35-54), and add the import:

```js
import {
  createItem,
  createList,
  createListWithItems,
  createNote,
  deleteItem,
  deleteList,
  deleteNote,
  findUserByEmail,
  markItemDone,
  markItemUndone,
  markNotesUnread,
  markNotesViewed,
  shareList,
  subscribeToItems,
  subscribeToLists,
  subscribeToNotes,
  updateItem,
  updateList,
} from "../services/lists";
```

and in the mock factory:

```js
vi.mock("../services/lists", () => ({
  subscribeToLists: vi.fn(),
  subscribeToItems: vi.fn(),
  createList: vi.fn(),
  createListWithItems: vi.fn(),
  updateList: vi.fn(),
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

Add a probe component next to `AcceptListSendProbe` (around line 232-244):

```js
function RestoreListProbe({ listName, listSlug, items }) {
  const { restoreList: contextRestoreList } = useLists();
  return (
    <button
      type="button"
      onClick={() => contextRestoreList(listName, listSlug, items)}
    >
      restore
    </button>
  );
}
```

Add a test near the existing `acceptListSend` test (around line 566-592):

```js
describe("ListsContext restoreList", () => {
  it("delegates to the service layer with the current user's uid", async () => {
    createListWithItems.mockResolvedValueOnce("new-list-1");
    const items = [{ text: "Mlieko", categoryId: "cat-1", done: true }];

    render(
      <ListsProvider>
        <RestoreListProbe
          listName="Nákup"
          listSlug="nakup-2"
          items={items}
        />
      </ListsProvider>,
    );
    emitLists({});

    await userEvent.click(screen.getByText("restore"));

    expect(createListWithItems).toHaveBeenCalledWith(
      "test-uid",
      "Nákup",
      "nakup-2",
      items,
    );
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run src/contexts/ListsContext.test.jsx`
Expected: FAIL — `useLists(...).restoreList is not a function` (or `contextRestoreList is not a function`).

- [ ] **Step 3: Implement `restoreList`**

In `src/contexts/ListsContext.jsx`, add the import (alongside the other `serviceX as ...` imports from `../services/lists`, currently lines 11-30):

```js
import {
  createItem as serviceCreateItem,
  createList as serviceCreateList,
  createListWithItems as serviceCreateListWithItems,
  createNote as serviceCreateNote,
  deleteItem as serviceDeleteItem,
  deleteList as serviceDeleteList,
  deleteNote as serviceDeleteNote,
  findUserByEmail,
  markItemDone as serviceMarkItemDone,
  markItemUndone as serviceMarkItemUndone,
  markNotesUnread as serviceMarkNotesUnread,
  markNotesViewed as serviceMarkNotesViewed,
  removeShare as serviceRemoveShare,
  shareList as serviceShareList,
  subscribeToItems,
  subscribeToLists,
  subscribeToNotes,
  updateItem as serviceUpdateItem,
  updateList as serviceUpdateList,
} from "../services/lists";
```

Add the wrapper function next to `acceptListSend` (around line 413-422):

```js
  const restoreList = async (listName, listSlug, items) => {
    if (!user) return;
    await serviceCreateListWithItems(user.uid, listName, listSlug, items);
  };
```

Add `restoreList` to the `value` object (next to `acceptListSend`, around line 473):

```js
    acceptListSend,
    restoreList,
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run src/contexts/ListsContext.test.jsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/contexts/ListsContext.jsx src/contexts/ListsContext.test.jsx
git commit -m "feat: add ListsContext.restoreList"
```

---

## Task 3: `src/utils/accountBackup.js` (pure payload builder + parser)

**Files:**
- Create: `src/utils/accountBackup.js`
- Create: `src/utils/accountBackup.test.js`

**Interfaces:**
- Produces: `buildBackupPayload({ lists, items, categories, ownerId })` → payload object `{ version: 1, exportedAt: string, categories: string[], lists: [{ listName, items: [{ text, categoryName, done }] }] }`. Consumed by Task 6's export handler.
- Produces: `parseBackupFile(rawText)` → the parsed payload object, or throws `InvalidBackupFileError`. Consumed by Task 6's restore handler.
- Produces: `InvalidBackupFileError` (a plain `Error` subclass with a `.code` string). Consumed by Task 6 (caught, generic message shown regardless of `.code`) and by this task's own tests.

- [ ] **Step 1: Write the failing tests**

Create `src/utils/accountBackup.test.js`:

```js
import { describe, expect, it } from "vitest";
import {
  InvalidBackupFileError,
  buildBackupPayload,
  parseBackupFile,
} from "./accountBackup";

describe("buildBackupPayload", () => {
  const categories = [
    { id: "cat-mliecne", name: "Mliečne", isSystem: false, createdBy: "u1" },
    { id: "cat-pekaren", name: "Pekáreň", isSystem: false, createdBy: "u1" },
    { id: "cat-system", name: "Ovocie", isSystem: true, createdBy: "admin" },
    { id: "cat-other", name: "Iné", isSystem: false, createdBy: "u2" },
  ];

  const lists = {
    "list-1": { listName: "Nákup", ownerId: "u1" },
    "list-2": { listName: "Zdieľaný", ownerId: "u2" },
  };

  const items = {
    "list-1": {
      "item-1": {
        listItemText: "Mlieko",
        listItemDone: true,
        categoryId: "cat-mliecne",
      },
      "item-2": { listItemText: "Chlieb", listItemDone: false },
    },
    "list-2": {
      "item-3": { listItemText: "Iný", listItemDone: false },
    },
  };

  it("filters to the owner's own lists only", () => {
    const payload = buildBackupPayload({
      lists,
      items,
      categories,
      ownerId: "u1",
    });
    expect(payload.lists).toHaveLength(1);
    expect(payload.lists[0].listName).toBe("Nákup");
  });

  it("maps done items and null-category items correctly", () => {
    const payload = buildBackupPayload({
      lists,
      items,
      categories,
      ownerId: "u1",
    });
    expect(payload.lists[0].items).toEqual([
      { text: "Mlieko", categoryName: "Mliečne", done: true },
      { text: "Chlieb", categoryName: null, done: false },
    ]);
  });

  it("includes the owner's own categories, excluding system and other users' categories, even when unused by any item", () => {
    const payload = buildBackupPayload({
      lists,
      items,
      categories: [
        ...categories,
        {
          id: "cat-unused",
          name: "Nepoužitá",
          isSystem: false,
          createdBy: "u1",
        },
      ],
      ownerId: "u1",
    });
    expect([...payload.categories].sort()).toEqual(
      ["Mliečne", "Nepoužitá", "Pekáreň"].sort(),
    );
  });

  it("stamps version 1 and a parseable ISO exportedAt timestamp", () => {
    const payload = buildBackupPayload({
      lists,
      items,
      categories,
      ownerId: "u1",
    });
    expect(payload.version).toBe(1);
    expect(new Date(payload.exportedAt).toISOString()).toBe(
      payload.exportedAt,
    );
  });
});

describe("parseBackupFile", () => {
  const validRaw = JSON.stringify({
    version: 1,
    exportedAt: "2026-08-20T00:00:00.000Z",
    categories: ["Pekáreň"],
    lists: [{ listName: "Nákup", items: [] }],
  });

  it("accepts a well-formed v1 file", () => {
    const payload = parseBackupFile(validRaw);
    expect(payload.version).toBe(1);
    expect(payload.lists).toHaveLength(1);
  });

  it("rejects invalid JSON", () => {
    expect(() => parseBackupFile("not json")).toThrow(InvalidBackupFileError);
  });

  it("rejects a missing version", () => {
    const raw = JSON.stringify({ categories: [], lists: [] });
    expect(() => parseBackupFile(raw)).toThrow(InvalidBackupFileError);
  });

  it("rejects a mismatched version", () => {
    const raw = JSON.stringify({ version: 2, categories: [], lists: [] });
    expect(() => parseBackupFile(raw)).toThrow(InvalidBackupFileError);
  });

  it("rejects a non-array categories field", () => {
    const raw = JSON.stringify({ version: 1, categories: {}, lists: [] });
    expect(() => parseBackupFile(raw)).toThrow(InvalidBackupFileError);
  });

  it("rejects a non-array lists field", () => {
    const raw = JSON.stringify({ version: 1, categories: [], lists: {} });
    expect(() => parseBackupFile(raw)).toThrow(InvalidBackupFileError);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/utils/accountBackup.test.js`
Expected: FAIL — `Failed to resolve import "./accountBackup"`.

- [ ] **Step 3: Implement `accountBackup.js`**

Create `src/utils/accountBackup.js`:

```js
export class InvalidBackupFileError extends Error {
  constructor(code) {
    super(`Invalid backup file: ${code}`);
    this.name = "InvalidBackupFileError";
    this.code = code;
  }
}

export function buildBackupPayload({ lists, items, categories, ownerId }) {
  const categoryNameById = new Map(
    (categories || []).map((category) => [category.id, category.name]),
  );

  const ownCategoryNames = (categories || [])
    .filter((category) => !category.isSystem && category.createdBy === ownerId)
    .map((category) => category.name);

  const ownedLists = Object.entries(lists || {})
    .filter(([, list]) => list.ownerId === ownerId)
    .map(([listId, list]) => {
      const listItems = Object.values((items || {})[listId] || {});
      return {
        listName: list.listName,
        items: listItems.map((item) => ({
          text: item.listItemText,
          categoryName: item.categoryId
            ? (categoryNameById.get(item.categoryId) ?? null)
            : null,
          done: !!item.listItemDone,
        })),
      };
    });

  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    categories: ownCategoryNames,
    lists: ownedLists,
  };
}

export function parseBackupFile(rawText) {
  let data;
  try {
    data = JSON.parse(rawText);
  } catch {
    throw new InvalidBackupFileError("not-json");
  }

  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new InvalidBackupFileError("not-an-object");
  }
  if (data.version !== 1) {
    throw new InvalidBackupFileError("unsupported-version");
  }
  if (!Array.isArray(data.categories)) {
    throw new InvalidBackupFileError("invalid-categories");
  }
  if (!Array.isArray(data.lists)) {
    throw new InvalidBackupFileError("invalid-lists");
  }

  return data;
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/utils/accountBackup.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/utils/accountBackup.js src/utils/accountBackup.test.js
git commit -m "feat: add buildBackupPayload/parseBackupFile utilities"
```

---

## Task 4: `Input` component support for `type="file"`

**Files:**
- Modify: `src/components/ui/Input.jsx`

**Interfaces:**
- Produces: `Input` now accepts an optional `accept` prop (passed through to the native `accept` attribute) and, when `type="file"`, omits the `value` prop it would otherwise pass through (native file inputs reject a non-empty controlled `value`). Consumed by Task 6's restore file picker.

No dedicated test file — `Input.test.jsx` only asserts on a CSS source-text regex unrelated to this change (see its file header comment); this task's UI behavior is exercised end-to-end by Task 6's `ProfilePage.test.jsx`.

- [ ] **Step 1: Extend `Input`**

In `src/components/ui/Input.jsx`, replace the component:

```jsx
function Input({ type, placeholder, value, inputChanged, autoFocus, accept }) {
  return (
    <InputElement
      type={type}
      placeholder={placeholder}
      value={type === "file" ? undefined : value}
      onChange={inputChanged}
      accept={accept}
      // eslint-disable-next-line jsx-a11y/no-autofocus
      autoFocus={autoFocus}
    />
  );
}
```

- [ ] **Step 2: Run the existing Input test to confirm no regression**

Run: `npx vitest run src/components/ui/Input.test.jsx`
Expected: PASS (unaffected by this change).

- [ ] **Step 3: Commit**

```bash
git add src/components/ui/Input.jsx
git commit -m "feat: support type=file in the shared Input component"
```

---

## Task 5: Locale keys

**Files:**
- Modify: `src/locales/sk.json`
- Modify: `src/locales/en.json`

**Interfaces:**
- Produces: the six `profile.backup*` keys Task 6's `BackupCard` renders via `t(...)`.

- [ ] **Step 1: Add the Slovak keys**

In `src/locales/sk.json`, insert after `"profile.nicknameSave": "Uložiť prezývku",` (line 158) and before `"profile.dangerZone": "Nebezpečná zóna",` (line 159):

```json
  "profile.backupTitle": "Záloha",
  "profile.backupIntro": "Stiahnite si zálohu svojich vlastných zoznamov a kategórií, alebo obnovte údaje zo súboru zálohy.",
  "profile.backupExport": "Stiahnuť zálohu",
  "profile.backupRestore": "Obnoviť zo zálohy",
  "profile.backupRestoreInvalidFile": "Vybraný súbor nie je platná záloha.",
  "profile.backupRestoreSuccess": "Obnovené: {{listCount}} zoznamov, {{itemCount}} položiek, {{categoryCount}} kategórií.",
```

- [ ] **Step 2: Add the English keys**

In `src/locales/en.json`, insert after `"profile.nicknameSave": "Save nickname",` (line 158) and before `"profile.dangerZone": "Danger zone",` (line 159):

```json
  "profile.backupTitle": "Backup",
  "profile.backupIntro": "Download a backup of your own lists and categories, or restore data from a backup file.",
  "profile.backupExport": "Download backup",
  "profile.backupRestore": "Restore from backup",
  "profile.backupRestoreInvalidFile": "The selected file isn't a valid backup.",
  "profile.backupRestoreSuccess": "Restored: {{listCount}} lists, {{itemCount}} items, {{categoryCount}} categories.",
```

- [ ] **Step 3: Run the locale parity test**

Run: `npx vitest run src/locales/locales.test.js`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add src/locales/sk.json src/locales/en.json
git commit -m "feat: add backup & restore locale strings"
```

---

## Task 6: `BackupCard` on `ProfilePage`

**Files:**
- Modify: `src/pages/ProfilePage.jsx`
- Modify: `src/pages/ProfilePage.test.jsx`

**Interfaces:**
- Consumes: `buildBackupPayload`, `parseBackupFile`, `InvalidBackupFileError` (Task 3); `slugify`, `hasSlugCollision` (`src/utils/slug.js`, pre-existing); `useLists()` → `lists`, `items`, `itemsListId`, `currentListId`, `otherListsItems`, `restoreList` (Task 2 + pre-existing); `useCatalog()` → `categories`, `resolveOwnCategoryId` (pre-existing); `useAuth()` → `user` (pre-existing); `Input` (Task 4).

- [ ] **Step 1: Write the failing tests**

In `src/pages/ProfilePage.test.jsx`, add mocks for the two contexts this card needs (alongside the existing `vi.mock("../contexts/AuthContext", ...)` at line 11):

```js
import { useAuth } from "../contexts/AuthContext";
import { useCatalog } from "../contexts/CatalogContext";
import { useLists } from "../contexts/ListsContext";
import theme from "../theme";
import ProfilePage from "./ProfilePage";

vi.mock("../contexts/AuthContext", () => ({ useAuth: vi.fn() }));
vi.mock("../contexts/ListsContext", () => ({ useLists: vi.fn() }));
vi.mock("../contexts/CatalogContext", () => ({ useCatalog: vi.fn() }));
```

Add base fixtures next to `baseAuth` and update `renderPage`:

```js
const baseLists = {
  lists: {},
  items: {},
  itemsListId: null,
  currentListId: null,
  otherListsItems: {},
  restoreList: vi.fn(),
};

const baseCatalog = {
  categories: [],
  resolveOwnCategoryId: vi.fn(),
};

function renderPage(
  overrides = {},
  listsOverrides = {},
  catalogOverrides = {},
) {
  useAuth.mockReturnValue({ ...baseAuth, ...overrides });
  useLists.mockReturnValue({ ...baseLists, ...listsOverrides });
  useCatalog.mockReturnValue({ ...baseCatalog, ...catalogOverrides });
  return render(
    <MemoryRouter>
      <ThemeProvider theme={theme}>
        <ProfilePage />
      </ThemeProvider>
    </MemoryRouter>,
  );
}
```

Add a new describe block at the end of the file:

```js
describe("ProfilePage backup & restore card", () => {
  it("exports the current user's backup as a downloaded JSON file", async () => {
    const createObjectURL = vi.fn(() => "blob:mock-url");
    const revokeObjectURL = vi.fn();
    global.URL.createObjectURL = createObjectURL;
    global.URL.revokeObjectURL = revokeObjectURL;
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});

    renderPage(
      {},
      {
        lists: {
          "list-1": { listName: "Nákup", ownerId: "u1", listSlug: "nakup" },
        },
        items: {
          "item-1": { listItemText: "Mlieko", listItemDone: true },
        },
        currentListId: "list-1",
        itemsListId: "list-1",
      },
      {
        categories: [
          { id: "cat-1", name: "Pekáreň", isSystem: false, createdBy: "u1" },
        ],
      },
    );

    await userEvent.click(screen.getByText("Stiahnuť zálohu"));

    expect(createObjectURL).toHaveBeenCalledTimes(1);
    const blobArg = createObjectURL.mock.calls[0][0];
    const payload = JSON.parse(await blobArg.text());
    expect(payload).toMatchObject({
      version: 1,
      categories: ["Pekáreň"],
      lists: [
        {
          listName: "Nákup",
          items: [{ text: "Mlieko", categoryName: null, done: true }],
        },
      ],
    });
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:mock-url");

    clickSpy.mockRestore();
  });

  it("shows the invalid-file error when the selected file fails to parse", async () => {
    renderPage();
    const file = new File(["not json"], "backup.json", {
      type: "application/json",
    });
    const input = document.querySelector('input[type="file"]');
    await userEvent.upload(input, file);
    await userEvent.click(screen.getByText("Obnoviť zo zálohy"));

    expect(
      await screen.findByText("Vybraný súbor nie je platná záloha."),
    ).toBeInTheDocument();
  });

  it("resolves each distinct category name once, computes a collision-safe slug, restores the list, and shows the success summary", async () => {
    const resolveOwnCategoryId = vi.fn().mockResolvedValue("cat-mliecne");
    const restoreList = vi.fn().mockResolvedValue();
    renderPage(
      {},
      {
        lists: {
          "list-1": { listName: "Nákup", ownerId: "u1", listSlug: "nakup" },
        },
        restoreList,
      },
      { resolveOwnCategoryId },
    );

    const payload = {
      version: 1,
      exportedAt: "2026-08-20T00:00:00.000Z",
      categories: ["Mliečne"],
      lists: [
        {
          listName: "Nákup",
          items: [
            { text: "Mlieko", categoryName: "Mliečne", done: true },
            { text: "Maslo", categoryName: "Mliečne", done: false },
          ],
        },
      ],
    };
    const file = new File([JSON.stringify(payload)], "backup.json", {
      type: "application/json",
    });
    const input = document.querySelector('input[type="file"]');
    await userEvent.upload(input, file);
    await userEvent.click(screen.getByText("Obnoviť zo zálohy"));

    expect(
      await screen.findByText("Obnovené: 1 zoznamov, 2 položiek, 1 kategórií."),
    ).toBeInTheDocument();

    expect(resolveOwnCategoryId).toHaveBeenCalledTimes(1);
    expect(resolveOwnCategoryId).toHaveBeenCalledWith("Mliečne");
    expect(restoreList).toHaveBeenCalledWith("Nákup", "nakup-2", [
      { text: "Mlieko", categoryId: "cat-mliecne", done: true },
      { text: "Maslo", categoryId: "cat-mliecne", done: false },
    ]);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/pages/ProfilePage.test.jsx`
Expected: FAIL — `Stiahnuť zálohu` text not found (the card doesn't exist yet).

- [ ] **Step 3: Implement `BackupCard` in `ProfilePage.jsx`**

Add imports at the top of `src/pages/ProfilePage.jsx`:

```jsx
import { useAuth } from "../contexts/AuthContext";
import { useCatalog } from "../contexts/CatalogContext";
import { useLists } from "../contexts/ListsContext";
import { useNicknameClaim } from "../hooks/useNicknameClaim";
import { buildBackupPayload, parseBackupFile } from "../utils/accountBackup";
import { hasSlugCollision, slugify } from "../utils/slug";
import Input from "../components/ui/Input";
import Button from "../components/ui/Button";
import Spinner from "../components/ui/Spinner";
import { toMillis } from "../utils/hasUnreadNotes";
```

(`useAuth`, `useNicknameClaim`, `Input`, `Button`, `Spinner`, `toMillis` already exist — this just adds `useCatalog`, `useLists`, `buildBackupPayload`, `parseBackupFile`, `hasSlugCollision`, `slugify`.)

Add the `BackupCard` function next to `NicknameCard` (after it, before `ProfilePage`):

```jsx
function BackupCard({ t }) {
  const { user } = useAuth();
  const {
    lists,
    items,
    itemsListId,
    currentListId,
    otherListsItems,
    restoreList,
  } = useLists();
  const { categories, resolveOwnCategoryId } = useCatalog();
  const [restoreFile, setRestoreFile] = useState(null);
  const [restoring, setRestoring] = useState(false);
  const [restoreError, setRestoreError] = useState(null);
  const [restoreSuccess, setRestoreSuccess] = useState(null);

  const handleExport = () => {
    // Mirrors the guard in ListsContext's unreadNoteItems memo: `items`
    // only reflects `currentListId` once itemsListId confirms it caught
    // up, otherwise fall back to otherListsItems (which covers every
    // other list, including possibly this one mid-switch).
    const itemsByListId = {
      ...otherListsItems,
      ...(currentListId && itemsListId === currentListId
        ? { [currentListId]: items }
        : {}),
    };
    const payload = buildBackupPayload({
      lists,
      items: itemsByListId,
      categories,
      ownerId: user.uid,
    });
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `conakupit-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleFileChange = (e) => {
    setRestoreFile(e.target.files[0] ?? null);
    setRestoreError(null);
    setRestoreSuccess(null);
  };

  const handleRestore = async () => {
    if (!restoreFile) return;
    setRestoring(true);
    setRestoreError(null);
    try {
      const rawText = await restoreFile.text();
      const payload = parseBackupFile(rawText);

      const categoryNameSet = new Set(payload.categories);
      payload.lists.forEach((list) => {
        list.items.forEach((item) => {
          if (item.categoryName) categoryNameSet.add(item.categoryName);
        });
      });
      const categoryNames = [...categoryNameSet];

      // Sequential on purpose, same reasoning as ListEditorPage's
      // acceptSendHandler: resolveOwnCategoryId reads/creates against
      // Firestore, and React's `categories` state won't reflect a
      // just-created category until the next snapshot round-trip, so
      // parallel resolution of the same name would create duplicates.
      const resolvedCategoryIds = new Map();
      for (let i = 0; i < categoryNames.length; i += 1) {
        const name = categoryNames[i];
        // eslint-disable-next-line no-await-in-loop
        const categoryId = await resolveOwnCategoryId(name);
        resolvedCategoryIds.set(name, categoryId);
      }

      // Tracks slugs created earlier in *this* loop, not just what's in
      // `lists`: two lists in the same backup file can share a name, and
      // `lists` won't reflect a list created moments ago in this same
      // loop until the next onSnapshot round-trip (same race as above).
      const usedSlugs = new Set();
      let itemCount = 0;
      for (let i = 0; i < payload.lists.length; i += 1) {
        const list = payload.lists[i];
        const resolvedItems = list.items.map(({ text, categoryName, done }) => ({
          text,
          categoryId: categoryName ? resolvedCategoryIds.get(categoryName) : null,
          done,
        }));

        const baseSlug = slugify(list.listName);
        let slug = baseSlug;
        let suffix = 2;
        while (hasSlugCollision(lists, user.uid, slug) || usedSlugs.has(slug)) {
          slug = `${baseSlug}-${suffix}`;
          suffix += 1;
        }
        usedSlugs.add(slug);

        // eslint-disable-next-line no-await-in-loop
        await restoreList(list.listName, slug, resolvedItems);
        itemCount += resolvedItems.length;
      }

      setRestoreSuccess({
        listCount: payload.lists.length,
        itemCount,
        categoryCount: payload.categories.length,
      });
      setRestoreFile(null);
    } catch {
      setRestoreError(t("profile.backupRestoreInvalidFile"));
    } finally {
      setRestoring(false);
    }
  };

  return (
    <Card>
      <CardTitle>{t("profile.backupTitle")}</CardTitle>
      <p>{t("profile.backupIntro")}</p>
      <ButtonRow>
        <Button visible clicked={handleExport}>
          {t("profile.backupExport")}
        </Button>
      </ButtonRow>
      <Input
        type="file"
        accept="application/json"
        inputChanged={handleFileChange}
      />
      {restoreError && <ErrorText>{restoreError}</ErrorText>}
      {restoreSuccess && <p>{t("profile.backupRestoreSuccess", restoreSuccess)}</p>}
      <ButtonRow>
        <Button
          visible
          disabled={!restoreFile || restoring}
          clicked={handleRestore}
        >
          {t("profile.backupRestore")}
        </Button>
      </ButtonRow>
    </Card>
  );
}
```

Render it between `NicknameCard` and `DangerCard` inside `ProfilePage`:

```jsx
      <NicknameCard profile={profile} t={t} />

      <BackupCard t={t} />

      <DangerCard>
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/pages/ProfilePage.test.jsx`
Expected: PASS.

- [ ] **Step 5: Run the full unit test suite and lint**

Run: `npm test -- --run && npm run lint`
Expected: PASS (no regressions across the whole suite; no lint errors).

- [ ] **Step 6: Commit**

```bash
git add src/pages/ProfilePage.jsx src/pages/ProfilePage.test.jsx
git commit -m "feat: add backup & restore card to ProfilePage"
```

---

## Task 7: End-to-end test

**Files:**
- Create: `e2e/account-backup-restore.spec.js`

**Interfaces:**
- Consumes: `ALICE`, `login`, `openNav` from `e2e/helpers.js` (pre-existing); alice's seeded mock-store data (`src/services/mockStore.js`'s `seed()`, ~line 191-285) — she owns "Nákup" (items: "Mlieko" done/uncategorized, "Chlieb" not-done/category "Pekáreň", "Vajcia" not-done/uncategorized) and "Darčeky" (item: "Sviečka" not-done/uncategorized), and owns **three** categories: "Mliečne", "Pekáreň", and "Drogéria" (`mockStore.js:279-285` — `createdBy: aliceUid, isSystem: false`). "Drogéria" isn't used by any item in either of her owned lists (it's only referenced by a catalog suggestion, not a list item), but `buildBackupPayload` includes every own category regardless of usage — so the backup and the restore summary must count 3 categories, not 2.

- [ ] **Step 1: Write the e2e test**

Create `e2e/account-backup-restore.spec.js`:

```js
import { test, expect } from "@playwright/test";
import { ALICE, login, openNav } from "./helpers.js";

// Uses alice's seeded data as-is (owned lists "Nákup" and "Darčeky", owned
// categories "Mliečne", "Pekáreň", and "Drogéria" — the last one unused by
// any item, proving buildBackupPayload includes it anyway) rather than
// creating fresh fixtures —
// buildBackupPayload's filtering/mapping logic already has direct unit
// coverage in accountBackup.test.js; this test's job is just to prove the
// download → parse → restore wiring works end to end in a real browser.
test.describe("account backup & restore", () => {
  test("alice exports her backup, then restores it into a second independent copy of each list", async ({
    page,
  }) => {
    await login(page, ALICE);

    await openNav(page);
    await page.getByRole("button", { name: /^alice/ }).click();
    await page.getByRole("link", { name: "Profil" }).click();
    await expect(page).toHaveURL(/\/profile$/);

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByText("Stiahnuť zálohu").click(),
    ]);
    const downloadPath = await download.path();

    await page.locator('input[type="file"]').setInputFiles(downloadPath);
    await page.getByText("Obnoviť zo zálohy").click();

    await expect(
      page.getByText("Obnovené: 2 zoznamov, 4 položiek, 3 kategórií."),
    ).toBeVisible();

    // No in-app link goes straight from /profile to /list-editor; go via
    // the header logo (-> "/") then HomePage's shopping-list link, the
    // same two-hop route a real logged-in user would take. Not
    // page.goto("/list-editor") — that's a full navigation and would wipe
    // the in-memory mock store, undoing the restore above (see
    // send-list.spec.js for the same constraint).
    await page.getByRole("link", { name: "Čo nakúpiť" }).click();
    await expect(page).toHaveURL(/\/$/);
    await page.getByRole("link", { name: "Nákupný zoznam" }).click();
    await page.waitForURL("**/list-editor");
    await page.getByText("Moje zoznamy").waitFor();

    // Both owned lists now appear twice: the original plus the restored copy.
    await expect(page.getByText("Nákup", { exact: true })).toHaveCount(2);
    await expect(page.getByText("Darčeky", { exact: true })).toHaveCount(2);

    // Expand the second "Nákup" row (the restored copy — list rows sort
    // alphabetically and ties keep insertion order, so the original comes
    // first) and confirm items, done state, and category survived intact.
    // (Category *dedup* itself — that restoring doesn't create a second
    // "Pekáreň" category record — is proven at the unit level in
    // ProfilePage.test.jsx via the resolveOwnCategoryId call-count
    // assertion; a "Pekáreň" heading legitimately appears once per list
    // that has items in it, so it's expected to render twice here, once
    // per copy of "Nákup" — not a signal of duplication.)
    await page.getByText("Nákup", { exact: true }).nth(1).click();
    const mlieko = page.getByText("Mlieko", { exact: true }).last();
    await expect(mlieko).toBeVisible();
    await expect(mlieko).toHaveCSS("text-decoration-line", "line-through");
    await expect(page.getByText("Vajcia", { exact: true }).last()).toBeVisible();
    await expect(page.getByText("Chlieb", { exact: true }).last()).toBeVisible();
    await expect(page.getByText("Pekáreň", { exact: true })).toHaveCount(2);
  });
});
```

- [ ] **Step 2: Run the e2e test**

Run: `npx playwright test e2e/account-backup-restore.spec.js`
Expected: PASS. If any selector doesn't match the app's actual rendering (e.g. the "Moje zoznamy" nav link's accessible name, or how a category-grouping heading renders "Pekáreň"), adjust the selector to match what `npx playwright test --headed e2e/account-backup-restore.spec.js` (or the trace viewer) actually shows — the assertions' intent (two independent copies, done state preserved, category matched not duplicated) is what matters, not the exact selector.

- [ ] **Step 3: Commit**

```bash
git add e2e/account-backup-restore.spec.js
git commit -m "test: add e2e coverage for account backup & restore"
```

---

## Task 8: Version bump and final verification

**Files:**
- Modify: `package.json`

- [ ] **Step 1: Bump the version**

In `package.json`, change line 3:

```json
  "version": "0.25.0",
```

- [ ] **Step 2: Run the full verification suite**

Run: `npm run lint && npm test -- --run && npm run build && npm run test:e2e`
Expected: all PASS.

- [ ] **Step 3: Commit**

```bash
git add package.json
git commit -m "chore: bump version to 0.25.0"
```

---

## Self-review notes (for the plan author, not a task)

- Every spec section maps to a task: file format → Task 3; utilities → Task 3; restore orchestration/service function → Tasks 1-2; UI → Tasks 4-6; locale keys → Task 5; testing → each task's own steps + Task 7; rollout/version bump → Task 8.
- The one deliberate deviation from the spec's literal code (Task 1's two-phase `setDoc` + separate `writeBatch` instead of one combined batch) is called out inline in Task 1 with the reasoning, so whoever executes this plan doesn't "fix" it back to match the spec snippet.
