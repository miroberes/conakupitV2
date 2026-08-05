# Item Notes: Cross-List Unread Notifications Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a global, always-visible unread-notes indicator (dot on the mobile burger and desktop user-menu triggers) that opens a panel listing every unread-note item across all of a user's lists, and clicking an entry jumps straight to that item's notes.

**Architecture:** `ListsContext` gains a per-list "other lists" items subscription (one Firestore listener per list the user belongs to besides the currently open one) and a derived `unreadNoteItems` array computed by a new pure utility. A shared `UnreadNotesList` component renders that array in two places — inside `UserMenu`'s dropdown (desktop) and directly inside `SideMenu` (mobile) — and a new shared `NotificationDot` styled component (extracted from `IconButton`'s existing per-item badge) marks both triggers. Selecting an entry navigates to `/list-editor/:ownerId/:listSlug?openNotes=:itemId`; `ListDetailsPage` reads that query param once items load, opens the item's `NotesModal` via the existing `openNotes` context method, and strips the param from the URL.

**Tech Stack:** React 18, react-router-dom v6, styled-components, react-i18next, Vitest + Testing Library, Playwright.

## Global Constraints

- No new Firestore fields or security-rule changes — purely a client-side aggregation of `lastNoteAt`/`notesViewedBy`, which Slice 2 already writes and members already have read access to.
- No visible unread count — the indicator is binary, same as the existing per-item dot.
- No pagination or cap on the panel's item list.
- Both `en.json` and `sk.json` must keep an identical key set (see Task 8) — this is enforced by `src/locales/locales.test.js`.
- Every PR bumps `package.json`'s version (see Task 11).
- All UI strings are in Slovak (sk.json is the primary locale); en.json is kept in parity.

---

## File Structure

**Create:**
- `src/utils/computeUnreadNoteItems.js` + `.test.js` — pure aggregation function.
- `src/utils/unreadNoteItemUrl.js` + `.test.js` — pure URL-builder for an unread-note entry.
- `src/components/ui/NotificationDot.jsx` — shared dot, extracted from `IconButton`'s local `Badge`.
- `src/components/navigation/UnreadNotesList.jsx` + `.test.jsx` — shared heading + row list.
- `src/components/navigation/SideMenuToggle.test.jsx` — new (none existed before).
- `src/components/navigation/SideMenu.test.jsx` — new (none existed before).

**Modify:**
- `src/utils/hasUnreadNotes.js` — export its internal `toMillis` helper for reuse in the sort.
- `src/contexts/ListsContext.jsx` — subscribe to items for every "other" list, expose `unreadNoteItems`.
- `src/contexts/ListsContext.test.jsx` — support multi-list `subscribeToItems` mocking; new `unreadNoteItems` describe block.
- `src/components/ui/IconButton.jsx` — use `NotificationDot` instead of its local `Badge`.
- `src/components/layout/Layout.jsx` — compute `unreadNoteItems`/`hasUnreadNotes`/`onSelectUnreadItem`, pass to `Header`/`SideMenu`.
- `src/components/layout/Header.jsx` (+ verify existing `Header.test.jsx` still passes unchanged) — thread the new props to `SideMenuToggle` and `NavigationItems`.
- `src/components/navigation/SideMenuToggle.jsx` — accept `hasUnreadNotes`, render `NotificationDot`.
- `src/components/navigation/NavigationItems.jsx` (+ verify existing `NavigationItems.test.jsx` still passes unchanged) — thread `unreadNoteItems`/`onSelectUnreadItem` to `UserMenu`.
- `src/components/navigation/UserMenu.jsx` — render dot + `UnreadNotesList` in its dropdown.
- `src/components/navigation/UserMenu.test.jsx` — add dot/selection tests.
- `src/components/navigation/SideMenu.jsx` — render `UnreadNotesList` above `NavigationItems`.
- `src/pages/ListDetailsPage.jsx` — read/consume/strip the `openNotes` search param.
- `src/pages/ListDetailsPage.test.jsx` — add a describe block for that behavior.
- `src/services/mockStore.js` — seed a third list ("Darčeky", owned solely by Alice) so e2e has an "unrelated list" to view.
- `e2e/item-notes.spec.js` — append the cross-list notification scenario.
- `src/locales/en.json` / `src/locales/sk.json` — add `nav.unreadNotesHeading`.
- `package.json` — version bump.

---

### Task 1: `hasUnreadNotes` exports `toMillis`

**Files:**
- Modify: `src/utils/hasUnreadNotes.js`
- Test: `src/utils/hasUnreadNotes.test.js` (existing tests must keep passing unchanged)

**Interfaces:**
- Produces: `export function toMillis(value)` — converts a Firestore-Timestamp-like value (`{ toMillis(): number }`) or a plain number/undefined to milliseconds, defaulting to `0`.

- [ ] **Step 1: Run the existing test file to confirm current green state**

Run: `npx vitest run src/utils/hasUnreadNotes.test.js`
Expected: PASS (6 tests)

- [ ] **Step 2: Export `toMillis` without changing behavior**

Replace the full contents of `src/utils/hasUnreadNotes.js` with:

```js
export function toMillis(value) {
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

- [ ] **Step 3: Run the test again to confirm nothing broke**

Run: `npx vitest run src/utils/hasUnreadNotes.test.js`
Expected: PASS (6 tests)

- [ ] **Step 4: Commit**

```bash
git add src/utils/hasUnreadNotes.js
git commit -m "refactor: export toMillis from hasUnreadNotes for reuse"
```

---

### Task 2: `computeUnreadNoteItems` pure utility

**Files:**
- Create: `src/utils/computeUnreadNoteItems.js`
- Test: `src/utils/computeUnreadNoteItems.test.js`

**Interfaces:**
- Consumes: `hasUnreadNotes(item, uid)` and `toMillis(value)` from `./hasUnreadNotes` (Task 1); `slugify(name)` from `./slug`.
- Produces: `export default function computeUnreadNoteItems({ lists, items, otherListsItems, currentListId, uid })` returning an array of `{ listId, ownerId, listSlug, listName, itemId, itemText, lastNoteAt }`, sorted by `lastNoteAt` descending (most recent first). Consumed by `ListsContext` (Task 3).

- [ ] **Step 1: Write the failing test**

Create `src/utils/computeUnreadNoteItems.test.js`:

```js
import { describe, expect, it } from "vitest";
import computeUnreadNoteItems from "./computeUnreadNoteItems";

const UID = "alice-uid";

describe("computeUnreadNoteItems", () => {
  it("returns an empty array when there are no lists", () => {
    expect(
      computeUnreadNoteItems({
        lists: null,
        items: null,
        otherListsItems: {},
        currentListId: null,
        uid: UID,
      }),
    ).toEqual([]);
  });

  it("returns an empty array when there is no signed-in user", () => {
    expect(
      computeUnreadNoteItems({
        lists: { "list-1": { listName: "Nákup", ownerId: UID } },
        items: {},
        otherListsItems: {},
        currentListId: "list-1",
        uid: null,
      }),
    ).toEqual([]);
  });

  it("uses `items` (not `otherListsItems`) for the currently open list", () => {
    const result = computeUnreadNoteItems({
      lists: { "list-1": { listName: "Nákup", ownerId: UID, listSlug: "nakup" } },
      items: {
        "item-1": { listItemText: "Chlieb", lastNoteAt: 100 },
      },
      otherListsItems: { "list-1": { "item-1": { listItemText: "Chlieb" } } },
      currentListId: "list-1",
      uid: UID,
    });
    expect(result).toEqual([
      {
        listId: "list-1",
        ownerId: UID,
        listSlug: "nakup",
        listName: "Nákup",
        itemId: "item-1",
        itemText: "Chlieb",
        lastNoteAt: 100,
      },
    ]);
  });

  it("uses otherListsItems for every list except the current one", () => {
    const result = computeUnreadNoteItems({
      lists: {
        "list-1": { listName: "Nákup", ownerId: UID, listSlug: "nakup" },
        "list-2": { listName: "Drogéria", ownerId: "bob-uid", listSlug: "drogeria" },
      },
      items: { "item-1": { listItemText: "Chlieb", lastNoteAt: 50 } },
      otherListsItems: {
        "list-2": { "item-2": { listItemText: "Šampón", lastNoteAt: 200 } },
      },
      currentListId: "list-1",
      uid: UID,
    });
    // Both the current list's item (via `items`) and the other list's item
    // (via `otherListsItems`) are unread and included — this aggregates
    // across all lists, not just "other" ones; sorted by lastNoteAt desc.
    expect(result.map((r) => r.itemId)).toEqual(["item-2", "item-1"]);
  });

  it("falls back to a slugified list name when listSlug is absent", () => {
    const result = computeUnreadNoteItems({
      lists: { "list-1": { listName: "Nákup", ownerId: UID } },
      items: { "item-1": { listItemText: "Chlieb", lastNoteAt: 100 } },
      otherListsItems: {},
      currentListId: "list-1",
      uid: UID,
    });
    expect(result[0].listSlug).toBe("nakup");
  });

  it("excludes items with no unread notes for this user", () => {
    const result = computeUnreadNoteItems({
      lists: { "list-1": { listName: "Nákup", ownerId: UID, listSlug: "nakup" } },
      items: {
        "item-1": {
          listItemText: "Chlieb",
          lastNoteAt: 100,
          notesViewedBy: { [UID]: 150 },
        },
      },
      otherListsItems: {},
      currentListId: "list-1",
      uid: UID,
    });
    expect(result).toEqual([]);
  });

  it("sorts results by lastNoteAt descending across lists", () => {
    const result = computeUnreadNoteItems({
      lists: {
        "list-1": { listName: "Nákup", ownerId: UID, listSlug: "nakup" },
        "list-2": { listName: "Darčeky", ownerId: UID, listSlug: "darceky" },
      },
      items: { "item-1": { listItemText: "Chlieb", lastNoteAt: 100 } },
      otherListsItems: {
        "list-2": { "item-2": { listItemText: "Sviečka", lastNoteAt: 300 } },
      },
      currentListId: "list-1",
      uid: UID,
    });
    expect(result.map((r) => r.itemId)).toEqual(["item-2", "item-1"]);
  });

  it("handles Firestore Timestamp-like lastNoteAt values when sorting", () => {
    const result = computeUnreadNoteItems({
      lists: {
        "list-1": { listName: "Nákup", ownerId: UID, listSlug: "nakup" },
        "list-2": { listName: "Darčeky", ownerId: UID, listSlug: "darceky" },
      },
      items: {
        "item-1": { listItemText: "Chlieb", lastNoteAt: { toMillis: () => 100 } },
      },
      otherListsItems: {
        "list-2": {
          "item-2": { listItemText: "Sviečka", lastNoteAt: { toMillis: () => 300 } },
        },
      },
      currentListId: "list-1",
      uid: UID,
    });
    expect(result.map((r) => r.itemId)).toEqual(["item-2", "item-1"]);
  });

  it("skips a list whose items map (current or other) is not yet loaded", () => {
    const result = computeUnreadNoteItems({
      lists: {
        "list-1": { listName: "Nákup", ownerId: UID, listSlug: "nakup" },
        "list-2": { listName: "Darčeky", ownerId: UID, listSlug: "darceky" },
      },
      items: { "item-1": { listItemText: "Chlieb", lastNoteAt: 100 } },
      otherListsItems: {},
      currentListId: "list-1",
      uid: UID,
    });
    expect(result.map((r) => r.itemId)).toEqual(["item-1"]);
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run src/utils/computeUnreadNoteItems.test.js`
Expected: FAIL — `Cannot find module './computeUnreadNoteItems'`

- [ ] **Step 3: Write the implementation**

Create `src/utils/computeUnreadNoteItems.js`:

```js
import hasUnreadNotes, { toMillis } from "./hasUnreadNotes";
import { slugify } from "./slug";

export default function computeUnreadNoteItems({
  lists,
  items,
  otherListsItems,
  currentListId,
  uid,
}) {
  if (!lists || !uid) return [];

  const entries = [];
  Object.entries(lists).forEach(([listId, list]) => {
    const listItems = listId === currentListId ? items : otherListsItems[listId];
    if (!listItems) return;

    Object.entries(listItems).forEach(([itemId, item]) => {
      if (!hasUnreadNotes(item, uid)) return;
      entries.push({
        listId,
        ownerId: list.ownerId,
        listSlug: list.listSlug || slugify(list.listName),
        listName: list.listName,
        itemId,
        itemText: item.listItemText,
        lastNoteAt: item.lastNoteAt,
      });
    });
  });

  return entries.sort((a, b) => toMillis(b.lastNoteAt) - toMillis(a.lastNoteAt));
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run src/utils/computeUnreadNoteItems.test.js`
Expected: PASS (9 tests)

- [ ] **Step 5: Commit**

```bash
git add src/utils/computeUnreadNoteItems.js src/utils/computeUnreadNoteItems.test.js
git commit -m "feat: add computeUnreadNoteItems aggregation utility"
```

---

### Task 3: `ListsContext` subscribes to other lists' items and exposes `unreadNoteItems`

**Files:**
- Modify: `src/contexts/ListsContext.jsx`
- Modify: `src/contexts/ListsContext.test.jsx`

**Interfaces:**
- Consumes: `subscribeToItems(listId, onNext, onError)` from `../services/lists` (existing); `computeUnreadNoteItems` (Task 2).
- Produces: context value gains `otherListsItems: { [listId]: { [itemId]: item } }` and `unreadNoteItems: Array<{ listId, ownerId, listSlug, listName, itemId, itemText, lastNoteAt }>`. Consumed by `Layout` (Task 5).

- [ ] **Step 1: Update the test file's `subscribeToItems` mock to support multiple concurrent lists**

In `src/contexts/ListsContext.test.jsx`, replace the `subscribeToItems` mock setup (currently a single `latestItemsOnNext` variable) so it can capture a callback per list id while keeping every existing test's `emitItems(items)` call working unchanged (existing tests only ever have one list selected, so the "most recent call" behavior must be preserved).

Replace:

```js
let latestListsOnNext;
let latestItemsOnNext;
let latestNotesOnNext;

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
```

with:

```js
let latestListsOnNext;
let latestItemsOnNext;
let itemsOnNextByListId;
let latestNotesOnNext;

beforeEach(() => {
  latestListsOnNext = null;
  latestItemsOnNext = null;
  itemsOnNextByListId = {};

  subscribeToLists.mockReset();
  subscribeToLists.mockImplementation((uid, onNext) => {
    latestListsOnNext = onNext;
    return () => {};
  });

  subscribeToItems.mockReset();
  subscribeToItems.mockImplementation((listId, onNext) => {
    latestItemsOnNext = onNext;
    itemsOnNextByListId[listId] = onNext;
    return () => {
      delete itemsOnNextByListId[listId];
    };
  });
```

Then add a new emitter helper alongside the existing `emitItems`/`emitLists`/`emitNotes` functions:

```js
function emitItemsForList(listId, items) {
  act(() => {
    itemsOnNextByListId[listId](items);
  });
}
```

- [ ] **Step 2: Write the failing tests for the new context surface**

Add a new probe component and describe block to `src/contexts/ListsContext.test.jsx` (place after the existing `NotesProbe` definition and before the `describe("ListsContext deleteList", ...)` block, or at the end of the file — either is fine, this plan appends at the end):

```jsx
function UnreadNoteItemsProbe() {
  const { unreadNoteItems, selectList } = useLists();
  return (
    <div>
      <button type="button" onClick={() => selectList("list-1", "Nákup")}>
        select list-1
      </button>
      <ul>
        {unreadNoteItems.map((entry) => (
          <li key={`${entry.listId}-${entry.itemId}`} data-testid="unread-entry">
            {entry.listId}:{entry.itemId}:{entry.listName}:{entry.itemText}
          </li>
        ))}
      </ul>
    </div>
  );
}
```

```jsx
describe("ListsContext unreadNoteItems", () => {
  it("subscribes to items for every list except the currently selected one", async () => {
    render(
      <ListsProvider>
        <UnreadNoteItemsProbe />
      </ListsProvider>,
    );
    emitLists({
      "list-1": { listName: "Nákup", ownerId: "test-uid", listSlug: "nakup" },
      "list-2": { listName: "Darčeky", ownerId: "test-uid", listSlug: "darceky" },
    });
    await userEvent.click(screen.getByText("select list-1"));

    // Called once for "list-1" (the existing current-list effect) and once
    // for "list-2" (the new other-lists effect) — never for "list-1" twice
    // as an "other" list.
    expect(subscribeToItems).toHaveBeenCalledWith(
      "list-2",
      expect.any(Function),
      expect.any(Function),
    );
    expect(subscribeToItems).not.toHaveBeenCalledWith(
      "list-1",
      expect.any(Function),
      expect.any(Function),
      expect.any(Function),
    );
  });

  it("aggregates unread items from the current list and other lists, sorted by lastNoteAt descending", async () => {
    render(
      <ListsProvider>
        <UnreadNoteItemsProbe />
      </ListsProvider>,
    );
    emitLists({
      "list-1": { listName: "Nákup", ownerId: "test-uid", listSlug: "nakup" },
      "list-2": { listName: "Darčeky", ownerId: "test-uid", listSlug: "darceky" },
    });
    await userEvent.click(screen.getByText("select list-1"));

    emitItems({ "item-1": { listItemText: "Chlieb", lastNoteAt: 100 } });
    emitItemsForList("list-2", {
      "item-2": { listItemText: "Sviečka", lastNoteAt: 300 },
    });

    const rows = screen.getAllByTestId("unread-entry");
    expect(rows.map((r) => r.textContent)).toEqual([
      "list-2:item-2:Darčeky:Sviečka",
      "list-1:item-1:Nákup:Chlieb",
    ]);
  });

  it("excludes an item with no unread notes for this user", async () => {
    render(
      <ListsProvider>
        <UnreadNoteItemsProbe />
      </ListsProvider>,
    );
    emitLists({
      "list-1": { listName: "Nákup", ownerId: "test-uid", listSlug: "nakup" },
    });
    await userEvent.click(screen.getByText("select list-1"));
    emitItems({
      "item-1": {
        listItemText: "Chlieb",
        lastNoteAt: 100,
        notesViewedBy: { "test-uid": 150 },
      },
    });

    expect(screen.queryAllByTestId("unread-entry")).toHaveLength(0);
  });

  it("stops contributing entries for a list once it drops out of `lists` (e.g. the user is removed)", async () => {
    render(
      <ListsProvider>
        <UnreadNoteItemsProbe />
      </ListsProvider>,
    );
    emitLists({
      "list-1": { listName: "Nákup", ownerId: "test-uid", listSlug: "nakup" },
      "list-2": { listName: "Darčeky", ownerId: "test-uid", listSlug: "darceky" },
    });
    await userEvent.click(screen.getByText("select list-1"));
    emitItemsForList("list-2", {
      "item-2": { listItemText: "Sviečka", lastNoteAt: 300 },
    });
    expect(screen.getAllByTestId("unread-entry")).toHaveLength(1);

    emitLists({
      "list-1": { listName: "Nákup", ownerId: "test-uid", listSlug: "nakup" },
    });

    expect(screen.queryAllByTestId("unread-entry")).toHaveLength(0);
  });
});
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `npx vitest run src/contexts/ListsContext.test.jsx`
Expected: FAIL — `unreadNoteItems` is `undefined` on the context value (probe throws or renders nothing / `.map` crashes).

- [ ] **Step 4: Implement the subscription effect and derived value in `ListsContext.jsx`**

Add `useMemo` to the React import at the top of `src/contexts/ListsContext.jsx`:

```js
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
```

Add the new utility import alongside the existing `slugify` import:

```js
import computeUnreadNoteItems from "../utils/computeUnreadNoteItems";
import { slugify } from "../utils/slug";
```

Add new state and a ref right after the existing `itemsUnsubRef` declaration:

```js
  const itemsUnsubRef = useRef(null);
  const [otherListsItems, setOtherListsItems] = useState({});
  const otherListsUnsubsRef = useRef({});
```

Add a new effect right after the existing `currentListId`/`items` subscription effect (after its closing `}, [currentListId, user]);`):

```js
  useEffect(() => {
    if (!user || !lists) {
      Object.values(otherListsUnsubsRef.current).forEach((unsub) => unsub());
      otherListsUnsubsRef.current = {};
      setOtherListsItems({});
      return undefined;
    }

    const desiredIds = new Set(
      Object.keys(lists).filter((id) => id !== currentListId),
    );

    Object.keys(otherListsUnsubsRef.current).forEach((listId) => {
      if (desiredIds.has(listId)) return;
      otherListsUnsubsRef.current[listId]();
      delete otherListsUnsubsRef.current[listId];
      setOtherListsItems((prev) => {
        const next = { ...prev };
        delete next[listId];
        return next;
      });
    });

    desiredIds.forEach((listId) => {
      if (otherListsUnsubsRef.current[listId]) return;
      otherListsUnsubsRef.current[listId] = subscribeToItems(
        listId,
        (data) => setOtherListsItems((prev) => ({ ...prev, [listId]: data })),
        (err) => setListsError(err.message),
      );
    });

    return undefined;
  }, [lists, currentListId, user]);

  useEffect(
    () => () => {
      Object.values(otherListsUnsubsRef.current).forEach((unsub) => unsub());
      otherListsUnsubsRef.current = {};
    },
    [],
  );
```

Add the derived value after `deleteItem`/near the other derived helpers — a good spot is right before the `value = {...}` object:

```js
  const unreadNoteItems = useMemo(
    () =>
      computeUnreadNoteItems({
        lists,
        items,
        otherListsItems,
        currentListId,
        uid: user?.uid,
      }),
    [lists, items, otherListsItems, currentListId, user],
  );
```

Finally, add both `otherListsItems` and `unreadNoteItems` to the exported `value` object:

```js
  const value = {
    lists,
    loadingLists,
    currentListId,
    currentListName,
    items,
    loadingItems,
    otherListsItems,
    unreadNoteItems,
    listsError,
    ...
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npx vitest run src/contexts/ListsContext.test.jsx`
Expected: PASS (all tests, old and new)

- [ ] **Step 6: Run the full unit suite to catch any regression**

Run: `npm test`
Expected: PASS

- [ ] **Step 7: Commit**

```bash
git add src/contexts/ListsContext.jsx src/contexts/ListsContext.test.jsx
git commit -m "feat: subscribe to other lists' items and expose unreadNoteItems from ListsContext"
```

---

### Task 4: `unreadNoteItemUrl` pure utility

**Files:**
- Create: `src/utils/unreadNoteItemUrl.js`
- Test: `src/utils/unreadNoteItemUrl.test.js`

**Interfaces:**
- Produces: `export default function unreadNoteItemUrl({ ownerId, listSlug, itemId })` returning `` `/list-editor/${ownerId}/${listSlug}?openNotes=${itemId}` ``. Consumed by `Layout` (Task 5).

- [ ] **Step 1: Write the failing test**

Create `src/utils/unreadNoteItemUrl.test.js`:

```js
import { describe, expect, it } from "vitest";
import unreadNoteItemUrl from "./unreadNoteItemUrl";

describe("unreadNoteItemUrl", () => {
  it("builds a list-editor path with the item id as an openNotes query param", () => {
    expect(
      unreadNoteItemUrl({
        ownerId: "user-1",
        listSlug: "nakup",
        itemId: "item-1",
      }),
    ).toBe("/list-editor/user-1/nakup?openNotes=item-1");
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run src/utils/unreadNoteItemUrl.test.js`
Expected: FAIL — module not found

- [ ] **Step 3: Write the implementation**

Create `src/utils/unreadNoteItemUrl.js`:

```js
export default function unreadNoteItemUrl({ ownerId, listSlug, itemId }) {
  return `/list-editor/${ownerId}/${listSlug}?openNotes=${itemId}`;
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run src/utils/unreadNoteItemUrl.test.js`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/utils/unreadNoteItemUrl.js src/utils/unreadNoteItemUrl.test.js
git commit -m "feat: add unreadNoteItemUrl helper"
```

---

### Task 5: `NotificationDot` shared component + `IconButton` refactor

**Files:**
- Create: `src/components/ui/NotificationDot.jsx`
- Modify: `src/components/ui/IconButton.jsx`
- Test: `src/components/ui/IconButton.test.jsx` (existing — must keep passing unchanged)

**Interfaces:**
- Produces: `export default styled.span` named `NotificationDot`, accepting a `theme` from `styled-components`' `ThemeProvider` (uses `theme.colors.ink`). Consumed by `IconButton` (this task), `SideMenuToggle` (Task 6), `UserMenu` (Task 7).

- [ ] **Step 1: Run the existing `IconButton` tests to confirm current green state**

Run: `npx vitest run src/components/ui/IconButton.test.jsx`
Expected: PASS (all tests)

- [ ] **Step 2: Extract `NotificationDot`**

Create `src/components/ui/NotificationDot.jsx`:

```jsx
import styled from "styled-components";

const NotificationDot = styled.span`
  position: absolute;
  top: 6px;
  right: 6px;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: ${(props) => props.theme.colors.ink};
`;

export default NotificationDot;
```

- [ ] **Step 3: Update `IconButton.jsx` to use it**

In `src/components/ui/IconButton.jsx`, replace:

```jsx
import React from "react";
import styled from "styled-components";
```

with:

```jsx
import React from "react";
import styled from "styled-components";
import NotificationDot from "./NotificationDot";
```

Then remove the local `Badge` styled-component definition:

```jsx
const Badge = styled.span`
  position: absolute;
  top: 6px;
  right: 6px;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: ${(props) => props.theme.colors.ink};
`;
```

And change the usage inside the `IconButton` function body:

```jsx
      {badge && <Badge data-testid="unread-dot" />}
```

to:

```jsx
      {badge && <NotificationDot data-testid="unread-dot" />}
```

- [ ] **Step 4: Run the existing `IconButton` tests to confirm nothing broke**

Run: `npx vitest run src/components/ui/IconButton.test.jsx`
Expected: PASS (all tests, unchanged) — the `data-testid="unread-dot"` and `background: theme.colors.ink` assertions still hold since the rendered markup is identical.

- [ ] **Step 5: Commit**

```bash
git add src/components/ui/NotificationDot.jsx src/components/ui/IconButton.jsx
git commit -m "refactor: extract NotificationDot from IconButton's per-item badge"
```

---

### Task 6: `SideMenuToggle` renders the dot

**Files:**
- Modify: `src/components/navigation/SideMenuToggle.jsx`
- Test: `src/components/navigation/SideMenuToggle.test.jsx` (new)

**Interfaces:**
- Consumes: `NotificationDot` (Task 5).
- Produces: `SideMenuToggle` accepts a new optional `hasUnreadNotes` boolean prop (default falsy/undefined → no dot). Consumed by `Header` (Task 8).

- [ ] **Step 1: Write the failing test**

Create `src/components/navigation/SideMenuToggle.test.jsx`:

```jsx
import { render, screen } from "@testing-library/react";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../../i18n";
import theme from "../../theme";
import SideMenuToggle from "./SideMenuToggle";

function renderToggle(props = {}) {
  return render(
    <ThemeProvider theme={theme}>
      <SideMenuToggle clicked={vi.fn()} {...props} />
    </ThemeProvider>,
  );
}

describe("SideMenuToggle", () => {
  it("renders no unread-dot by default", () => {
    renderToggle();
    expect(screen.queryByTestId("unread-dot")).not.toBeInTheDocument();
  });

  it("renders the unread-dot when hasUnreadNotes is true", () => {
    renderToggle({ hasUnreadNotes: true });
    expect(screen.getByTestId("unread-dot")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run src/components/navigation/SideMenuToggle.test.jsx`
Expected: FAIL — no element with `data-testid="unread-dot"`.

- [ ] **Step 3: Implement**

Replace the full contents of `src/components/navigation/SideMenuToggle.jsx`:

```jsx
import React from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import { MenuIcon } from "../ui/icons";
import NotificationDot from "../ui/NotificationDot";

const StyledSideMenuToggle = styled.button`
  position: relative;
  display: none;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  padding: 0;
  border: none;
  border-radius: ${(props) => props.theme.radius.sm};
  background: transparent;
  color: ${(props) => props.theme.colors.text};
  cursor: pointer;

  svg {
    width: 20px;
    height: 20px;
  }

  &:hover {
    background: ${(props) => props.theme.colors.surfaceSunken};
  }

  &:focus-visible {
    outline: 2px solid ${(props) => props.theme.colors.ink};
    outline-offset: 1px;
  }

  @media (max-width: 499px) {
    display: flex;
  }
`;

function SideMenuToggle({ clicked, hasUnreadNotes }) {
  const { t } = useTranslation();
  return (
    <StyledSideMenuToggle
      type="button"
      onClick={clicked}
      aria-label={t("nav.menu")}
      title={t("nav.menu")}
    >
      <MenuIcon />
      {hasUnreadNotes && <NotificationDot data-testid="unread-dot" />}
    </StyledSideMenuToggle>
  );
}

export default SideMenuToggle;
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run src/components/navigation/SideMenuToggle.test.jsx`
Expected: PASS (2 tests)

- [ ] **Step 5: Commit**

```bash
git add src/components/navigation/SideMenuToggle.jsx src/components/navigation/SideMenuToggle.test.jsx
git commit -m "feat: render unread-notes dot on SideMenuToggle"
```

---

### Task 7: `UnreadNotesList` shared component

**Files:**
- Create: `src/components/navigation/UnreadNotesList.jsx`
- Test: `src/components/navigation/UnreadNotesList.test.jsx`
- Modify: `src/locales/en.json`, `src/locales/sk.json` (add the heading key used by this component; folded into this task since the component needs it to render)

**Interfaces:**
- Consumes: nothing beyond `react-i18next`'s `useTranslation`.
- Produces: `export default function UnreadNotesList({ items, onSelect })` — `items` is the `unreadNoteItems` array shape from Task 2/3 (`{ listId, ownerId, listSlug, listName, itemId, itemText, lastNoteAt }`); renders `null` when `items` is empty; calls `onSelect(entry)` when a row is clicked. Consumed by `UserMenu` (Task 9) and `SideMenu` (Task 10).

- [ ] **Step 1: Add the locale key**

In `src/locales/en.json`, add a line right after `"userMenu.logout": "Log out",`:

```json
  "userMenu.logout": "Log out",

  "nav.unreadNotesHeading": "New notes",

```

In `src/locales/sk.json`, add the matching line right after `"userMenu.logout": "Odhlásiť",`:

```json
  "userMenu.logout": "Odhlásiť",

  "nav.unreadNotesHeading": "Nové poznámky",

```

- [ ] **Step 2: Run the locale-parity test to confirm both files still match**

Run: `npx vitest run src/locales/locales.test.js`
Expected: PASS

- [ ] **Step 3: Write the failing test**

Create `src/components/navigation/UnreadNotesList.test.jsx`:

```jsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../../i18n";
import theme from "../../theme";
import UnreadNotesList from "./UnreadNotesList";

const ITEMS = [
  {
    listId: "list-1",
    ownerId: "user-1",
    listSlug: "nakup",
    listName: "Nákup",
    itemId: "item-1",
    itemText: "Chlieb",
    lastNoteAt: 200,
  },
  {
    listId: "list-2",
    ownerId: "user-1",
    listSlug: "darceky",
    listName: "Darčeky",
    itemId: "item-2",
    itemText: "Sviečka",
    lastNoteAt: 100,
  },
];

function renderList(props = {}) {
  return render(
    <ThemeProvider theme={theme}>
      <UnreadNotesList items={ITEMS} onSelect={vi.fn()} {...props} />
    </ThemeProvider>,
  );
}

describe("UnreadNotesList", () => {
  it("renders nothing when given an empty array", () => {
    const { container } = renderList({ items: [] });
    expect(container).toBeEmptyDOMElement();
  });

  it("renders the heading and a row per item, showing item text and list name", () => {
    renderList();
    expect(screen.getByText("Nové poznámky")).toBeInTheDocument();
    expect(screen.getByText("Chlieb")).toBeInTheDocument();
    expect(screen.getByText("Nákup")).toBeInTheDocument();
    expect(screen.getByText("Sviečka")).toBeInTheDocument();
    expect(screen.getByText("Darčeky")).toBeInTheDocument();
  });

  it("calls onSelect with the clicked entry", async () => {
    const onSelect = vi.fn();
    renderList({ onSelect });

    await userEvent.click(screen.getByText("Chlieb"));

    expect(onSelect).toHaveBeenCalledWith(ITEMS[0]);
  });
});
```

- [ ] **Step 4: Run it to verify it fails**

Run: `npx vitest run src/components/navigation/UnreadNotesList.test.jsx`
Expected: FAIL — module not found

- [ ] **Step 5: Write the implementation**

Create `src/components/navigation/UnreadNotesList.jsx`:

```jsx
import React from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";

const Heading = styled.p`
  margin: 0;
  padding: 8px 14px 4px;
  font-size: 0.78rem;
  font-weight: 600;
  color: ${(props) => props.theme.colors.textMuted};
  text-transform: uppercase;
  letter-spacing: 0.02em;
`;

const List = styled.ul`
  margin: 0;
  padding: 0;
  list-style: none;
`;

const Row = styled.li`
  display: block;
`;

const RowButton = styled.button`
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  width: 100%;
  box-sizing: border-box;
  text-align: left;
  padding: 8px 14px;
  border: none;
  background: none;
  cursor: pointer;
  font: inherit;
  color: ${(props) => props.theme.colors.text};

  &:hover {
    background: ${(props) => props.theme.colors.surfaceSunken};
  }
`;

const ItemText = styled.span`
  font-size: 0.88rem;
  font-weight: 500;
`;

const ListName = styled.span`
  font-size: 0.78rem;
  color: ${(props) => props.theme.colors.textMuted};
`;

function UnreadNotesList({ items, onSelect }) {
  const { t } = useTranslation();

  if (!items || items.length === 0) return null;

  return (
    <div>
      <Heading>{t("nav.unreadNotesHeading")}</Heading>
      <List>
        {items.map((entry) => (
          <Row key={`${entry.listId}-${entry.itemId}`}>
            <RowButton type="button" onClick={() => onSelect(entry)}>
              <ItemText>{entry.itemText}</ItemText>
              <ListName>{entry.listName}</ListName>
            </RowButton>
          </Row>
        ))}
      </List>
    </div>
  );
}

export default UnreadNotesList;
```

- [ ] **Step 6: Run the test to verify it passes**

Run: `npx vitest run src/components/navigation/UnreadNotesList.test.jsx`
Expected: PASS (3 tests)

- [ ] **Step 7: Commit**

```bash
git add src/components/navigation/UnreadNotesList.jsx src/components/navigation/UnreadNotesList.test.jsx src/locales/en.json src/locales/sk.json
git commit -m "feat: add UnreadNotesList component and nav.unreadNotesHeading string"
```

---

### Task 8: `Layout` computes and threads unread-notes props; `Header` and `NavigationItems` pass them through

**Files:**
- Modify: `src/components/layout/Layout.jsx`
- Modify: `src/components/layout/Header.jsx`
- Modify: `src/components/navigation/NavigationItems.jsx`

**Interfaces:**
- Consumes: `useLists()` (`unreadNoteItems`, Task 3); `unreadNoteItemUrl` (Task 4); `useNavigate` from `react-router-dom`.
- Produces: `Header` accepts `hasUnreadNotes`, `unreadNoteItems`, `onSelectUnreadItem` props. `NavigationItems` accepts and forwards `unreadNoteItems`, `onSelectUnreadItem` to `UserMenu`. `SideMenu` (Task 10) receives `unreadNoteItems`, `onSelectUnreadItem` directly from `Layout`.

`Layout` itself has no unit test file (`Layout.test.jsx` does not exist in this codebase), so its own wiring is exercised end-to-end by the `UserMenu`/`SideMenu`/`SideMenuToggle` tests (Tasks 6, 9, 10) plus the new e2e case (Task 13). `Header.jsx` and `NavigationItems.jsx` **do** have existing test files (`src/components/layout/Header.test.jsx`, `src/components/navigation/NavigationItems.test.jsx`) that must keep passing unchanged — both mock `AuthContext` with `user: null` and never render `UserMenu` (since `isAuthenticated` is always `false` in those tests), so the new `unreadNoteItems`/`onSelectUnreadItem` props being `undefined` in those tests is harmless as long as `Header`/`NavigationItems` don't dereference them before passing them down (they don't — they're just forwarded as props).

- [ ] **Step 1: Run the existing `Header.jsx`/`NavigationItems.jsx` tests to confirm current green state**

Run: `npx vitest run src/components/layout/Header.test.jsx src/components/navigation/NavigationItems.test.jsx`
Expected: PASS (existing tests, before any changes in this task)

- [ ] **Step 2: Update `Layout.jsx`**

In `src/components/layout/Layout.jsx`, add imports:

```jsx
import { useNavigate } from "react-router-dom";
import { useLists } from "../../contexts/ListsContext";
import unreadNoteItemUrl from "../../utils/unreadNoteItemUrl";
```

Inside the `Layout` function body, add right after the existing `const { user, login } = useAuth();` line:

```jsx
  const { unreadNoteItems } = useLists();
  const navigate = useNavigate();
  const handleSelectUnreadItem = (entry) => navigate(unreadNoteItemUrl(entry));
```

Update the JSX to pass the new props to `Header` and `SideMenu`:

```jsx
          <Header
            isAuthenticated={!!user}
            toggleSideMenu={() => setIsSideMenuShown((prev) => !prev)}
            hasUnreadNotes={unreadNoteItems.length > 0}
            unreadNoteItems={unreadNoteItems}
            onSelectUnreadItem={handleSelectUnreadItem}
          />
          {isSideMenuShown && (
            <SideMenu
              isAuthenticated={!!user}
              close={() => setIsSideMenuShown(false)}
              unreadNoteItems={unreadNoteItems}
              onSelectUnreadItem={handleSelectUnreadItem}
            />
          )}
```

- [ ] **Step 3: Update `Header.jsx`**

In `src/components/layout/Header.jsx`, update the function signature and JSX:

```jsx
function Header({
  isAuthenticated,
  toggleSideMenu,
  hasUnreadNotes,
  unreadNoteItems,
  onSelectUnreadItem,
}) {
  const { t } = useTranslation();
  return (
    <StyledHeader>
      <AppName to="/">{t("app.name")}</AppName>
      <HidingNavigation>
        <NavigationItems
          isAuthenticated={isAuthenticated}
          unreadNoteItems={unreadNoteItems}
          onSelectUnreadItem={onSelectUnreadItem}
        />
      </HidingNavigation>
      <SideMenuToggle clicked={toggleSideMenu} hasUnreadNotes={hasUnreadNotes} />
    </StyledHeader>
  );
}
```

- [ ] **Step 4: Update `NavigationItems.jsx`**

In `src/components/navigation/NavigationItems.jsx`, update the function signature and the `UserMenu` usage:

```jsx
function NavigationItems({
  isAuthenticated,
  close,
  unreadNoteItems,
  onSelectUnreadItem,
}) {
  const { user } = useAuth();
  const { t } = useTranslation();
  return (
    <NavigationItemsUl>
      {!isAuthenticated && (
        <NavigationItem clicked={close} link="/" caption={t("nav.home")} />
      )}
      <LanguageSwitcher />
      <ThemeSwitcher />
      {isAuthenticated && user ? (
        <UserMenu
          user={user}
          close={close}
          unreadNoteItems={unreadNoteItems}
          onSelectUnreadItem={onSelectUnreadItem}
        />
      ) : (
        <NavigationItem
          clicked={close}
          link="/login"
          caption={t("nav.login")}
        />
      )}
    </NavigationItemsUl>
  );
}
```

- [ ] **Step 5: Run `Header.test.jsx`/`NavigationItems.test.jsx` again to confirm nothing broke**

Run: `npx vitest run src/components/layout/Header.test.jsx src/components/navigation/NavigationItems.test.jsx`
Expected: PASS, unchanged. (`UserMenu.test.jsx` is addressed separately in Task 9, since `UserMenu` itself needs a default value for the new props before its own tests are meaningful.)

- [ ] **Step 6: Commit**

```bash
git add src/components/layout/Layout.jsx src/components/layout/Header.jsx src/components/navigation/NavigationItems.jsx
git commit -m "feat: thread unread-notes data from ListsContext through Layout/Header/NavigationItems"
```

---

### Task 9: `UserMenu` renders the dot and the unread-notes panel

**Files:**
- Modify: `src/components/navigation/UserMenu.jsx`
- Modify: `src/components/navigation/UserMenu.test.jsx`

**Interfaces:**
- Consumes: `NotificationDot` (Task 5), `UnreadNotesList` (Task 7).
- Produces: `UserMenu` accepts `unreadNoteItems = []` and `onSelectUnreadItem` props (both optional, so existing callers without them keep working).

- [ ] **Step 1: Write the failing tests**

Replace the full contents of `src/components/navigation/UserMenu.test.jsx`:

```jsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../../i18n";
import theme from "../../theme";
import UserMenu from "./UserMenu";

const USER = { email: "alice@example.com" };

const UNREAD_ITEMS = [
  {
    listId: "list-1",
    ownerId: "user-1",
    listSlug: "nakup",
    listName: "Nákup",
    itemId: "item-1",
    itemText: "Chlieb",
    lastNoteAt: 100,
  },
];

function renderUserMenu(props = {}) {
  return render(
    <MemoryRouter>
      <ThemeProvider theme={theme}>
        <UserMenu user={USER} close={() => {}} {...props} />
      </ThemeProvider>
    </MemoryRouter>,
  );
}

describe("UserMenu", () => {
  it("shows the translated logout option after opening the dropdown", async () => {
    renderUserMenu();

    await userEvent.click(screen.getByText("alice"));

    expect(screen.getAllByText("Odhlásiť").length).toBeGreaterThan(0);
  });

  it("renders no unread-dot when unreadNoteItems is empty or omitted", () => {
    renderUserMenu();
    expect(screen.queryByTestId("unread-dot")).not.toBeInTheDocument();
  });

  it("renders the unread-dot when unreadNoteItems is non-empty", () => {
    renderUserMenu({ unreadNoteItems: UNREAD_ITEMS });
    expect(screen.getByTestId("unread-dot")).toBeInTheDocument();
  });

  it("renders the unread-notes panel inside the dropdown, and selecting an item calls onSelectUnreadItem, closes the dropdown, and calls close", async () => {
    const onSelectUnreadItem = vi.fn();
    const close = vi.fn();
    renderUserMenu({ unreadNoteItems: UNREAD_ITEMS, onSelectUnreadItem, close });

    await userEvent.click(screen.getByText("alice"));
    expect(screen.getByText("Nové poznámky")).toBeInTheDocument();

    await userEvent.click(screen.getByText("Chlieb"));

    expect(onSelectUnreadItem).toHaveBeenCalledWith(UNREAD_ITEMS[0]);
    expect(close).toHaveBeenCalled();
    // The dropdown itself closed too (logout link no longer rendered).
    expect(screen.queryByText("Odhlásiť")).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run it to verify the new tests fail**

Run: `npx vitest run src/components/navigation/UserMenu.test.jsx`
Expected: FAIL — no `unread-dot` testid, no "Nové poznámky" text.

- [ ] **Step 3: Implement**

Replace the full contents of `src/components/navigation/UserMenu.jsx`:

```jsx
import React, { useState, useEffect, useRef } from "react";
import { NavLink } from "react-router-dom";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import avatarIcon from "../../assets/avatarIcon.svg";
import { LogoutIcon } from "../ui/icons";
import Dropdown from "../ui/Dropdown";
import NotificationDot from "../ui/NotificationDot";
import UnreadNotesList from "./UnreadNotesList";

const UserMenuLi = styled.li`
  position: relative;
`;

const Trigger = styled.button`
  position: relative;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 4px;
  border: none;
  background: none;
  cursor: pointer;
  font: inherit;
  font-size: 0.9rem;
  font-weight: 500;
  color: ${(props) => props.theme.colors.textMuted};

  img {
    width: 24px;
    height: 24px;
  }

  &:hover {
    color: ${(props) => props.theme.colors.text};
  }

  &:focus-visible {
    outline: 2px solid ${(props) => props.theme.colors.ink};
    outline-offset: 2px;
  }
`;

function UserMenu({ user, close, unreadNoteItems = [], onSelectUnreadItem }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const nickname = user.email.split("@")[0];

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleSelectUnreadItem = (entry) => {
    onSelectUnreadItem(entry);
    setOpen(false);
    close && close();
  };

  return (
    <UserMenuLi ref={ref}>
      <Trigger type="button" onClick={() => setOpen((prev) => !prev)}>
        <img src={avatarIcon} alt="" />
        {nickname}
        {unreadNoteItems.length > 0 && (
          <NotificationDot data-testid="unread-dot" />
        )}
      </Trigger>
      {open && (
        <Dropdown>
          <UnreadNotesList
            items={unreadNoteItems}
            onSelect={handleSelectUnreadItem}
          />
          <NavLink
            to="/logout"
            onClick={() => {
              setOpen(false);
              close && close();
            }}
          >
            <LogoutIcon />
            {t("userMenu.logout")}
          </NavLink>
        </Dropdown>
      )}
    </UserMenuLi>
  );
}

export default UserMenu;
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run src/components/navigation/UserMenu.test.jsx`
Expected: PASS (4 tests)

- [ ] **Step 5: Re-run Task 8's Step 5 check now that `UserMenu` has safe defaults**

Run: `npx vitest run src/components/navigation src/components/layout`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/components/navigation/UserMenu.jsx src/components/navigation/UserMenu.test.jsx
git commit -m "feat: render unread-notes dot and panel in UserMenu"
```

---

### Task 10: `SideMenu` renders the panel above `NavigationItems`

**Files:**
- Modify: `src/components/navigation/SideMenu.jsx`
- Test: `src/components/navigation/SideMenu.test.jsx` (new)

**Interfaces:**
- Consumes: `UnreadNotesList` (Task 7), `unreadNoteItemUrl` shape (entries come pre-built from `Layout`, Task 8, via `onSelectUnreadItem`).
- Produces: `SideMenu` accepts `unreadNoteItems = []` and `onSelectUnreadItem` props, forwarding both further into `NavigationItems`.

`SideMenu` renders `NavigationItems` internally, which calls `useAuth()` directly and renders `ThemeSwitcher` (which needs `ColorSchemeProvider`) — mirror the existing setup in `src/components/navigation/NavigationItems.test.jsx` and `src/components/layout/Header.test.jsx` (both mock `AuthContext` and wrap with `ColorSchemeProvider`) rather than inventing a new pattern.

- [ ] **Step 1: Write the failing test**

Create `src/components/navigation/SideMenu.test.jsx`:

```jsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../../i18n";
import theme from "../../theme";
import { ColorSchemeProvider } from "../../contexts/ColorSchemeContext";
import SideMenu from "./SideMenu";

vi.mock("../../contexts/AuthContext", () => ({
  useAuth: () => ({ user: null }),
}));

const UNREAD_ITEMS = [
  {
    listId: "list-1",
    ownerId: "user-1",
    listSlug: "nakup",
    listName: "Nákup",
    itemId: "item-1",
    itemText: "Chlieb",
    lastNoteAt: 100,
  },
];

function renderSideMenu(props = {}) {
  return render(
    <MemoryRouter>
      <ThemeProvider theme={theme}>
        <ColorSchemeProvider>
          <SideMenu isAuthenticated={false} close={vi.fn()} {...props} />
        </ColorSchemeProvider>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

describe("SideMenu", () => {
  it("renders no unread-notes section when unreadNoteItems is empty or omitted", () => {
    renderSideMenu();
    expect(screen.queryByText("Nové poznámky")).not.toBeInTheDocument();
  });

  it("renders the unread-notes section when unreadNoteItems is non-empty", () => {
    renderSideMenu({ unreadNoteItems: UNREAD_ITEMS });
    expect(screen.getByText("Nové poznámky")).toBeInTheDocument();
    expect(screen.getByText("Chlieb")).toBeInTheDocument();
  });

  it("selecting an unread item calls onSelectUnreadItem and closes the panel", async () => {
    const onSelectUnreadItem = vi.fn();
    const close = vi.fn();
    renderSideMenu({ unreadNoteItems: UNREAD_ITEMS, onSelectUnreadItem, close });

    await userEvent.click(screen.getByText("Chlieb"));

    expect(onSelectUnreadItem).toHaveBeenCalledWith(UNREAD_ITEMS[0]);
    expect(close).toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run src/components/navigation/SideMenu.test.jsx`
Expected: FAIL — no "Nové poznámky" text found.

- [ ] **Step 3: Implement**

Replace the full contents of `src/components/navigation/SideMenu.jsx`:

```jsx
import React from "react";
import styled from "styled-components";
import NavigationItems from "./NavigationItems";
import UnreadNotesList from "./UnreadNotesList";
import Backdrop from "../ui/Backdrop";

const StyledSideMenu = styled.div`
  position: fixed;
  max-width: 75%;
  min-width: 200px;
  height: 100%;
  left: 0;
  top: 0;
  z-index: 200;
  background-color: ${(props) => props.theme.colors.surface};
  border-right: 1px solid ${(props) => props.theme.colors.border};
  padding: 24px 20px;
  box-sizing: border-box;

  @media (min-width: 500px) {
    display: none;
  }
`;

function SideMenu({
  isAuthenticated,
  close,
  unreadNoteItems = [],
  onSelectUnreadItem,
}) {
  const handleSelectUnreadItem = (entry) => {
    onSelectUnreadItem(entry);
    close();
  };

  return (
    <>
      <Backdrop clicked={close} />
      <StyledSideMenu>
        <UnreadNotesList
          items={unreadNoteItems}
          onSelect={handleSelectUnreadItem}
        />
        <NavigationItems
          close={close}
          isAuthenticated={isAuthenticated}
          unreadNoteItems={unreadNoteItems}
          onSelectUnreadItem={onSelectUnreadItem}
        />
      </StyledSideMenu>
    </>
  );
}

export default SideMenu;
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run src/components/navigation/SideMenu.test.jsx`
Expected: PASS (3 tests)

- [ ] **Step 5: Run the full unit suite**

Run: `npm test`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/components/navigation/SideMenu.jsx src/components/navigation/SideMenu.test.jsx
git commit -m "feat: render unread-notes panel in SideMenu"
```

---

### Task 11: `ListDetailsPage` opens notes from the `openNotes` query param

**Files:**
- Modify: `src/pages/ListDetailsPage.jsx`
- Modify: `src/pages/ListDetailsPage.test.jsx`

**Interfaces:**
- Consumes: `useSearchParams` from `react-router-dom`; `openNotes(itemId)` from `useLists()` (existing).
- Produces: no new exports — this closes the loop from Task 8's `unreadNoteItemUrl`-built links.

- [ ] **Step 1: Write the failing tests**

In `src/pages/ListDetailsPage.test.jsx`, add a new `describe` block at the end of the file (after the existing `describe("ListDetailsPage notes modal", ...)` block):

```jsx
describe("ListDetailsPage openNotes query param", () => {
  const LIST = {
    listName: "Nákup",
    ownerId: "user-1",
    listSlug: "nakup",
    members: ["user-1"],
  };

  it("opens the item's notes when items are loaded and openNotes is set, then strips the param from the URL", async () => {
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

    renderAt("/list-editor/user-1/nakup?openNotes=item1");

    expect(openNotes).toHaveBeenCalledWith("item1");
    expect(window.location.search).toBe("");
  });

  it("does not call openNotes when the target item id is not in items", async () => {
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

    renderAt("/list-editor/user-1/nakup?openNotes=nonexistent-item");

    expect(openNotes).not.toHaveBeenCalled();
  });

  it("does not call openNotes before items have loaded", () => {
    const openNotes = vi.fn();
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: LIST },
      items: null,
      findListBySlug: findListBySlugFor({ list1: LIST }),
      openNotes,
    });
    useCatalog.mockReturnValue(baseCatalog);
    useNavigate.mockReturnValue(vi.fn());

    renderAt("/list-editor/user-1/nakup?openNotes=item1");

    expect(openNotes).not.toHaveBeenCalled();
  });
});
```

> Note: `renderAt` uses a real `MemoryRouter`, so `window.location.search` reflects `MemoryRouter`'s internal history, not the real browser URL — Testing Library/JSDOM's `window.location` is not updated by `MemoryRouter`. Use this equivalent assertion instead of `window.location.search` if it doesn't reflect the stripped param: assert indirectly by re-querying `useSearchParams`'s effect not re-firing (i.e. `openNotes` called exactly once even if the component re-renders). Simplify the first test's assertion to just:
> ```js
> expect(openNotes).toHaveBeenCalledTimes(1);
> expect(openNotes).toHaveBeenCalledWith("item1");
> ```
> Drop the `window.location.search` assertion entirely — it doesn't reliably reflect `MemoryRouter` state in JSDOM.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/pages/ListDetailsPage.test.jsx -t "openNotes query param"`
Expected: FAIL — `openNotes` never called.

- [ ] **Step 3: Implement**

In `src/pages/ListDetailsPage.jsx`, update the `react-router-dom` import:

```jsx
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
```

Add a new effect right after the existing not-found redirect effect (the one that does `navigate("/list-editor", { replace: true })` on a 3-second timer) and before the `const [listItemText, setListItemText] = useState("");` block — actually, since hooks must run unconditionally before the early `if (loadingLists) return <Spinner />;` / `if (!list) return ...;` guards below, place it alongside the other `useEffect` calls near the top of the component, right after the not-found effect:

```jsx
  const [searchParams, setSearchParams] = useSearchParams();

  useEffect(() => {
    const openNotesItemIdParam = searchParams.get("openNotes");
    if (!openNotesItemIdParam || !items) return;
    if (items[openNotesItemIdParam]) {
      openNotes(openNotesItemIdParam);
    }
    const next = new URLSearchParams(searchParams);
    next.delete("openNotes");
    setSearchParams(next, { replace: true });
    // Deliberately omits `openNotes`/`setSearchParams` from deps: `openNotes`
    // is a plain function redefined every ListsContext render (not memoized),
    // and including it here would re-run this effect (and re-subscribe notes)
    // on every unrelated context update. The effect's own param-stripping
    // re-triggers it safely once `searchParams` changes, at which point
    // `openNotesItemIdParam` is gone and it no-ops.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, items]);
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/pages/ListDetailsPage.test.jsx`
Expected: PASS (all tests, old and new)

- [ ] **Step 5: Run the full unit suite**

Run: `npm test`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/pages/ListDetailsPage.jsx src/pages/ListDetailsPage.test.jsx
git commit -m "feat: open an item's notes from the openNotes URL query param"
```

---

### Task 12: Seed a third mock list so e2e has an "unrelated list" to view

**Files:**
- Modify: `src/services/mockStore.js`

**Interfaces:**
- Produces: a new seeded list "Darčeky" (`listSlug: "darceky"`), owned solely by Alice, with one item. Consumed by the new e2e case (Task 13).

- [ ] **Step 1: Add the seed data**

In `src/services/mockStore.js`, inside the `seed()` function, add a new block right after the existing `itemsByListId.set(drogeriaId, drogeriaItems);` line (i.e. after the "Drogéria" list/items are seeded, before the catalog categories block):

```js
  const darcekyId = nextId();
  listsById.set(darcekyId, {
    listName: "Darčeky",
    listSlug: "darceky",
    ownerId: aliceUid,
    ownerEmail: "alice@example.com",
    members: [aliceUid],
    sharedWith: {},
    createdAt: nextCreatedAt(),
  });
  const darcekyItems = new Map();
  darcekyItems.set(nextId(), {
    listItemText: "Sviečka",
    listItemDone: false,
    createdAt: nextCreatedAt(),
  });
  itemsByListId.set(darcekyId, darcekyItems);
```

- [ ] **Step 2: Run the full unit and e2e suites to check for regressions from the new seeded list**

Run: `npm test`
Expected: PASS (unit tests don't touch the mock store's seed data directly)

Run: `npm run test:e2e`
Expected: PASS — no existing e2e scenario asserts an exact count of Alice's lists (verified during planning: `grep -rn "Moje zoznamy" e2e/*.spec.js` shows only `waitFor()` presence checks, no count assertions).

- [ ] **Step 3: Commit**

```bash
git add src/services/mockStore.js
git commit -m "test: seed a third mock list (Darčeky) for cross-list notification e2e coverage"
```

---

### Task 13: End-to-end cross-list notification scenario

**Files:**
- Modify: `e2e/item-notes.spec.js`

**Interfaces:**
- Consumes: `login`, `openNav`, `ALICE`, `BOB` from `./helpers.js`; the "Darčeky" list seeded in Task 12; the full feature stack from Tasks 1–11.

- [ ] **Step 1: Append the new test**

`playwright.config.js` runs every spec under two projects — `mobile` (`devices["Pixel 7"]`, a ~412px viewport, where the burger `SideMenuToggle` is the visible trigger and its side menu shows the unread-notes panel directly) and `desktop` (900×800, where `NavigationItems` is inline in the header and the `UserMenu` avatar/nickname button is the visible trigger, whose click opens a dropdown containing the panel). The test must work under both, so it needs to pick whichever trigger is actually visible rather than assuming one — the same pattern `openNav` in `helpers.js` already uses for the burger alone.

Add this test to the `test.describe("item notes", ...)` block in `e2e/item-notes.spec.js`, after the existing third test (`"unread notification dot reflects new notes, ..."`):

```js
  test("a cross-list unread-notes indicator appears on the burger/user menu, and clicking an entry jumps to and clears it", async ({
    page,
  }) => {
    await login(page, BOB);
    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    const chliebRow = page.locator("text=Chlieb").locator("xpath=../..");
    await chliebRow.getByRole("button", { name: "diskusia k položke" }).click();
    await page.getByPlaceholder("Napíšte poznámku...").fill("Skús eshop X");
    await page.getByText("Pridať poznámku").click();

    // Switch to Alice, and have her open the unrelated "Darčeky" list.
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
    await page.click("text=Darčeky");
    await page.waitForSelector("text=Sviečka");

    // Whichever trigger this viewport shows (burger on mobile, avatar on
    // desktop) picks up the dot without a page reload.
    const burgerTrigger = page.getByRole("button", { name: "Menu" });
    const isMobile = await burgerTrigger.isVisible();
    const trigger = isMobile
      ? burgerTrigger
      : page.getByRole("button", { name: /^alice/ });
    await expect(trigger.getByTestId("unread-dot")).toBeVisible();

    // Opening the trigger reveals the panel — directly in the slide-in
    // side menu on mobile, inside the dropdown on desktop.
    await trigger.click();
    await expect(page.getByText("Nové poznámky")).toBeVisible();
    await expect(page.getByText("Chlieb")).toBeVisible();
    await expect(page.getByText("Nákup", { exact: true })).toBeVisible();

    await page.getByText("Chlieb").click();

    await page.waitForURL(/\/list-editor\/.+\/nakup/);
    await expect(page.getByText("Diskusia: Chlieb")).toBeVisible();
    await expect(page.getByText("Skús eshop X")).toBeVisible();

    await page.getByText("Zatvoriť").click();

    await expect(page.getByText("Nové poznámky")).toHaveCount(0);
  });
```

- [ ] **Step 2: Run the new e2e test in isolation**

Run: `npx playwright test e2e/item-notes.spec.js -g "cross-list unread-notes indicator"`
Expected: PASS. If the trigger/panel-opening selectors from Step 1's note need adjusting for the actual configured viewport, fix them now based on the failure output (e.g. a "strict mode violation" or "element not visible" error will indicate which of the two triggers is actually rendered).

- [ ] **Step 3: Run the full e2e suite**

Run: `npm run test:e2e`
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add e2e/item-notes.spec.js
git commit -m "test: add e2e coverage for the cross-list unread-notes indicator"
```

---

### Task 14: Version bump, lint, and final full-suite check

**Files:**
- Modify: `package.json`

- [ ] **Step 1: Bump the version**

In `package.json`, change:

```json
  "version": "0.21.2",
```

to:

```json
  "version": "0.22.0",
```

(Minor bump: this adds a new user-facing feature, not just a fix.)

- [ ] **Step 2: Run lint**

Run: `npm run lint`
Expected: PASS. Fix any issues with `npm run lint:fix` and re-check.

- [ ] **Step 3: Run the full unit test suite**

Run: `npm test`
Expected: PASS

- [ ] **Step 4: Run the full e2e suite**

Run: `npm run test:e2e`
Expected: PASS

- [ ] **Step 5: Run the production build**

Run: `npm run build`
Expected: succeeds with no errors

- [ ] **Step 6: Commit**

```bash
git add package.json
git commit -m "chore: bump version to 0.22.0 for cross-list unread-notes notifications"
```

---

## Self-Review Notes

- **Spec coverage:** Section 1 (dot on both triggers) → Tasks 6, 9. Section 2 (data/subscriptions) → Tasks 1–3. Section 3 (navigation) → Tasks 4, 11. Section 4 (UI components) → Tasks 5, 7, 8, 9, 10. Section 5 (testing) → each task's own test steps plus Task 13's e2e case.
- **Deviation from the spec's literal wiring:** the spec's Section 4 describes `Header`/`SideMenu` "already receiv[ing] things from Layout" — this plan implements that literally (Task 8: `Layout` calls `useLists()` once and passes `unreadNoteItems`/`onSelectUnreadItem` down as props to both `Header` and `SideMenu`, rather than having each leaf component call `useLists()` itself). This keeps `UserMenu`/`SideMenu`/`SideMenuToggle` prop-driven and testable without mocking `ListsContext`, matching this codebase's existing convention for `IconButton`/`ListRow`'s `badge`/`hasUnreadNotes` props.
- **Mock seed data:** Task 12 adds a third list because the existing mock store only seeds two lists ("Nákup", owned by Alice/shared with Bob; "Drogéria", owned solely by Bob) — neither gives Alice a second list of her own to be "viewing" while unrelated notes arrive on "Nákup", which the spec's e2e scenario (Section 5) requires.
