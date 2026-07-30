# List deletion: show "not empty" error immediately Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When a user clicks delete on a non-empty list, show the "list is not empty" error immediately, without ever opening the delete-confirmation modal (GitHub issue #46).

**Architecture:** Add a synchronous `canDeleteList(listId)` to `ListsContext`, which checks the already-loaded `items` state (no Firestore call needed, since the delete action is only ever available for the currently-selected list) and sets `listsError` as a side effect if non-empty. `ListEditorPage`'s click handler calls it before deciding whether to open the confirm modal.

**Tech Stack:** React 18, Vitest + React Testing Library, react-i18next.

## Global Constraints

- Only the non-empty case changes. The empty-list confirm-then-delete flow is unchanged.
- Reuse the existing `listsError` state and the existing `list.notEmpty` translation key (already present in both `src/locales/sk.json` and `src/locales/en.json`) — no new translation keys.
- `ListsContext.deleteList`'s existing Firestore-backed `hasItems()` re-check (run on confirm) stays unchanged, as a defense-in-depth safety net for the rare race where a collaborator adds an item to a shared list between click and confirm.
- Every task that touches testable logic must add or update tests in the same task (`npm test` must pass after every task).
- Bump `package.json` version in the final task — every PR bumps version, no exceptions.

---

### Task 1: `ListsContext` — add `canDeleteList(listId)`

**Files:**
- Modify: `src/contexts/ListsContext.jsx`
- Modify: `src/contexts/ListsContext.test.jsx`

**Interfaces:**
- Consumes: existing `items`, `lists`, `setListsError`, `t` (all already in scope in `ListsProvider`).
- Produces: `canDeleteList(listId) => boolean`, exported from `useLists()`. Sets `listsError` (translated `list.notEmpty` message) as a side effect when it returns `false`. Consumed by Task 2 (`ListEditorPage`).

- [ ] **Step 1: Write the failing tests**

In `src/contexts/ListsContext.test.jsx`, first update the `subscribeToItems` mock setup to capture its `onNext` callback (needed to simulate items loading for a selected list), and add an `emitItems` helper next to the existing `emitLists`:

Replace the top-of-file `let latestListsOnNext;` declaration and the `beforeEach` block with:

```jsx
let latestListsOnNext;
let latestItemsOnNext;

beforeEach(() => {
  latestListsOnNext = null;
  latestItemsOnNext = null;

  subscribeToLists.mockReset();
  subscribeToLists.mockImplementation((uid, onNext) => {
    latestListsOnNext = onNext;
    return () => {};
  });

  subscribeToItems.mockReset();
  subscribeToItems.mockImplementation((listId, onNext) => {
    latestItemsOnNext = onNext;
    return () => {};
  });

  hasItems.mockReset();
  deleteList.mockReset();
  findUserByEmail.mockReset();
  shareList.mockReset();
});
```

Add the `emitItems` helper right after the existing `emitLists` function:

```jsx
function emitItems(items) {
  act(() => {
    latestItemsOnNext(items);
  });
}
```

Add a new probe component right after `DeleteListProbe`, and add `useState` to the existing `react` import at the top of the file (the file currently has no React import at all — add `import { useState } from "react";` as a new import line):

```jsx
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

Add a new `describe` block at the end of the file:

```jsx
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

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- ListsContext.test.jsx`
Expected: FAIL — `canDeleteList is not a function` (destructured as `undefined` from `useLists()`).

- [ ] **Step 3: Implement**

In `src/contexts/ListsContext.jsx`, add `canDeleteList` right after the existing `deleteList` function:

```jsx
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

Add `canDeleteList` to the `value` object, right after `deleteList`:

```jsx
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
    deleteList,
    canDeleteList,
    createItem,
    updateItem,
    deleteItem,
    shareList,
    removeShare,
    clearListsError,
  };
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- ListsContext.test.jsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/contexts/ListsContext.jsx src/contexts/ListsContext.test.jsx
git commit -m "Add canDeleteList to ListsContext for an immediate not-empty check"
```

---

### Task 2: `ListEditorPage` — gate the delete-list modal on `canDeleteList`

**Files:**
- Modify: `src/pages/ListEditorPage.jsx`
- Modify: `src/pages/ListEditorPage.test.jsx`

**Interfaces:**
- Consumes: `useLists().canDeleteList(listId) => boolean` (Task 1).
- Produces: no new exports — this is the integration point.

- [ ] **Step 1: Write the failing tests**

In `src/pages/ListEditorPage.test.jsx`, add `canDeleteList: vi.fn(() => true)` to the `baseLists` fixture (safe default so existing tests, none of which exercise list deletion today, keep working):

```jsx
const baseLists = {
  lists: {},
  loadingLists: false,
  currentListId: null,
  currentListName: null,
  items: null,
  loadingItems: false,
  listsError: null,
  selectList: vi.fn(),
  createList: vi.fn(),
  updateList: vi.fn(),
  deleteList: vi.fn(),
  canDeleteList: vi.fn(() => true),
  createItem: vi.fn(),
  updateItem: vi.fn(),
  deleteItem: vi.fn(),
  shareList: vi.fn(),
  removeShare: vi.fn(),
  clearListsError: vi.fn(),
};
```

Add a new `describe` block at the end of the file:

```jsx
describe("ListEditorPage list deletion", () => {
  it("shows the not-empty error immediately without opening the confirm modal", async () => {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
      canEditCatalog: true,
    });
    const canDeleteList = vi.fn(() => false);
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: { listName: "Nákup", ownerId: "user-1" } },
      currentListId: "list1",
      currentListName: "Nákup",
      items: { item1: { listItemText: "Mlieko", listItemDone: false } },
      canDeleteList,
    });
    useCatalog.mockReturnValue(baseCatalog);

    renderPage();

    await userEvent.click(screen.getByLabelText("Zmazať zoznam"));

    expect(canDeleteList).toHaveBeenCalledWith("list1");
    expect(
      screen.queryByRole("button", { name: "Zmazať", exact: true }),
    ).not.toBeInTheDocument();
  });

  it("opens the confirm modal when the list is empty", async () => {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
      canEditCatalog: true,
    });
    const canDeleteList = vi.fn(() => true);
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: { listName: "Nákup", ownerId: "user-1" } },
      currentListId: "list1",
      currentListName: "Nákup",
      items: {},
      canDeleteList,
    });
    useCatalog.mockReturnValue(baseCatalog);

    renderPage();

    await userEvent.click(screen.getByLabelText("Zmazať zoznam"));

    expect(canDeleteList).toHaveBeenCalledWith("list1");
    expect(
      screen.getByRole("button", { name: "Zmazať", exact: true }),
    ).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- ListEditorPage.test.jsx`
Expected: FAIL — the first new test fails because the confirm modal opens regardless of `canDeleteList`'s return value (it's never called yet); the second new test fails on the `canDeleteList` call assertion (never called).

- [ ] **Step 3: Implement**

In `src/pages/ListEditorPage.jsx`, add `canDeleteList` to the destructuring from `useLists()`:

```jsx
  const {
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
    deleteList,
    canDeleteList,
    createItem,
    updateItem,
    deleteItem,
    shareList,
    removeShare,
    clearListsError,
  } = useLists();
```

Replace `listDeleteClickHandler`:

```jsx
  const listDeleteClickHandler = (list) => {
    setNewListName("");
    setLocalError(null);
    setIsCreatingListItem(false);
    setEditingItem(null);
    setListModalMode(null);
    setDeletingItemId(null);
    clearListsError();
    if (canDeleteList(list[0])) {
      setDeletingListId(list[0]);
    }
  };
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- ListEditorPage.test.jsx`
Expected: PASS

- [ ] **Step 5: Run the full test suite**

Run: `npm test`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/pages/ListEditorPage.jsx src/pages/ListEditorPage.test.jsx
git commit -m "Gate the delete-list confirm modal on canDeleteList, showing the not-empty error immediately"
```

---

### Task 3: Version bump and full verification

**Files:**
- Modify: `package.json`

- [ ] **Step 1: Bump the version**

In `package.json`, change:

```json
  "version": "0.11.2",
```

to:

```json
  "version": "0.11.3",
```

(Patch bump — this is a bug fix, not a new feature.)

- [ ] **Step 2: Run the full verification suite**

Run each of these and confirm they all pass before committing:

```bash
npm run lint
npm run build
npm test
```

(`npm run test:e2e` is optional here — this fix has no dedicated e2e coverage per the spec's testing section, which scoped tests to `ListsContext.test.jsx`/`ListEditorPage.test.jsx`; run it if you want extra confidence that nothing in the existing e2e suite regressed, e.g. any spec that deletes a list.)

- [ ] **Step 3: Commit**

```bash
git add package.json
git commit -m "Bump version to 0.11.3"
```
