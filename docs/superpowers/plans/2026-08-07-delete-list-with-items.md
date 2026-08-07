# Delete list with items Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a list owner delete a list regardless of item count, with a 2-step warning+confirm flow for non-empty lists, and cascade-delete the list's items/notes in both Firestore and the mock store so no orphaned data is left behind.

**Architecture:** Remove the `hasItems`/`canDeleteList` gate entirely (both the service-layer `hasItems` functions and the context's blocking logic). `deleteList` in `lists.real.js` and `mockStore.js` gains cascade-delete logic (notes → items → list doc, list doc last so ownership `get()` checks in Firestore rules still resolve). `ListDetailsPage` gains a `listDeleteStep` state machine (`null | "warning" | "confirm"`) that shows a new `DeleteListWarningModal` before the existing `DeleteModal` whenever the current list has ≥1 item.

**Tech Stack:** React 18, Firestore (`firebase/firestore` v9 modular SDK, `writeBatch`/`getDocs`/`deleteDoc`), Vitest + Testing Library, Playwright, react-i18next, styled-components.

## Global Constraints

- All new UI copy is Slovak by default, with matching English added to `en.json` (existing bilingual pattern, flat dot-namespaced keys, `{{placeholder}}` interpolation).
- Firestore batched writes must stay under the 500-operations-per-batch limit — chunk deletes.
- The list doc must be deleted last (items/notes delete rules `get()` the parent list for ownership checks).
- No Firestore security rules changes (spec confirms owner already has full delete rights on the subtree).
- Bump `package.json` `"version"` in this same change (currently `0.22.17`).
- Every task must leave `npm test` and `npm run lint` passing.

---

### Task 1: Cascade delete in the mock store

**Files:**
- Modify: `src/services/mockStore.js`
- Modify: `src/services/mockStore.test.js`

**Interfaces:**
- Produces: `deleteList(listId)` (unchanged signature) now also removes every item's notes (`notesByItemKey`, `notesTopics`) for that list, in addition to the existing list/items/itemsTopics cleanup.
- Removes: `hasItems(listId)` export (spec: "hasItems becomes unused in the list-deletion path and can be removed if nothing else calls it" — confirmed nothing else calls it after Task 3).

- [ ] **Step 1: Write the failing test for cascade delete**

In `src/services/mockStore.test.js`, replace the existing `"deletes a list"` test (currently around line 396) with a version that also seeds an item and a note, and asserts both are gone after deletion — by re-subscribing after the delete, since a stale subscription's topic is torn down (matching the existing `itemsTopics.delete` behavior, not re-published):

```js
  it("deletes a list, cascading its items and their notes", () => {
    const alice = store.findUserByEmail("alice@example.com");
    let aliceLists;
    store.subscribeToLists(alice.uid, (data) => {
      aliceLists = data;
    });
    store.createList(alice.uid, alice.email, "Na zmazanie");
    const listId = Object.keys(aliceLists).find(
      (id) => aliceLists[id].listName === "Na zmazanie",
    );

    let items;
    store.subscribeToItems(listId, (data) => {
      items = data;
    });
    store.createItem(listId, "Mlieko", alice.uid);
    const [itemId] = Object.keys(items);
    store.createNote(listId, itemId, "Skús eshop X", alice.uid, alice.email);

    store.deleteList(listId);

    expect(aliceLists[listId]).toBeUndefined();

    let itemsAfterDelete;
    store.subscribeToItems(listId, (data) => {
      itemsAfterDelete = data;
    });
    expect(itemsAfterDelete).toEqual({});

    let notesAfterDelete;
    store.subscribeToNotes(listId, itemId, (data) => {
      notesAfterDelete = data;
    });
    expect(notesAfterDelete).toEqual({});
  });
```

Also delete the now-obsolete `"hasItems reflects whether a list currently has items"` test (currently lines 287–303) — `hasItems` is being removed from the store's public surface in Step 3.

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run src/services/mockStore.test.js -t "deletes a list, cascading"`
Expected: FAIL — `notesAfterDelete` is not `{}` (the note is still present), because `deleteList` currently only clears `itemsByListId`/`itemsTopics`, not `notesByItemKey`/`notesTopics`.

- [ ] **Step 3: Implement cascade delete, remove `hasItems`**

In `src/services/mockStore.js`, replace:

```js
export function hasItems(listId) {
  ensureStore();
  const items = itemsByListId.get(listId);
  return !!items && items.size > 0;
}

export function deleteList(listId) {
  ensureStore();
  listsById.delete(listId);
  itemsByListId.delete(listId);
  itemsTopics.delete(listId);
  listsTopic.publish();
}
```

with:

```js
export function deleteList(listId) {
  ensureStore();
  const items = itemsByListId.get(listId);
  if (items) {
    [...items.keys()].forEach((itemId) => {
      const key = noteKey(listId, itemId);
      notesByItemKey.delete(key);
      notesTopics.delete(key);
    });
  }
  listsById.delete(listId);
  itemsByListId.delete(listId);
  itemsTopics.delete(listId);
  listsTopic.publish();
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/services/mockStore.test.js`
Expected: PASS (all tests, including the new cascade test; the old `hasItems` test is gone)

- [ ] **Step 5: Commit**

```bash
git add src/services/mockStore.js src/services/mockStore.test.js
git commit -m "feat: cascade-delete items and notes when deleting a list in the mock store"
```

---

### Task 2: Cascade delete in the real Firestore layer, with batch chunking

**Files:**
- Modify: `src/services/lists.real.js`
- Create: `src/services/lists.real.test.js`

**Interfaces:**
- Produces: `deleteList(listId)` (unchanged async signature) now: fetches all items in `lists/{listId}/items`, fetches each item's `notes` subcollection, batch-deletes all note docs (chunked to ≤500 ops/batch), batch-deletes all item docs (chunked), then `deleteDoc`s the list doc last.
- Removes: `hasItems(listId)` export.

- [ ] **Step 1: Write the failing tests**

Create `src/services/lists.real.test.js`. This follows the same firebase/firestore-mocking pattern as `src/services/catalog.real.test.js` (mock the SDK primitives directly, since this logic isn't reachable through `ListsContext.test.jsx`, which mocks `../services/lists` wholesale):

```js
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("firebase/firestore", () => ({
  collection: vi.fn((db, ...segments) => ({
    __type: "collection",
    path: segments.join("/"),
  })),
  doc: vi.fn((db, ...segments) => ({
    __type: "doc",
    path: segments.join("/"),
  })),
  getDocs: vi.fn(),
  deleteDoc: vi.fn(),
  writeBatch: vi.fn(),
}));
vi.mock("../firebase", () => ({ getFirebaseDb: vi.fn(() => ({})) }));

import { getDocs, deleteDoc, writeBatch } from "firebase/firestore";
import { deleteList } from "./lists.real";

function snapshot(docs) {
  return { forEach: (cb) => docs.forEach(cb) };
}

function docRef(path) {
  return { __type: "doc", path };
}

// Builds a fake items collection (with `notesByItem[id]` note counts) and
// wires `getDocs` to answer both the items query and each item's notes
// query, keyed by the collection path `lists.real.js` requests.
function seedItemsWithNotes(listId, notesByItem) {
  const itemIds = Object.keys(notesByItem);
  getDocs.mockImplementation(async (colRef) => {
    if (colRef.path === `lists/${listId}/items`) {
      return snapshot(
        itemIds.map((id) => ({
          id,
          ref: docRef(`lists/${listId}/items/${id}`),
        })),
      );
    }
    const match = colRef.path.match(
      new RegExp(`^lists/${listId}/items/(.+)/notes$`),
    );
    if (match) {
      const [, itemId] = match;
      const noteCount = notesByItem[itemId];
      return snapshot(
        Array.from({ length: noteCount }, (_, i) => ({
          id: `note-${itemId}-${i}`,
          ref: docRef(`${colRef.path}/note-${itemId}-${i}`),
        })),
      );
    }
    throw new Error(`unexpected getDocs call for path "${colRef.path}"`);
  });
  return itemIds;
}

let callLog;
let batchCommits;

beforeEach(() => {
  callLog = [];
  batchCommits = [];
  writeBatch.mockReset();
  writeBatch.mockImplementation(() => {
    const deletedPaths = [];
    return {
      delete: (ref) => deletedPaths.push(ref.path),
      commit: vi.fn(async () => {
        batchCommits.push(deletedPaths);
        callLog.push({ type: "commit", count: deletedPaths.length });
      }),
    };
  });
  deleteDoc.mockReset();
  deleteDoc.mockImplementation(async (ref) => {
    callLog.push({ type: "deleteDoc", path: ref.path });
  });
  getDocs.mockReset();
});

describe("lists.real deleteList cascade", () => {
  it("deletes every item's notes, then every item, then the list doc last", async () => {
    seedItemsWithNotes("list-1", { "item-a": 1, "item-b": 2 });

    await deleteList("list-1");

    const allDeletedPaths = batchCommits.flat();
    const noteDeletes = allDeletedPaths.filter((p) => p.includes("/notes/"));
    const itemDeletes = allDeletedPaths.filter((p) => !p.includes("/notes/"));
    expect(noteDeletes).toHaveLength(3);
    expect(itemDeletes.sort()).toEqual([
      "lists/list-1/items/item-a",
      "lists/list-1/items/item-b",
    ]);
    expect(callLog[callLog.length - 1]).toEqual({
      type: "deleteDoc",
      path: "lists/list-1",
    });
  });

  it("chunks note deletes across multiple batches to stay under the 500-op limit", async () => {
    seedItemsWithNotes("list-2", { "item-a": 300, "item-b": 300 });

    await deleteList("list-2");

    const noteCommits = batchCommits.filter((paths) =>
      paths.every((p) => p.includes("/notes/")),
    );
    expect(noteCommits).toHaveLength(2);
    expect(noteCommits[0]).toHaveLength(500);
    expect(noteCommits[1]).toHaveLength(100);
  });

  it("deletes the list doc even when it has no items", async () => {
    seedItemsWithNotes("list-3", {});

    await deleteList("list-3");

    expect(batchCommits).toHaveLength(0);
    expect(deleteDoc).toHaveBeenCalledWith({
      __type: "doc",
      path: "lists/list-3",
    });
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/services/lists.real.test.js`
Expected: FAIL — current `deleteList` only calls `deleteDoc` on the list itself; `getDocs`/`writeBatch` are never invoked, so `batchCommits` stays empty and the first two assertions fail.

- [ ] **Step 3: Implement cascade delete with chunked batching, remove `hasItems`**

In `src/services/lists.real.js`, replace:

```js
export async function hasItems(listId) {
  const itemsSnap = await getDocs(
    collection(getFirebaseDb(), "lists", listId, "items"),
  );
  return !itemsSnap.empty;
}

export async function deleteList(listId) {
  await deleteDoc(doc(getFirebaseDb(), "lists", listId));
}
```

with:

```js
const FIRESTORE_BATCH_LIMIT = 500;

async function deleteRefsInChunks(db, refs) {
  for (let i = 0; i < refs.length; i += FIRESTORE_BATCH_LIMIT) {
    const batch = writeBatch(db);
    refs
      .slice(i, i + FIRESTORE_BATCH_LIMIT)
      .forEach((ref) => batch.delete(ref));
    // eslint-disable-next-line no-await-in-loop
    await batch.commit();
  }
}

export async function deleteList(listId) {
  const db = getFirebaseDb();
  const itemsSnap = await getDocs(
    collection(db, "lists", listId, "items"),
  );

  const itemRefs = [];
  const itemIds = [];
  itemsSnap.forEach((itemDoc) => {
    itemRefs.push(itemDoc.ref);
    itemIds.push(itemDoc.id);
  });

  const noteRefs = [];
  await Promise.all(
    itemIds.map(async (itemId) => {
      const notesSnap = await getDocs(
        collection(db, "lists", listId, "items", itemId, "notes"),
      );
      notesSnap.forEach((noteDoc) => noteRefs.push(noteDoc.ref));
    }),
  );

  await deleteRefsInChunks(db, noteRefs);
  await deleteRefsInChunks(db, itemRefs);
  await deleteDoc(doc(db, "lists", listId));
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/services/lists.real.test.js`
Expected: PASS (all 3 tests)

- [ ] **Step 5: Commit**

```bash
git add src/services/lists.real.js src/services/lists.real.test.js
git commit -m "feat: cascade-delete items and notes in Firestore when deleting a list, chunked under the 500-op batch limit"
```

---

### Task 3: Remove the empty-list gate from `ListsContext` and the service barrel

**Files:**
- Modify: `src/contexts/ListsContext.jsx`
- Modify: `src/contexts/ListsContext.test.jsx`
- Modify: `src/services/lists.js`
- Modify: `src/services/lists.mock.js`
- Modify: `src/locales/sk.json`
- Modify: `src/locales/en.json`

**Interfaces:**
- Consumes: `deleteList(listId)` from `../services/lists` (Task 1/2's cascade-deleting implementation).
- Produces: `useLists()` context value drops `canDeleteList`; `deleteList(listId)` now always calls the service layer and never sets `list.notEmpty` on the context's `listsError`. Task 5 (`ListDetailsPage`) relies on `deleteList` being unconditional and on `canDeleteList` no longer existing.
- Removes: `list.notEmpty` locale key (no longer reachable — the UI decides warning-vs-confirm itself, from `items`, before calling `deleteList`).

- [ ] **Step 1: Update the failing/obsolete tests first**

In `src/contexts/ListsContext.test.jsx`:

Remove `hasItems` from the `../services/lists` import list (currently line 13) and from the `vi.mock("../services/lists", ...)` factory (currently line 35), and remove `hasItems.mockReset();` from the `beforeEach` (currently line 77).

Remove the `CanDeleteListProbe` function entirely (currently lines 132–147):

```js
function CanDeleteListProbe({ listId, listName }) {
  const { selectList, canDeleteList, listsError } = useLists();
  const [result, setResult] = useState(null);
  return (
    <div>
      <button type="button" onClick={() => selectList(listId, listName)}>
        select
      </button>
      <button type="button" onClick={() => setResult(canDeleteList(listId))}>
        check
      </button>
      <span data-testid="result">{String(result)}</span>
      <span data-testid="error">{listsError ?? ""}</span>
    </div>
  );
}
```

Replace the `"ListsContext deleteList"` describe block (currently lines 277–294):

```js
describe("ListsContext deleteList", () => {
  it("surfaces the translated not-empty error with the interpolated list name", async () => {
    hasItems.mockResolvedValueOnce(true);

    render(
      <ListsProvider>
        <DeleteListProbe listId="list-1" />
      </ListsProvider>,
    );
    emitLists({ "list-1": { listName: "Nákup" } });

    await userEvent.click(screen.getByText("delete"));

    expect(screen.getByTestId("error")).toHaveTextContent(
      'Zoznam "Nákup" nie je prázdny. Pred zmazaním zoznamu vymažte položky.',
    );
  });
});
```

with:

```js
describe("ListsContext deleteList", () => {
  it("deletes a list without checking whether it has items", async () => {
    deleteList.mockResolvedValueOnce(undefined);

    render(
      <ListsProvider>
        <DeleteListProbe listId="list-1" />
      </ListsProvider>,
    );
    emitLists({ "list-1": { listName: "Nákup" } });

    await userEvent.click(screen.getByText("delete"));

    expect(deleteList).toHaveBeenCalledWith("list-1");
    expect(screen.getByTestId("error")).toHaveTextContent("");
  });
});
```

Remove the whole `"ListsContext canDeleteList"` describe block that follows it (currently lines 315–349):

```js
describe("ListsContext canDeleteList", () => {
  it("returns false and sets the translated not-empty error for a list with items", async () => {
    render(
      <ListsProvider>
        <CanDeleteListProbe listId="list-1" listName="Nákup" />
      </ListsProvider>,
    );
    emitLists({ "list-1": { listName: "Nákup" } });
    await userEvent.click(screen.getByText("select"));
    emitItems({ "item-1": { listItemText: "Mlieko", listItemDone: false } });

    await userEvent.click(screen.getByText("check"));

    expect(screen.getByTestId("result")).toHaveTextContent("false");
    expect(screen.getByTestId("error")).toHaveTextContent(
      'Zoznam "Nákup" nie je prázdny. Pred zmazaním zoznamu vymažte položky.',
    );
  });

  it("returns true and sets no error for an empty list", async () => {
    render(
      <ListsProvider>
        <CanDeleteListProbe listId="list-1" listName="Nákup" />
      </ListsProvider>,
    );
    emitLists({ "list-1": { listName: "Nákup" } });
    await userEvent.click(screen.getByText("select"));
    emitItems({});

    await userEvent.click(screen.getByText("check"));

    expect(screen.getByTestId("result")).toHaveTextContent("true");
    expect(screen.getByTestId("error")).toHaveTextContent("");
  });
});
```

(Leave the `DeleteListProbe` function as-is — it's still used by the rewritten test above.)

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/contexts/ListsContext.test.jsx -t "ListsContext deleteList"`
Expected: FAIL — `deleteList` in `ListsContext.jsx` still awaits `hasItems` and sets the not-empty error, so `screen.getByTestId("error")` is not empty, and `deleteList` (the service mock) is never called because `hasItems` isn't mocked to resolve `false`.

- [ ] **Step 3: Remove the gate from `ListsContext.jsx`**

In `src/contexts/ListsContext.jsx`, remove `hasItems` from the import block (currently line 19):

```js
  findUserByEmail,
  hasItems,
  markItemDone as serviceMarkItemDone,
```

becomes:

```js
  findUserByEmail,
  markItemDone as serviceMarkItemDone,
```

Replace `deleteList` and `canDeleteList` (currently lines 202–227):

```js
  const deleteList = async (listId) => {
    const listHasItems = await hasItems(listId);
    if (listHasItems) {
      const listName = lists?.[listId]?.listName || listId;
      setListsError(t("list.notEmpty", { name: listName }));
      return;
    }

    await serviceDeleteList(listId);

    if (currentListId === listId) {
      setCurrentListId(null);
      setCurrentListName(null);
      setItems(null);
    }
  };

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

with:

```js
  const deleteList = async (listId) => {
    await serviceDeleteList(listId);

    if (currentListId === listId) {
      setCurrentListId(null);
      setCurrentListName(null);
      setItems(null);
    }
  };
```

Remove `canDeleteList,` from the `value` object (currently line 376, right after `deleteList,`).

- [ ] **Step 4: Remove `hasItems` from the service barrel and mock wrapper**

In `src/services/lists.js`, remove `hasItems,` from the destructured export list (currently line 11).

In `src/services/lists.mock.js`, remove:

```js
export async function hasItems(listId) {
  return store.hasItems(listId);
}
```

- [ ] **Step 5: Remove the now-unreachable `list.notEmpty` locale key**

In `src/locales/sk.json`, remove line 56:
```json
  "list.notEmpty": "Zoznam \"{{name}}\" nie je prázdny. Pred zmazaním zoznamu vymažte položky.",
```

In `src/locales/en.json`, remove the matching line 56:
```json
  "list.notEmpty": "The list \"{{name}}\" is not empty. Delete its items before deleting the list.",
```

- [ ] **Step 6: Run the full test suite to verify it passes**

Run: `npx vitest run`
Expected: PASS. Note `src/App.test.jsx` and `src/pages/ListDetailsPage.test.jsx` still mock `canDeleteList: vi.fn()` on their `useLists()` stub — this is harmless (an extra unused key on a plain mock object) and does not need to change here; Task 5 touches `ListDetailsPage.jsx`/`.test.jsx` directly and cleans it up there.

- [ ] **Step 7: Commit**

```bash
git add src/contexts/ListsContext.jsx src/contexts/ListsContext.test.jsx src/services/lists.js src/services/lists.mock.js src/locales/sk.json src/locales/en.json
git commit -m "feat: remove the empty-list delete restriction from ListsContext"
```

---

### Task 4: `DeleteListWarningModal` component

**Files:**
- Create: `src/components/modals/DeleteListWarningModal.jsx`
- Create: `src/components/modals/DeleteListWarningModal.test.jsx`
- Modify: `src/locales/sk.json`
- Modify: `src/locales/en.json`

**Interfaces:**
- Produces: `DeleteListWarningModal({ visible, listName, itemCount, doneCount, undoneCount, cancel, onContinue })` — a modal styled like `DeleteModal` (same `Modal` wrapper, same `Title`/`Message`/`ButtonRow` shapes) that renders the item-count breakdown and offers Cancel (`common.cancel`, `btnType="ghost"`) / Continue (`deleteListWarning.continue`, default button) buttons. Task 5 renders this alongside `DeleteModal` in `ListDetailsPage`, gated on a new `listDeleteStep` state value of `"warning"`.

- [ ] **Step 1: Add the locale keys**

In `src/locales/sk.json`, insert after `"deleteModal.delete": "Zmazať",` (currently line 68):

```json
  "deleteListWarning.title": "Zoznam obsahuje položky",
  "deleteListWarning.body": "Zoznam \"{{name}}\" obsahuje {{count}} položiek (hotovo: {{done}}, nehotovo: {{undone}}). Zmazaním zoznamu sa natrvalo vymažú aj všetky jeho položky a poznámky k nim. Položky vo vašom katalógu tým nebudú ovplyvnené — zostanú dostupné pre ostatné zoznamy.",
  "deleteListWarning.continue": "Pokračovať",
```

In `src/locales/en.json`, insert after the matching `"deleteModal.delete": "Delete",` line:

```json
  "deleteListWarning.title": "The list contains items",
  "deleteListWarning.body": "The list \"{{name}}\" contains {{count}} items (done: {{done}}, not done: {{undone}}). Deleting the list will permanently delete its items and any notes on them too. Your catalog items are not affected — they remain available for other lists.",
  "deleteListWarning.continue": "Continue",
```

- [ ] **Step 2: Write the failing component test**

Create `src/components/modals/DeleteListWarningModal.test.jsx`:

```jsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../../i18n";
import theme from "../../theme";
import DeleteListWarningModal from "./DeleteListWarningModal";

function renderModal(props) {
  return render(
    <ThemeProvider theme={theme}>
      <DeleteListWarningModal {...props} />
    </ThemeProvider>,
  );
}

const baseProps = {
  visible: true,
  listName: "Nákup",
  itemCount: 5,
  doneCount: 2,
  undoneCount: 3,
  cancel: () => {},
  onContinue: () => {},
};

describe("DeleteListWarningModal", () => {
  it("renders nothing when not visible", () => {
    renderModal({ ...baseProps, visible: false });
    expect(
      screen.queryByText("Zoznam obsahuje položky"),
    ).not.toBeInTheDocument();
  });

  it("renders the title and the item-count breakdown", () => {
    renderModal(baseProps);

    expect(screen.getByText("Zoznam obsahuje položky")).toBeInTheDocument();
    expect(
      screen.getByText(/Zoznam "Nákup" obsahuje 5 položiek/),
    ).toBeInTheDocument();
    expect(screen.getByText(/hotovo: 2, nehotovo: 3/)).toBeInTheDocument();
  });

  it("calls onContinue and cancel handlers", async () => {
    const cancel = vi.fn();
    const onContinue = vi.fn();
    renderModal({ ...baseProps, cancel, onContinue });

    await userEvent.click(screen.getByText("Pokračovať"));
    expect(onContinue).toHaveBeenCalledTimes(1);

    await userEvent.click(screen.getByText("Zrušiť"));
    expect(cancel).toHaveBeenCalledTimes(1);
  });
});
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `npx vitest run src/components/modals/DeleteListWarningModal.test.jsx`
Expected: FAIL with a module-not-found error for `./DeleteListWarningModal`.

- [ ] **Step 4: Implement the component**

Create `src/components/modals/DeleteListWarningModal.jsx`:

```jsx
import React from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import Button from "../ui/Button";
import Modal from "../ui/Modal";

const Title = styled.h3`
  font-family: ${(props) => props.theme.font.display};
  margin: 0 0 12px;
  font-size: 1.05rem;
  color: ${(props) => props.theme.colors.text};
`;

const Message = styled.div`
  color: ${(props) => props.theme.colors.text};
  font-size: 0.95rem;
  margin-bottom: 16px;
`;

const ButtonRow = styled.div`
  display: flex;
  justify-content: flex-end;
  gap: 8px;
`;

function DeleteListWarningModal({
  visible,
  listName,
  itemCount,
  doneCount,
  undoneCount,
  cancel,
  onContinue,
}) {
  const { t } = useTranslation();

  if (!visible) return null;

  return (
    <Modal onClose={cancel}>
      <Title>{t("deleteListWarning.title")}</Title>
      <Message>
        {t("deleteListWarning.body", {
          name: listName,
          count: itemCount,
          done: doneCount,
          undone: undoneCount,
        })}
      </Message>
      <ButtonRow>
        <Button visible btnType="ghost" clicked={cancel}>
          {t("common.cancel")}
        </Button>
        <Button visible clicked={onContinue}>
          {t("deleteListWarning.continue")}
        </Button>
      </ButtonRow>
    </Modal>
  );
}

export default DeleteListWarningModal;
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `npx vitest run src/components/modals/DeleteListWarningModal.test.jsx`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/components/modals/DeleteListWarningModal.jsx src/components/modals/DeleteListWarningModal.test.jsx src/locales/sk.json src/locales/en.json
git commit -m "feat: add DeleteListWarningModal for the non-empty list delete flow"
```

---

### Task 5: Wire the 2-step delete flow into `ListDetailsPage`

**Files:**
- Modify: `src/pages/ListDetailsPage.jsx`
- Modify: `src/pages/ListDetailsPage.test.jsx`
- Modify: `src/App.test.jsx`

**Interfaces:**
- Consumes: `deleteList` from `useLists()` (Task 3's unconditional version), `DeleteListWarningModal` (Task 4).
- Produces: clicking the delete icon on a list with items opens `DeleteListWarningModal` first; "Pokračovať" advances to the existing `DeleteModal`; on an empty list, `DeleteModal` opens directly (current behavior, per spec "Empty lists: unchanged").

- [ ] **Step 1: Update the mocks and write the failing tests**

In `src/pages/ListDetailsPage.test.jsx`, remove `canDeleteList: vi.fn(() => true),` from `baseLists` (currently line 50) — it's no longer part of the context.

Add a new `describe` block (place it after the existing `"shows share, delete and edit icons for the owner"` test, i.e. after line 254):

```js
describe("ListDetailsPage list deletion", () => {
  const ownerLists = { list1: LIST };

  it("opens the confirm-delete modal directly for an empty list", async () => {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: ownerLists,
      items: {},
      findListBySlug: findListBySlugFor(ownerLists),
    });
    useCatalog.mockReturnValue(baseCatalog);
    useNavigate.mockReturnValue(vi.fn());

    renderAt("/list-editor/user-1/nakup");

    await userEvent.click(screen.getByLabelText("Zmazať zoznam"));

    expect(screen.getByText("Potvrdiť zmazanie")).toBeInTheDocument();
    expect(
      screen.queryByText("Zoznam obsahuje položky"),
    ).not.toBeInTheDocument();
  });

  it("opens the warning modal first for a list with items, then the confirm modal on Continue", async () => {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: ownerLists,
      items: {
        "item-1": { listItemText: "Mlieko", listItemDone: true },
        "item-2": { listItemText: "Chlieb", listItemDone: false },
      },
      findListBySlug: findListBySlugFor(ownerLists),
    });
    useCatalog.mockReturnValue(baseCatalog);
    useNavigate.mockReturnValue(vi.fn());

    renderAt("/list-editor/user-1/nakup");

    await userEvent.click(screen.getByLabelText("Zmazať zoznam"));

    expect(screen.getByText("Zoznam obsahuje položky")).toBeInTheDocument();
    expect(
      screen.getByText(/hotovo: 1, nehotovo: 1/),
    ).toBeInTheDocument();
    expect(screen.queryByText("Potvrdiť zmazanie")).not.toBeInTheDocument();

    await userEvent.click(screen.getByText("Pokračovať"));

    expect(screen.getByText("Potvrdiť zmazanie")).toBeInTheDocument();
    expect(
      screen.queryByText("Zoznam obsahuje položky"),
    ).not.toBeInTheDocument();
  });

  it("calls deleteList and navigates away after confirming, for a list with items", async () => {
    const deleteList = vi.fn().mockResolvedValue(undefined);
    const navigate = vi.fn();
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: ownerLists,
      items: { "item-1": { listItemText: "Mlieko", listItemDone: false } },
      deleteList,
      findListBySlug: findListBySlugFor(ownerLists),
    });
    useCatalog.mockReturnValue(baseCatalog);
    useNavigate.mockReturnValue(navigate);

    renderAt("/list-editor/user-1/nakup");

    await userEvent.click(screen.getByLabelText("Zmazať zoznam"));
    await userEvent.click(screen.getByText("Pokračovať"));
    await userEvent.click(screen.getByRole("button", { name: "Zmazať", exact: true }));

    expect(deleteList).toHaveBeenCalledWith("list1");
    expect(navigate).toHaveBeenCalledWith("/list-editor");
  });
});
```

This block needs `LIST` and `findListBySlugFor` already defined earlier in the file — confirm they're in scope (they are, at module level).

In `src/App.test.jsx`, remove `canDeleteList: vi.fn(),` from the `useLists` mock (currently line 25).

- [ ] **Step 2: Run the new tests to verify they fail**

Run: `npx vitest run src/pages/ListDetailsPage.test.jsx -t "list deletion"`
Expected: FAIL — clicking "Zmazať zoznam" currently opens `DeleteModal` unconditionally (there's no warning step and no `canDeleteList` gate change yet), so `"Zoznam obsahuje položky"` is never rendered.

- [ ] **Step 3: Implement the 2-step flow in `ListDetailsPage.jsx`**

Add the import (next to the existing `DeleteModal` import):

```js
import DeleteListWarningModal from "../components/modals/DeleteListWarningModal";
```

Replace the `isDeletingList` state (currently line 224):

```js
  const [isDeletingList, setIsDeletingList] = useState(false);
```

with:

```js
  const [listDeleteStep, setListDeleteStep] = useState(null); // null | "warning" | "confirm"
```

Replace the list-delete handlers (currently lines 511–529):

```js
  const listDeleteClickHandler = () => {
    setLocalError(null);
    clearListsError();
    if (canDeleteList(list.id)) {
      setIsDeletingList(true);
    }
  };

  const listDeleteConfirmedHandler = async () => {
    try {
      await deleteList(list.id);
      navigate("/list-editor");
    } catch (err) {
      setLocalError(err.message);
    }
    setIsDeletingList(false);
  };

  const listDeleteCanceledHandler = () => setIsDeletingList(false);
```

with:

```js
  const listDeleteClickHandler = () => {
    setLocalError(null);
    clearListsError();
    const itemCount = items ? Object.keys(items).length : 0;
    setListDeleteStep(itemCount > 0 ? "warning" : "confirm");
  };

  const listDeleteWarningContinueHandler = () => setListDeleteStep("confirm");

  const listDeleteConfirmedHandler = async () => {
    try {
      await deleteList(list.id);
      navigate("/list-editor");
    } catch (err) {
      setLocalError(err.message);
    }
    setListDeleteStep(null);
  };

  const listDeleteCanceledHandler = () => setListDeleteStep(null);
```

Remove `canDeleteList,` from the `useLists()` destructure (currently line 95).

In the render section, just above where the item-count breakdown is needed (right before the `return (` block, currently line 559), add:

```js
  const listItemsArray = items ? Object.values(items) : [];
  const listDoneCount = listItemsArray.filter((i) => i.listItemDone).length;
  const listUndoneCount = listItemsArray.length - listDoneCount;
```

Replace the `<DeleteModal ... />` block (currently lines 600–605):

```jsx
      <DeleteModal
        visible={isDeletingList}
        confirm={listDeleteConfirmedHandler}
        cancel={listDeleteCanceledHandler}
        listDeleting={list.listName}
      />
```

with:

```jsx
      <DeleteListWarningModal
        visible={listDeleteStep === "warning"}
        listName={list.listName}
        itemCount={listItemsArray.length}
        doneCount={listDoneCount}
        undoneCount={listUndoneCount}
        cancel={listDeleteCanceledHandler}
        onContinue={listDeleteWarningContinueHandler}
      />

      <DeleteModal
        visible={listDeleteStep === "confirm"}
        confirm={listDeleteConfirmedHandler}
        cancel={listDeleteCanceledHandler}
        listDeleting={list.listName}
      />
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/pages/ListDetailsPage.test.jsx src/App.test.jsx`
Expected: PASS

- [ ] **Step 5: Run the full unit/component suite and lint**

Run: `npm test && npm run lint`
Expected: both PASS

- [ ] **Step 6: Commit**

```bash
git add src/pages/ListDetailsPage.jsx src/pages/ListDetailsPage.test.jsx src/App.test.jsx
git commit -m "feat: show a warning step before confirming deletion of a list with items"
```

---

### Task 6: E2E scenario

**Files:**
- Modify: `e2e/route-to-list-details.spec.js`

**Interfaces:**
- Consumes: the full stack built in Tasks 1–5, running against `dev:mock` (Playwright starts it automatically per `playwright.config.js`).

- [ ] **Step 1: Write the E2E scenario**

Add to `e2e/route-to-list-details.spec.js`, after the existing `"deleting an empty list from the detail view returns to the overview"` test (which already covers the empty-list path unchanged — leave it as-is). Creates its own throwaway list (rather than reusing seeded lists like "Nákup", which other e2e specs depend on being present across the shared mock-store process):

```js
  test("deleting a list with items shows the warning step, then the confirm step, and removes the list and its items", async ({
    page,
  }) => {
    await login(page, ALICE);

    await page.getByRole("button", { name: "Vytvoriť nový zoznam" }).click();
    await page.getByRole("textbox").fill("Zoznam na zmazanie");
    await page.getByRole("button", { name: "Pridať zoznam" }).click();
    await page.click("text=Zoznam na zmazanie");
    await page.waitForURL("**/list-editor/mock-alice/zoznam-na-zmazanie");

    // Add two items; each triggers a save-to-catalog prompt since neither
    // matches anything in Alice's catalog — skip both to keep this list's
    // items out of the catalog, so a later untouched-catalog check is
    // meaningful.
    await page
      .getByRole("button", { name: "Pridať novú položku do zoznamu" })
      .click();
    await page.fill("textarea", "Testovacia položka 1");
    await page.click('button:has-text("Pridať")');
    await page.getByRole("button", { name: "Preskočiť" }).click();

    await page
      .getByRole("button", { name: "Pridať novú položku do zoznamu" })
      .click();
    await page.fill("textarea", "Testovacia položka 2");
    await page.click('button:has-text("Pridať")');
    await page.getByRole("button", { name: "Preskočiť" }).click();

    // Mark one item done, and add a note to the other, so the delete
    // warning has both a nonzero done/undone split and a note to cascade.
    const item1Row = page
      .locator("text=Testovacia položka 1")
      .locator("xpath=../..");
    await item1Row
      .getByRole("checkbox", { name: "mark list item as done" })
      .click();

    const item2Row = page
      .locator("text=Testovacia položka 2")
      .locator("xpath=../..");
    await item2Row.getByRole("button", { name: "diskusia k položke" }).click();
    await page.getByPlaceholder("Napíšte poznámku...").fill("Skús eshop X");
    await page.getByText("Pridať poznámku").click();
    await expect(
      page.getByPlaceholder("Napíšte poznámku..."),
    ).toHaveCount(0);

    await page.getByLabel("Zmazať zoznam").click();

    const warningDialog = page.getByText("Zoznam obsahuje položky");
    await expect(warningDialog).toBeVisible();
    await expect(page.getByText(/hotovo: 1, nehotovo: 1/)).toBeVisible();

    await page.getByRole("button", { name: "Pokračovať" }).click();
    await expect(warningDialog).toHaveCount(0);

    const confirmDialog = page.getByText(/Naozaj chcete zmazať/);
    await expect(confirmDialog).toBeVisible();

    await page.getByRole("button", { name: "Zmazať", exact: true }).click();

    await page.waitForURL("**/list-editor");
    await expect(page.getByText("Zoznam na zmazanie")).toHaveCount(0);

    // Neither item was ever saved to the catalog, so re-adding either name
    // to a different list still offers the save-to-catalog prompt instead
    // of silently finding it — confirming the deleted list's items didn't
    // leak into (or get pulled from) the shared catalog.
    await page.getByRole("button", { name: "Vytvoriť nový zoznam" }).click();
    await page.getByRole("textbox").fill("Overovací zoznam");
    await page.getByRole("button", { name: "Pridať zoznam" }).click();
    await page.click("text=Overovací zoznam");
    await page.waitForURL("**/list-editor/mock-alice/overovaci-zoznam");
    await page
      .getByRole("button", { name: "Pridať novú položku do zoznamu" })
      .click();
    await page.fill("textarea", "Testovacia položka 1");
    await page.click('button:has-text("Pridať")');
    await expect(page.getByText(/do katalógu\?/)).toBeVisible();
  });
```

- [ ] **Step 2: Run the E2E test to verify it fails**

Run: `npx playwright test route-to-list-details -g "deleting a list with items"`
Expected: FAIL before Tasks 1–5 land (there is currently no warning step, and non-empty lists can't be deleted at all — `canDeleteList` blocks the click). Once run against the branch with Tasks 1–5 already applied (this task is sequenced last), it should already pass on the first run; this step is about confirming the assertions actually exercise the new UI, not about seeing a red run first. If it passes immediately, temporarily comment out the `DeleteListWarningModal` render in `ListDetailsPage.jsx`, confirm the test now fails on the warning-dialog assertion, then restore it — this is the "did the test just not test anything" sanity check now that Tasks 1–5 are already done.

- [ ] **Step 3: Confirm the test passes**

Run: `npx playwright test route-to-list-details -g "deleting a list with items"`
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add e2e/route-to-list-details.spec.js
git commit -m "test: add e2e coverage for deleting a list with items"
```

---

### Task 7: Version bump and final verification

**Files:**
- Modify: `package.json`

- [ ] **Step 1: Bump the version**

In `package.json`, change:

```json
  "version": "0.22.17",
```

to:

```json
  "version": "0.22.18",
```

- [ ] **Step 2: Run the full verification suite**

Run: `npm test && npm run lint && npm run build`
Expected: all PASS

Run: `npm run test:e2e`
Expected: PASS (this runs the entire `e2e/` suite, not just the new scenario — confirms nothing else regressed, e.g. that other specs relying on the seeded "Nákup" list are unaffected since Task 6 used a throwaway list)

- [ ] **Step 3: Commit**

```bash
git add package.json
git commit -m "chore: bump version to 0.22.18"
```

---

## Self-Review Notes

- **Spec coverage:** restriction removal → Task 3; empty-list unchanged path → Task 5 (verified by the "opens the confirm-delete modal directly" test) + the pre-existing e2e test left untouched; 2-step warning/confirm flow and copy → Tasks 4–5; cascade delete ordering (notes → items → list doc last) and Firestore rule compatibility → Task 2; mock store parity → Task 1; `hasItems` cleanup → Tasks 1–3; locale removal of `list.notEmpty` → Task 3; unit tests for warning modal + `DeleteModal` unaffected → Task 4 + Task 5's empty-list test; `ListsContext`/service-layer cascade + batching tests → Tasks 1–2; e2e scenario → Task 6; version bump → Task 7.
- No placeholders: every step above has full, exact code (no "similar to Task N", no TODOs).
- Type/name consistency checked: `DeleteListWarningModal` prop names (`listName`, `itemCount`, `doneCount`, `undoneCount`, `cancel`, `onContinue`) are identical between its Task 4 definition, its Task 4 test, and its Task 5 usage site in `ListDetailsPage.jsx`. `listDeleteStep` values (`null`/`"warning"`/`"confirm"`) are consistent between the handlers and the two modal `visible` props in Task 5.
