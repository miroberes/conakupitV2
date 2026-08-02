# Item Ownership, Edit/Delete Gating & Done History Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let any shared-list member add items and mark them done/undone, but restrict editing/deleting an item to its creator or the list owner, and show a per-item done/undone audit trail on shared lists.

**Architecture:** Add `createdBy` to items at creation time, and `doneBy`/`undoneBy` history arrays appended via two new service-layer functions (`markItemDone`/`markItemUndone`) that replace the current generic `updateItem` call for toggling done state. Gate the UI (`ListRow`) on `isListOwner || item.createdBy === currentUserId`. Mirror the same gate server-side in `firestore.rules`.

**Tech Stack:** React 18, styled-components, react-i18next, Firebase Firestore (`arrayUnion`), Vitest + Testing Library, Playwright e2e.

## Global Constraints

- All UI strings are in Slovak by default; every new user-facing string needs a matching key in both `src/locales/sk.json` and `src/locales/en.json` — `src/locales/locales.test.js` fails the build if the two files' key sets diverge.
- Design tokens (colors, spacing, radius) come from `src/theme.js` only — never hardcode a color/spacing value in a styled-component.
- Every feature needs tests — component tests for UI gating, service/context tests for the data layer, and an e2e scenario for the end-to-end permission behavior.
- Bump `package.json`'s `version` field as part of this change (current: `0.16.0`).
- Never commit directly to `main` — this plan executes on branch `fix/item-ownership-and-history-71` (already pushed with the approved design spec at `docs/superpowers/specs/2026-08-02-item-ownership-and-history-design.md`).
- No Firestore rules unit-test harness exists in this repo (verified: no prior permission-rule commit, e.g. `908c702`, added rule tests) — validate the new rules by careful manual review (and `firebase deploy --only firestore --dry-run` if credentials are available), not by introducing a new test framework.

---

### Task 1: `formatRelativeTime` utility

**Files:**
- Create: `src/utils/formatRelativeTime.js`
- Test: `src/utils/formatRelativeTime.test.js`

**Interfaces:**
- Produces: `formatRelativeTime(timestampMs: number, locale: string, now?: number): string` — later tasks (ListRow, Task 9) import this as `import formatRelativeTime from "../../utils/formatRelativeTime";` and call it with `i18n.language` as `locale`.

- [ ] **Step 1: Write the failing test**

```js
// src/utils/formatRelativeTime.test.js
import { describe, expect, it } from "vitest";
import formatRelativeTime from "./formatRelativeTime";

describe("formatRelativeTime", () => {
  const now = new Date("2026-08-02T12:00:00.000Z").getTime();

  it("formats a couple of minutes ago in English", () => {
    const twoMinutesAgo = now - 2 * 60 * 1000;
    expect(formatRelativeTime(twoMinutesAgo, "en", now)).toBe(
      "2 minutes ago",
    );
  });

  it("formats a couple of minutes ago in Slovak", () => {
    const twoMinutesAgo = now - 2 * 60 * 1000;
    expect(formatRelativeTime(twoMinutesAgo, "sk", now)).toBe(
      "pred 2 minútami",
    );
  });

  it("formats a time under a minute as 'now'-ish (0 seconds, rounds to seconds unit)", () => {
    const fiveSecondsAgo = now - 5 * 1000;
    expect(formatRelativeTime(fiveSecondsAgo, "en", now)).toBe(
      "5 seconds ago",
    );
  });

  it("formats a couple of hours ago", () => {
    const twoHoursAgo = now - 2 * 60 * 60 * 1000;
    expect(formatRelativeTime(twoHoursAgo, "en", now)).toBe("2 hours ago");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/utils/formatRelativeTime.test.js`
Expected: FAIL with "Failed to resolve import ./formatRelativeTime" (file doesn't exist yet)

- [ ] **Step 3: Write minimal implementation**

```js
// src/utils/formatRelativeTime.js
const DIVISIONS = [
  { amount: 60, unit: "second" },
  { amount: 60, unit: "minute" },
  { amount: 24, unit: "hour" },
  { amount: 7, unit: "day" },
  { amount: 4.34524, unit: "week" },
  { amount: 12, unit: "month" },
  { amount: Number.POSITIVE_INFINITY, unit: "year" },
];

export default function formatRelativeTime(timestampMs, locale, now = Date.now()) {
  let duration = (timestampMs - now) / 1000;
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });

  for (let i = 0; i < DIVISIONS.length; i += 1) {
    const division = DIVISIONS[i];
    if (Math.abs(duration) < division.amount) {
      return rtf.format(Math.round(duration), division.unit);
    }
    duration /= division.amount;
  }
  return "";
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/utils/formatRelativeTime.test.js`
Expected: PASS (4 tests)

- [ ] **Step 5: Commit**

```bash
git add src/utils/formatRelativeTime.js src/utils/formatRelativeTime.test.js
git commit -m "feat: add formatRelativeTime utility for item done/undone history display"
```

---

### Task 2: Firestore rules — per-item ownership and done-history fields

**Files:**
- Modify: `firestore.rules:26-29` (the `match /items/{itemId}` block, currently 4 lines)

**Interfaces:**
- Produces: no change to any JS-visible interface; this task only changes what Firestore accepts, consumed implicitly by every later task's service calls (Tasks 4–5).

- [ ] **Step 1: Read current rule to confirm exact text to replace**

Current (`firestore.rules:26-29`, inside `match /lists/{listId}`):

```
      match /items/{itemId} {
        allow read, write: if request.auth != null
          && request.auth.uid in get(/databases/$(database)/documents/lists/$(listId)).data.members;
      }
```

- [ ] **Step 2: Replace with the ownership-aware rule**

```
      match /items/{itemId} {
        function isMember() {
          return request.auth.uid in
            get(/databases/$(database)/documents/lists/$(listId)).data.members;
        }
        function isListOwner() {
          return get(/databases/$(database)/documents/lists/$(listId)).data.ownerId
            == request.auth.uid;
        }
        function isCreator() {
          return resource.data.get('createdBy', null) == request.auth.uid;
        }

        allow read: if request.auth != null && isMember();

        allow create: if request.auth != null && isMember()
                      && request.resource.data.createdBy == request.auth.uid;

        allow update: if request.auth != null && isMember()
                      && (
                        request.resource.data.diff(resource.data)
                          .affectedKeys().hasOnly(['listItemDone', 'doneBy', 'undoneBy'])
                        || isListOwner()
                        || isCreator()
                      );

        allow delete: if request.auth != null && isMember()
                      && (isListOwner() || isCreator());
      }
```

- [ ] **Step 3: Sanity-check the rule syntax**

Run: `firebase deploy --only firestore --dry-run`
Expected: `+  cloud.firestore: rules file firestore.rules compiled successfully`, no deploy actually performed. If this command fails purely due to missing/invalid credentials (not a rules-compile error), skip it and instead re-read the block above once more for balanced braces/parens — do not treat an auth failure as a rules failure.

- [ ] **Step 4: Commit**

```bash
git add firestore.rules
git commit -m "feat: gate item edit/delete to the list owner or item creator in Firestore rules"
```

---

### Task 3: mockStore — `createdBy` on creation, `markItemDone`/`markItemUndone`

**Files:**
- Modify: `src/services/mockStore.js:416-437` (`createItem`, `updateItem` — add `createdBy` param to `createItem`; add two new exported functions after `updateItem`)
- Test: `src/services/mockStore.test.js` (extend the existing `"mockStore lists and items"` describe block, `mockStore.test.js:267-295`)

**Interfaces:**
- Consumes: nothing new — uses existing `itemsByListId`, `getItemsTopic`, `ensureStore`, `nextCreatedAt` already defined in this file.
- Produces:
  - `createItem(listId: string, text: string, createdBy: string): void` (added third param; existing two-arg call sites in this file's own tests must add a uid)
  - `markItemDone(listId: string, itemId: string, uid: string, email: string): void`
  - `markItemUndone(listId: string, itemId: string, uid: string, email: string): void`
  - Consumed by Task 4's `lists.mock.js`.

- [ ] **Step 1: Write the failing test**

Add to `src/services/mockStore.test.js`, inside the existing `describe("mockStore lists and items", ...)` block (after the `"creates, updates, and deletes items..."` test, i.e. after line 295):

```js
  it("stamps createdBy on new items", () => {
    const alice = store.findUserByEmail("alice@example.com");
    let aliceLists;
    store.subscribeToLists(alice.uid, (data) => {
      aliceLists = data;
    });
    store.createList(alice.uid, alice.email, "Testovací zoznam 2");
    const listId = Object.keys(aliceLists).find(
      (id) => aliceLists[id].listName === "Testovací zoznam 2",
    );

    let items;
    store.subscribeToItems(listId, (data) => {
      items = data;
    });
    store.createItem(listId, "Položka", alice.uid);

    const [itemId] = Object.keys(items);
    expect(items[itemId].createdBy).toBe(alice.uid);
  });

  it("markItemDone appends to doneBy and sets listItemDone true; markItemUndone appends to undoneBy and sets it false", () => {
    const alice = store.findUserByEmail("alice@example.com");
    const bob = store.findUserByEmail("bob@example.com");
    let aliceLists;
    store.subscribeToLists(alice.uid, (data) => {
      aliceLists = data;
    });
    store.createList(alice.uid, alice.email, "Testovací zoznam 3");
    const listId = Object.keys(aliceLists).find(
      (id) => aliceLists[id].listName === "Testovací zoznam 3",
    );

    let items;
    store.subscribeToItems(listId, (data) => {
      items = data;
    });
    store.createItem(listId, "Položka", alice.uid);
    const [itemId] = Object.keys(items);

    store.markItemDone(listId, itemId, bob.uid, bob.email);
    expect(items[itemId].listItemDone).toBe(true);
    expect(items[itemId].doneBy).toHaveLength(1);
    expect(items[itemId].doneBy[0]).toMatchObject({
      uid: bob.uid,
      email: bob.email,
    });
    expect(typeof items[itemId].doneBy[0].at).toBe("number");

    store.markItemUndone(listId, itemId, alice.uid, alice.email);
    expect(items[itemId].listItemDone).toBe(false);
    expect(items[itemId].undoneBy).toHaveLength(1);
    expect(items[itemId].undoneBy[0]).toMatchObject({
      uid: alice.uid,
      email: alice.email,
    });

    // doneBy history is preserved across the undo
    expect(items[itemId].doneBy).toHaveLength(1);
  });
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/services/mockStore.test.js`
Expected: FAIL — `createdBy` is `undefined` in the first new test; `store.markItemDone is not a function` in the second.

- [ ] **Step 3: Implement in `mockStore.js`**

Replace `createItem` (`mockStore.js:416-424`):

```js
export function createItem(listId, text, createdBy) {
  ensureStore();
  itemsByListId.get(listId).set(nextId(), {
    listItemText: text,
    listItemDone: false,
    createdAt: nextCreatedAt(),
    createdBy,
  });
  getItemsTopic(listId).publish();
}
```

Add after `updateItem` (`mockStore.js:426-431`), before `deleteItem`:

```js
export function markItemDone(listId, itemId, uid, email) {
  ensureStore();
  const items = itemsByListId.get(listId);
  const item = items.get(itemId);
  items.set(itemId, {
    ...item,
    listItemDone: true,
    doneBy: [...(item.doneBy || []), { uid, email, at: Date.now() }],
  });
  getItemsTopic(listId).publish();
}

export function markItemUndone(listId, itemId, uid, email) {
  ensureStore();
  const items = itemsByListId.get(listId);
  const item = items.get(itemId);
  items.set(itemId, {
    ...item,
    listItemDone: false,
    undoneBy: [...(item.undoneBy || []), { uid, email, at: Date.now() }],
  });
  getItemsTopic(listId).publish();
}
```

- [ ] **Step 4: Fix the two pre-existing `createItem` call sites in this same test file that now need a uid**

In `src/services/mockStore.test.js:283-284` (the `"creates, updates, and deletes items..."` test):

```js
    store.createItem(listId, "Prvá položka", alice.uid);
    store.createItem(listId, "Druhá položka", alice.uid);
```

(These two lines already have `alice` in scope from earlier in that same test — only add the third argument, don't change anything else in that test.)

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx vitest run src/services/mockStore.test.js`
Expected: PASS (all tests in the file, including the 2 new ones)

- [ ] **Step 6: Commit**

```bash
git add src/services/mockStore.js src/services/mockStore.test.js
git commit -m "feat: track item createdBy and done/undone history in the mock store"
```

---

### Task 4: `lists.mock.js` and `lists.real.js` — thread `createdBy`, add `markItemDone`/`markItemUndone`

**Files:**
- Modify: `src/services/lists.mock.js:27-29` (`createItem`), add two new exports after `updateItem` (`lists.mock.js:31-33`)
- Modify: `src/services/lists.real.js:111-117` (`createItem`), add two new exports after `updateItem` (`lists.real.js:119-124`)
- Modify: `src/services/lists.js` (barrel — add `markItemDone`, `markItemUndone` to the re-export list)

**Interfaces:**
- Consumes: Task 3's `store.createItem(listId, text, createdBy)`, `store.markItemDone(listId, itemId, uid, email)`, `store.markItemUndone(...)`.
- Produces: `createItem(listId, text, createdBy)`, `markItemDone(listId, itemId, uid, email)`, `markItemUndone(listId, itemId, uid, email)` — both re-exported from `src/services/lists.js`, consumed by Task 5 (`ListsContext`).

- [ ] **Step 1: No new test file for this task** — this is a thin pass-through layer already covered indirectly by Task 3's mock-store tests and Task 5's `ListsContext` tests (which mock `../services/lists` directly). Proceed straight to implementation.

- [ ] **Step 2: Update `lists.mock.js`**

Replace `lists.mock.js:27-29`:

```js
export async function createItem(listId, text, createdBy) {
  store.createItem(listId, text, createdBy);
}
```

Add after `updateItem` (`lists.mock.js:31-33`), before `deleteItem`:

```js
export async function markItemDone(listId, itemId, uid, email) {
  store.markItemDone(listId, itemId, uid, email);
}

export async function markItemUndone(listId, itemId, uid, email) {
  store.markItemUndone(listId, itemId, uid, email);
}
```

- [ ] **Step 3: Update `lists.real.js`**

Replace `lists.real.js:111-117`:

```js
export async function createItem(listId, text, createdBy) {
  await addDoc(collection(getFirebaseDb(), "lists", listId, "items"), {
    listItemText: text,
    listItemDone: false,
    createdAt: serverTimestamp(),
    createdBy,
  });
}
```

Add after `updateItem` (`lists.real.js:119-124`), before `deleteItem`:

```js
export async function markItemDone(listId, itemId, uid, email) {
  await updateDoc(doc(getFirebaseDb(), "lists", listId, "items", itemId), {
    listItemDone: true,
    doneBy: arrayUnion({ uid, email, at: Date.now() }),
  });
}

export async function markItemUndone(listId, itemId, uid, email) {
  await updateDoc(doc(getFirebaseDb(), "lists", listId, "items", itemId), {
    listItemDone: false,
    undoneBy: arrayUnion({ uid, email, at: Date.now() }),
  });
}
```

`arrayUnion` is already imported at the top of `lists.real.js:1-18` — no new import needed.

- [ ] **Step 4: Update the barrel `src/services/lists.js`**

Replace the whole file:

```js
import * as real from "./lists.real";
import * as mock from "./lists.mock";

const impl = import.meta.env.MODE === "mock" ? mock : real;

export const {
  subscribeToLists,
  subscribeToItems,
  createList,
  updateList,
  hasItems,
  deleteList,
  createItem,
  updateItem,
  deleteItem,
  markItemDone,
  markItemUndone,
  findUserByEmail,
  shareList,
  removeShare,
} = impl;
```

- [ ] **Step 5: Run the full existing test suite to check nothing broke**

Run: `npx vitest run src/services`
Expected: PASS (no service-layer test imports `createItem` with the old two-arg signature except the ones already fixed in Task 3)

- [ ] **Step 6: Commit**

```bash
git add src/services/lists.mock.js src/services/lists.real.js src/services/lists.js
git commit -m "feat: add markItemDone/markItemUndone service functions and thread createdBy through createItem"
```

---

### Task 5: `ListsContext` — wire `createdBy`, add `markItemDone`/`markItemUndone`

**Files:**
- Modify: `src/contexts/ListsContext.jsx:1-23` (imports), `:155-166` (`createItem`, `updateItem`, `deleteItem`), `:183-203` (`value` object)
- Test: `src/contexts/ListsContext.test.jsx` (extend mocks at `:20-33`, add new `describe` blocks)

**Interfaces:**
- Consumes: Task 4's `createItem(listId, text, createdBy)`, `markItemDone(listId, itemId, uid, email)`, `markItemUndone(listId, itemId, uid, email)` from `../services/lists`.
- Produces: context value gains `markItemDone(itemId): Promise<void>` and `markItemUndone(itemId): Promise<void>`; `createItem(text)` keeps its existing public signature (uid is now threaded internally). Consumed by Task 8 (`ListDetailsPage`).

- [ ] **Step 1: Write the failing tests**

In `src/contexts/ListsContext.test.jsx`, add `createItem: vi.fn()` already exists at line 27 (no change needed there) but add two more mocked functions to the `vi.mock("../services/lists", ...)` block (`:20-33`):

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
}));
```

Update the import list at the top of the file (`:6-14`) to also import `createItem`, `markItemDone`, `markItemUndone`:

```js
import {
  createItem,
  createList,
  deleteList,
  findUserByEmail,
  hasItems,
  markItemDone,
  markItemUndone,
  shareList,
  subscribeToItems,
  subscribeToLists,
} from "../services/lists";
```

Add new probe components (near `CreateListProbe`, after line 124):

```js
function CreateItemProbe() {
  const { createItem: contextCreateItem } = useLists();
  return (
    <button type="button" onClick={() => contextCreateItem("Maslo")}>
      create item
    </button>
  );
}

function MarkDoneProbe({ itemId }) {
  const { markItemDone: contextMarkItemDone } = useLists();
  return (
    <button type="button" onClick={() => contextMarkItemDone(itemId)}>
      mark done
    </button>
  );
}

function MarkUndoneProbe({ itemId }) {
  const { markItemUndone: contextMarkItemUndone } = useLists();
  return (
    <button type="button" onClick={() => contextMarkItemUndone(itemId)}>
      mark undone
    </button>
  );
}
```

Add new `describe` blocks (at the end of the file, after the `"ListsContext findListBySlug"` block):

```js
describe("ListsContext createItem", () => {
  it("passes the current user's uid as createdBy to the service layer", async () => {
    render(
      <ListsProvider>
        <CanDeleteListProbe listId="list-1" listName="Nákup" />
        <CreateItemProbe />
      </ListsProvider>,
    );
    emitLists({ "list-1": { listName: "Nákup" } });
    await userEvent.click(screen.getByText("select"));

    await userEvent.click(screen.getByText("create item"));

    expect(createItem).toHaveBeenCalledWith("list-1", "Maslo", "test-uid");
  });
});

describe("ListsContext markItemDone / markItemUndone", () => {
  it("marks an item done, passing the current user's uid and email", async () => {
    render(
      <ListsProvider>
        <CanDeleteListProbe listId="list-1" listName="Nákup" />
        <MarkDoneProbe itemId="item-1" />
      </ListsProvider>,
    );
    emitLists({ "list-1": { listName: "Nákup" } });
    await userEvent.click(screen.getByText("select"));

    await userEvent.click(screen.getByText("mark done"));

    expect(markItemDone).toHaveBeenCalledWith(
      "list-1",
      "item-1",
      "test-uid",
      "alice@example.com",
    );
  });

  it("marks an item undone, passing the current user's uid and email", async () => {
    render(
      <ListsProvider>
        <CanDeleteListProbe listId="list-1" listName="Nákup" />
        <MarkUndoneProbe itemId="item-1" />
      </ListsProvider>,
    );
    emitLists({ "list-1": { listName: "Nákup" } });
    await userEvent.click(screen.getByText("select"));

    await userEvent.click(screen.getByText("mark undone"));

    expect(markItemUndone).toHaveBeenCalledWith(
      "list-1",
      "item-1",
      "test-uid",
      "alice@example.com",
    );
  });
});
```

(`CanDeleteListProbe` is reused purely as a convenient way to call `selectList` so `currentListId` is set — it's already defined in this file at `:85-100` and rendering it alongside the new probes doesn't interfere with them.)

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/contexts/ListsContext.test.jsx`
Expected: FAIL — `createItem` called with only `("list-1", "Maslo")` (missing uid); `contextMarkItemDone`/`contextMarkItemUndone` are `undefined` (not yet in context value).

- [ ] **Step 3: Implement in `ListsContext.jsx`**

Update the import block (`:10-23`):

```js
import {
  createItem as serviceCreateItem,
  createList as serviceCreateList,
  deleteItem as serviceDeleteItem,
  deleteList as serviceDeleteList,
  findUserByEmail,
  hasItems,
  markItemDone as serviceMarkItemDone,
  markItemUndone as serviceMarkItemUndone,
  removeShare as serviceRemoveShare,
  shareList as serviceShareList,
  subscribeToItems,
  subscribeToLists,
  updateItem as serviceUpdateItem,
  updateList as serviceUpdateList,
} from "../services/lists";
```

Replace `createItem`/`updateItem`/`deleteItem` (`:155-166`):

```js
  const createItem = async (text) => {
    if (!currentListId || !user) return;
    await serviceCreateItem(currentListId, text, user.uid);
  };

  const updateItem = async (itemId, fields) => {
    await serviceUpdateItem(currentListId, itemId, fields);
  };

  const deleteItem = async (itemId) => {
    await serviceDeleteItem(currentListId, itemId);
  };

  const markItemDone = async (itemId) => {
    await serviceMarkItemDone(currentListId, itemId, user.uid, user.email);
  };

  const markItemUndone = async (itemId) => {
    await serviceMarkItemUndone(currentListId, itemId, user.uid, user.email);
  };
```

Add to the `value` object (`:183-203`), after `deleteItem,`:

```js
    createItem,
    updateItem,
    deleteItem,
    markItemDone,
    markItemUndone,
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/contexts/ListsContext.test.jsx`
Expected: PASS (all tests, including the 3 new ones)

- [ ] **Step 5: Commit**

```bash
git add src/contexts/ListsContext.jsx src/contexts/ListsContext.test.jsx
git commit -m "feat: thread createdBy through ListsContext.createItem, add markItemDone/markItemUndone"
```

---

### Task 6: i18n keys

**Files:**
- Modify: `src/locales/sk.json`
- Modify: `src/locales/en.json`

**Interfaces:**
- Produces: translation keys `item.historyToggle`, `item.historyDone`, `item.historyUndone` — consumed by Task 9 (`ListRow.jsx`).

- [ ] **Step 1: Write the failing test**

`src/locales/locales.test.js` already exists and asserts key-set parity between `en.json`/`sk.json`. No new test file needed — adding a key to only one file makes that existing test fail, which is the signal we want.

Run: `npx vitest run src/locales/locales.test.js` (baseline, should currently PASS)

- [ ] **Step 2: Add keys to `sk.json`**

In `src/locales/sk.json`, after `"item.addSubmit": "Pridať",` (line 32) and before the blank line/`"list.myLists"`:

```json
  "item.historyToggle": "zobraziť históriu položky",
  "item.historyDone": "{{email}} – dokončené {{time}}",
  "item.historyUndone": "{{email}} – vrátené {{time}}",
```

- [ ] **Step 3: Add matching keys to `en.json`**

In `src/locales/en.json`, in the same position (after `"item.addSubmit": "Add",`):

```json
  "item.historyToggle": "show item history",
  "item.historyDone": "{{email}} – done {{time}}",
  "item.historyUndone": "{{email}} – undone {{time}}",
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/locales/locales.test.js`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/locales/sk.json src/locales/en.json
git commit -m "feat: add i18n keys for item done/undone history"
```

---

### Task 7: `ListItem.jsx` — support non-clickable rendering

**Files:**
- Modify: `src/components/lists/ListItem.jsx` (whole file, 23 lines)
- Test: create `src/components/lists/ListItem.test.jsx`

**Interfaces:**
- Consumes: nothing new.
- Produces: `ListItem({ done, clicked, content })` — when `clicked` is falsy/undefined, renders non-interactively (no `onClick`, `cursor: default`). Consumed by Task 9 (`ListRow.jsx`), which will pass `clicked={undefined}` for items the current user can't edit.

- [ ] **Step 1: Write the failing test**

```jsx
// src/components/lists/ListItem.test.jsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import theme from "../../theme";
import ListItem from "./ListItem";

describe("ListItem", () => {
  it("calls clicked when clicked is provided", async () => {
    const clicked = vi.fn();
    render(
      <ThemeProvider theme={theme}>
        <ListItem content="Mlieko" done={false} clicked={clicked} />
      </ThemeProvider>,
    );

    await userEvent.click(screen.getByText("Mlieko"));

    expect(clicked).toHaveBeenCalledTimes(1);
  });

  it("does not attach a click handler when clicked is undefined", () => {
    render(
      <ThemeProvider theme={theme}>
        <ListItem content="Mlieko" done={false} clicked={undefined} />
      </ThemeProvider>,
    );

    const el = screen.getByText("Mlieko");
    expect(el).not.toHaveAttribute("onclick");
    expect(el).toHaveStyle({ cursor: "default" });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/components/lists/ListItem.test.jsx`
Expected: FAIL on the second test — current `StyledListItem` always has `cursor: pointer`.

- [ ] **Step 3: Write minimal implementation**

Replace the whole file:

```jsx
import React from "react";
import styled from "styled-components";

const StyledListItem = styled.span`
  flex: 1;
  min-width: 0;
  font-size: 0.9rem;
  cursor: ${(props) => (props.$clickable ? "pointer" : "default")};
  text-decoration: ${(props) => (props.$done ? "line-through" : "none")};
  color: ${(props) =>
    props.$done ? props.theme.colors.textMuted : props.theme.colors.text};
`;

function ListItem({ done, clicked, content }) {
  return (
    <StyledListItem $done={done} $clickable={!!clicked} onClick={clicked}>
      {content}
    </StyledListItem>
  );
}

export default ListItem;
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/components/lists/ListItem.test.jsx`
Expected: PASS (2 tests)

- [ ] **Step 5: Commit**

```bash
git add src/components/lists/ListItem.jsx src/components/lists/ListItem.test.jsx
git commit -m "feat: render ListItem non-interactively when no clicked handler is given"
```

---

### Task 8: `icons.jsx` — add `HistoryIcon`

**Files:**
- Modify: `src/components/ui/icons.jsx` (add one export; no existing icon has a dedicated test in this repo, so no test file for this task — it's exercised through Task 9's `ListRow` tests, which assert on the history toggle button's accessible name, not the icon markup itself)

**Interfaces:**
- Produces: `HistoryIcon(props)` — a functional SVG component matching the existing icons' shape (`base` spread, `currentColor` stroke). Consumed by Task 9 (`ListRow.jsx`).

- [ ] **Step 1: Add the icon**

In `src/components/ui/icons.jsx`, add after `MoveToCategoryIcon` (after line 186, before `BackIcon`):

```jsx
export function HistoryIcon(props) {
  return (
    <svg {...base} {...props}>
      <circle cx="10" cy="10" r="7" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M10 6.5v3.8l2.6 1.6"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
```

- [ ] **Step 2: Verify the file still parses / lints**

Run: `npx eslint src/components/ui/icons.jsx`
Expected: no errors

- [ ] **Step 3: Commit**

```bash
git add src/components/ui/icons.jsx
git commit -m "feat: add HistoryIcon for the item done/undone history toggle"
```

---

### Task 9: `ListRow.jsx` — gate edit/delete, add history toggle & list

**Files:**
- Modify: `src/components/lists/ListRow.jsx` (whole file, 158 lines)
- Test: `src/components/lists/ListRow.test.jsx` (extend — add new `describe` blocks; existing tests must keep passing unchanged since `canEditOrDelete` defaults to `true`)

**Interfaces:**
- Consumes: Task 1's `formatRelativeTime(timestampMs, locale, now?)`, Task 7's updated `ListItem` (`clicked` optional), Task 8's `HistoryIcon`.
- Produces: `ListRow` gains props `canEditOrDelete = true`, `doneBy = []`, `undoneBy = []`, `isSharedList = false`. Consumed by Task 10 (`ListOfItems.jsx`).

- [ ] **Step 1: Write the failing tests**

Add to `src/components/lists/ListRow.test.jsx`, after the existing `describe("ListRow category reassignment", ...)` block:

```jsx
describe("ListRow edit/delete gating", () => {
  it("hides the delete button and renders the item as non-clickable when canEditOrDelete is false", () => {
    render(
      <ThemeProvider theme={theme}>
        <ListRow
          itemKey="item-1"
          content="Mlieko"
          done={false}
          clicked={vi.fn()}
          markdone={vi.fn()}
          onDelete={vi.fn()}
          canEditOrDelete={false}
        />
      </ThemeProvider>,
    );

    expect(
      screen.queryByRole("button", { name: "delete list item" }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("Mlieko")).toHaveStyle({ cursor: "default" });
    expect(
      screen.getByRole("checkbox", { name: "mark list item as done" }),
    ).toBeInTheDocument();
  });

  it("shows the delete button and a clickable item when canEditOrDelete is true", () => {
    render(
      <ThemeProvider theme={theme}>
        <ListRow
          itemKey="item-1"
          content="Mlieko"
          done={false}
          clicked={vi.fn()}
          markdone={vi.fn()}
          onDelete={vi.fn()}
          canEditOrDelete
        />
      </ThemeProvider>,
    );

    expect(
      screen.getByRole("button", { name: "delete list item" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Mlieko")).toHaveStyle({ cursor: "pointer" });
  });
});

describe("ListRow done/undone history", () => {
  const DONE_BY = [{ uid: "u1", email: "bob@example.com", at: 1000 }];

  it("does not render a history toggle when isSharedList is false, even with history entries", () => {
    render(
      <ThemeProvider theme={theme}>
        <ListRow
          itemKey="item-1"
          content="Mlieko"
          done
          clicked={vi.fn()}
          markdone={vi.fn()}
          onDelete={vi.fn()}
          doneBy={DONE_BY}
          isSharedList={false}
        />
      </ThemeProvider>,
    );

    expect(
      screen.queryByRole("button", { name: "zobraziť históriu položky" }),
    ).not.toBeInTheDocument();
  });

  it("does not render a history toggle when there is no history yet, even on a shared list", () => {
    render(
      <ThemeProvider theme={theme}>
        <ListRow
          itemKey="item-1"
          content="Mlieko"
          done={false}
          clicked={vi.fn()}
          markdone={vi.fn()}
          onDelete={vi.fn()}
          isSharedList
        />
      </ThemeProvider>,
    );

    expect(
      screen.queryByRole("button", { name: "zobraziť históriu položky" }),
    ).not.toBeInTheDocument();
  });

  it("renders a history toggle on a shared list with history, and expands to show who/when on click", async () => {
    render(
      <ThemeProvider theme={theme}>
        <ListRow
          itemKey="item-1"
          content="Mlieko"
          done
          clicked={vi.fn()}
          markdone={vi.fn()}
          onDelete={vi.fn()}
          doneBy={DONE_BY}
          isSharedList
        />
      </ThemeProvider>,
    );

    const toggle = screen.getByRole("button", {
      name: "zobraziť históriu položky",
    });
    expect(screen.queryByText(/bob/)).not.toBeInTheDocument();

    await userEvent.click(toggle);

    expect(screen.getByText(/bob/)).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/components/lists/ListRow.test.jsx`
Expected: FAIL — `canEditOrDelete`, `isSharedList`, `doneBy` props don't exist yet, so the delete button and item are always rendered/clickable and no history toggle exists.

- [ ] **Step 3: Implement in `ListRow.jsx`**

Replace the whole file:

```jsx
import React, { useState } from "react";
import styled from "styled-components";
import { Trans, useTranslation } from "react-i18next";
import ListItem from "./ListItem";
import IconButton from "../ui/IconButton";
import Checkbox from "../ui/Checkbox";
import Button from "../ui/Button";
import CategoryNameField from "../modals/CategoryNameField";
import { DeleteIcon, HistoryIcon, MoveToCategoryIcon } from "../ui/icons";
import formatRelativeTime from "../../utils/formatRelativeTime";

const StyledListRowContainer = styled.div`
  border-bottom: 1px solid ${(props) => props.theme.colors.border};
`;

const StyledListRow = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 12px;
  box-sizing: border-box;

  .row-actions {
    opacity: 0.5;
  }

  &:hover .row-actions,
  &:focus-within .row-actions {
    opacity: 1;
  }

  @media (hover: none) {
    .row-actions {
      opacity: 1;
    }
  }
`;

const ReassignForm = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
`;

const ReassignButtonRow = styled.div`
  display: flex;
  justify-content: flex-end;
  gap: 8px;
`;

const ReassignError = styled.p`
  font-size: 0.85rem;
  font-weight: 600;
  color: ${(props) => props.theme.colors.danger};
  margin: 0;
`;

const ReassignPrompt = styled.p`
  font-size: 0.9rem;
  color: ${(props) => props.theme.colors.text};
  margin: 0;
`;

const HistoryPanel = styled.ul`
  margin: 0;
  padding: 0 12px 10px 42px;
  list-style: none;
`;

const HistoryEntry = styled.li`
  font-size: 0.8rem;
  color: ${(props) => props.theme.colors.textMuted};
`;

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
}) {
  const { t, i18n } = useTranslation();
  const [reassigning, setReassigning] = useState(false);
  const [categoryName, setCategoryName] = useState("");
  const [error, setError] = useState(null);
  const [showHistory, setShowHistory] = useState(false);

  const startReassign = () => {
    setCategoryName("");
    setError(null);
    setReassigning(true);
  };

  const cancelReassign = () => {
    setReassigning(false);
    setError(null);
  };

  const saveReassign = async () => {
    const trimmed = categoryName.trim();
    if (trimmed.length < 3) {
      setError(t("catalog.categoryTooShort"));
      return;
    }
    const success = await onReassignCategory(trimmed);
    if (success) cancelReassign();
  };

  if (reassigning) {
    return (
      <StyledListRowContainer>
        <StyledListRow>
          <ReassignForm>
            <ReassignPrompt>
              <Trans i18nKey="catalog.moveModalPrompt" values={{ itemText: content }}>
                Presunúť <strong>{{ itemText: content }}</strong> do kategórie:
              </Trans>
            </ReassignPrompt>
            <CategoryNameField
              value={categoryName}
              onChange={setCategoryName}
              categories={categoryNames}
              placeholder={t("catalog.categoryPlaceholder")}
            />
            {error && <ReassignError>{error}</ReassignError>}
            <ReassignButtonRow>
              <Button visible btnType="ghost" clicked={cancelReassign}>
                {t("common.cancel")}
              </Button>
              <Button visible clicked={saveReassign}>
                {t("catalog.save")}
              </Button>
            </ReassignButtonRow>
          </ReassignForm>
        </StyledListRow>
      </StyledListRowContainer>
    );
  }

  const historyEntries = [
    ...doneBy.map((entry) => ({ ...entry, action: "done" })),
    ...undoneBy.map((entry) => ({ ...entry, action: "undone" })),
  ].sort((a, b) => b.at - a.at);

  const showHistoryToggle = isSharedList && historyEntries.length > 0;

  return (
    <StyledListRowContainer>
      <StyledListRow>
        {itemKey && (
          <Checkbox
            checked={!!done}
            onChange={() => markdone(itemKey)}
            label={t("item.markDone")}
          />
        )}
        <ListItem
          content={content}
          done={done}
          clicked={canEditOrDelete ? clicked : undefined}
        />
        {itemKey ? (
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
            {canEditOrDelete && (
              <IconButton
                icon={DeleteIcon}
                altName={t("item.delete")}
                clicked={() => onDelete(itemKey)}
              />
            )}
          </div>
        ) : null}
      </StyledListRow>
      {showHistory && showHistoryToggle && (
        <HistoryPanel>
          {historyEntries.map((entry) => (
            <HistoryEntry key={`${entry.action}-${entry.at}-${entry.uid}`}>
              {t(
                entry.action === "done"
                  ? "item.historyDone"
                  : "item.historyUndone",
                {
                  email: entry.email.split("@")[0],
                  time: formatRelativeTime(entry.at, i18n.language),
                },
              )}
            </HistoryEntry>
          ))}
        </HistoryPanel>
      )}
    </StyledListRowContainer>
  );
}

export default ListRow;
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/components/lists/ListRow.test.jsx`
Expected: PASS (all existing tests + the new ones)

- [ ] **Step 5: Commit**

```bash
git add src/components/lists/ListRow.jsx src/components/lists/ListRow.test.jsx
git commit -m "feat: gate ListRow edit/delete on ownership, add expandable done/undone history"
```

---

### Task 10: `ListOfItems.jsx` — compute per-item `canEditOrDelete`, thread history & `isSharedList`

**Files:**
- Modify: `src/components/lists/ListOfItems.jsx:41-63` (props), `:104-126` (the `ListRow` render inside `entries.map`)
- Test: `src/components/lists/ListOfItems.test.jsx` (extend)

**Interfaces:**
- Consumes: Task 9's updated `ListRow` (`canEditOrDelete`, `doneBy`, `undoneBy`, `isSharedList` props).
- Produces: `ListOfItems` gains prop `isSharedList = false`, consumed by Task 11 (`ListDetailsPage.jsx`), which computes it from `list.members.length > 1`.

- [ ] **Step 1: Write the failing test**

Add to `src/components/lists/ListOfItems.test.jsx`, after the `"ListOfItems category grouping"` describe block:

```jsx
describe("ListOfItems item ownership gating", () => {
  it("hides the delete button for an item the current user did not create, when they are not the list owner", () => {
    const listItems = {
      item1: {
        listItemText: "Mlieko",
        listItemDone: false,
        createdBy: "owner-uid",
      },
    };

    renderListOfItems({ listItems, currentUserId: "member-uid", isListOwner: false });

    expect(
      screen.queryByRole("button", { name: "delete list item" }),
    ).not.toBeInTheDocument();
  });

  it("shows the delete button for an item the current user created themselves, even as a non-owner", () => {
    const listItems = {
      item1: {
        listItemText: "Mlieko",
        listItemDone: false,
        createdBy: "member-uid",
      },
    };

    renderListOfItems({ listItems, currentUserId: "member-uid", isListOwner: false });

    expect(
      screen.getByRole("button", { name: "delete list item" }),
    ).toBeInTheDocument();
  });

  it("shows the delete button for any item when the current user is the list owner", () => {
    const listItems = {
      item1: {
        listItemText: "Mlieko",
        listItemDone: false,
        createdBy: "someone-else-uid",
      },
    };

    renderListOfItems({ listItems, currentUserId: "owner-uid", isListOwner: true });

    expect(
      screen.getByRole("button", { name: "delete list item" }),
    ).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/components/lists/ListOfItems.test.jsx`
Expected: FAIL on the first test — `ListOfItems` doesn't currently compute `canEditOrDelete`, so `ListRow` defaults it to `true` and the delete button renders for everyone.

- [ ] **Step 3: Implement in `ListOfItems.jsx`**

Add `isSharedList = false` to the destructured props (`:41-63`), after `isListOwner,`:

```jsx
function ListOfItems({
  loadingListItems,
  currentListName,
  listItems,
  catalogItems = [],
  categories = [],
  currentUserId,
  canManageCatalogItem,
  isListOwner,
  isSharedList = false,
  manageableCategoryNames,
  onReassignCategory,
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
}) {
```

Replace the `entries.map` block inside `getContentComponents` (`:107-125`):

```jsx
              {entries.map(({ id, item, matchedCatalogItem }) => {
                const canEditOrDelete =
                  isListOwner || item.createdBy === currentUserId;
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
                    canReassignCategory={
                      Boolean(matchedCatalogItem) &&
                      isListOwner &&
                      canManageCatalogItem(matchedCatalogItem)
                    }
                    categoryNames={manageableCategoryNames}
                    onReassignCategory={(newCategoryName) =>
                      onReassignCategory(matchedCatalogItem.id, newCategoryName)
                    }
                  />
                );
              })}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/components/lists/ListOfItems.test.jsx`
Expected: PASS (all existing tests + the 3 new ones)

- [ ] **Step 5: Commit**

```bash
git add src/components/lists/ListOfItems.jsx src/components/lists/ListOfItems.test.jsx
git commit -m "feat: compute per-item edit/delete permission and thread history/isSharedList in ListOfItems"
```

---

### Task 11: `ListDetailsPage.jsx` — mark-done via new context methods, owner tag, `isSharedList`

**Files:**
- Modify: `src/pages/ListDetailsPage.jsx:1-24` (imports), `:67-84` (context destructure), `:226-244` (`listItemMarkDoneClickHandler`, `listItemDeleteConfirmedHandler`), `:394-424` (header — add owner tag), `:480-508` (`ListOfItems` props)
- Test: `src/pages/ListDetailsPage.test.jsx` (extend)

**Interfaces:**
- Consumes: Task 5's `markItemDone(itemId)`/`markItemUndone(itemId)` from `useLists()`; Task 10's `ListOfItems` `isSharedList` prop.
- Produces: nothing new consumed elsewhere — this is the top of the chain for this feature.

- [ ] **Step 1: Write the failing tests**

Add to `src/pages/ListDetailsPage.test.jsx`. First, add `markItemDone: vi.fn()` and `markItemUndone: vi.fn()` to `baseLists` (`:33-50`):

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
};
```

Then add new tests at the end of the `describe("ListDetailsPage valid list", ...)` block:

```jsx
  it("shows the owner's email tag for a non-owner member, and hides it for the owner", () => {
    useAuth.mockReturnValue({
      user: { uid: "user-2", email: "bob@example.com" },
      canEditCatalog: true,
    });
    const lists = {
      list1: {
        ...LIST,
        ownerEmail: "alice@example.com",
        members: ["user-1", "user-2"],
      },
    };
    useLists.mockReturnValue({
      ...baseLists,
      lists,
      items: {},
      findListBySlug: findListBySlugFor(lists),
    });
    useCatalog.mockReturnValue(baseCatalog);
    useNavigate.mockReturnValue(vi.fn());

    renderAt("/list-editor/user-1/nakup");

    expect(screen.getByText("(alice)")).toBeInTheDocument();
  });

  it("marks an item done via markItemDone, and undone via markItemUndone", async () => {
    const markItemDone = vi.fn();
    const markItemUndone = vi.fn();
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
      canEditCatalog: true,
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: LIST },
      items: {
        item1: { listItemText: "Mlieko", listItemDone: false, createdBy: "user-1" },
      },
      markItemDone,
      markItemUndone,
      findListBySlug: findListBySlugFor({ list1: LIST }),
    });
    useCatalog.mockReturnValue(baseCatalog);
    useNavigate.mockReturnValue(vi.fn());

    renderAt("/list-editor/user-1/nakup");

    await userEvent.click(
      screen.getByRole("checkbox", { name: "mark list item as done" }),
    );

    expect(markItemDone).toHaveBeenCalledWith("item1");
    expect(markItemUndone).not.toHaveBeenCalled();
  });
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/pages/ListDetailsPage.test.jsx`
Expected: FAIL — no owner tag rendered yet; `listItemMarkDoneClickHandler` still calls `updateItem`, not `markItemDone`.

- [ ] **Step 3: Implement in `ListDetailsPage.jsx`**

Add a small `OwnerTag` styled-component near the other header styled-components (after `ListNameHeading`, before `NotFoundMessage`, i.e. after line 54):

```jsx
const OwnerTag = styled.span`
  font-size: 0.78rem;
  font-weight: 400;
  color: ${(props) => props.theme.colors.textMuted};
  margin-left: 4px;
`;
```

Update the `useLists()` destructure (`:67-84`) to add `markItemDone`, `markItemUndone`:

```jsx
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
  } = useLists();
```

Replace `listItemMarkDoneClickHandler` (`:226-233`):

```jsx
  const listItemMarkDoneClickHandler = async (id) => {
    const item = items[id];
    if (item.listItemDone) {
      await markItemUndone(id);
    } else {
      await markItemDone(id);
    }
    setDeletingItemId(null);
    setIsCreatingListItem(false);
    setLocalError(null);
  };
```

Replace `listItemDeleteConfirmedHandler` (`:241-244`) to surface a permission error instead of throwing unhandled, mirroring `listDeleteConfirmedHandler`'s existing try/catch pattern (`:354-362`):

```jsx
  const listItemDeleteConfirmedHandler = async () => {
    try {
      await deleteItem(deletingItemId);
    } catch (err) {
      setLocalError(err.message);
    }
    setDeletingItemId(null);
  };
```

Add the owner tag next to `ListNameHeading` in the header (`:402`), right after it:

```jsx
        <ListNameHeading>
          {list.listName}
          {!isCurrentListOwner && list.ownerEmail && (
            <OwnerTag>({list.ownerEmail.split("@")[0]})</OwnerTag>
          )}
        </ListNameHeading>
```

Add `isSharedList` to the `ListOfItems` render (`:480-508`), after `isListOwner={isCurrentListOwner}`:

```jsx
        isListOwner={isCurrentListOwner}
        isSharedList={list.members.length > 1}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/pages/ListDetailsPage.test.jsx`
Expected: PASS (all existing tests + the 2 new ones)

- [ ] **Step 5: Run the entire unit/component suite once to catch cross-file regressions**

Run: `npm test`
Expected: PASS across the whole suite

- [ ] **Step 6: Commit**

```bash
git add src/pages/ListDetailsPage.jsx src/pages/ListDetailsPage.test.jsx
git commit -m "feat: use markItemDone/markItemUndone in ListDetailsPage, show owner tag for non-owners"
```

---

### Task 12: e2e — shared-list item ownership scenario

**Files:**
- Create: `e2e/item-ownership.spec.js`

**Interfaces:**
- Consumes: `e2e/helpers.js`'s `ALICE`, `BOB`, `login` (already used by `e2e/list-category-grouping.spec.js` for the same alice/bob shared-list seed data).

- [ ] **Step 1: Write the e2e scenario**

```js
// e2e/item-ownership.spec.js
import { test, expect } from "@playwright/test";
import { ALICE, BOB, login } from "./helpers.js";

test.describe("shared-list item ownership", () => {
  test("a non-owner member can add items and mark any item done/undone, but cannot edit or delete an item they didn't create", async ({
    page,
  }) => {
    await login(page, BOB);
    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    // Bob can add a fresh item
    await page.getByRole("button", { name: "Pridať novú položku do zoznamu" }).click();
    await page.fill("textarea", "Bobova položka");
    await page.click('button:has-text("Pridať")');
    await expect(page.getByText(/do katalógu\?/)).toBeVisible();
    await page.getByRole("button", { name: "Preskočiť" }).click();
    await expect(page.getByText("Bobova položka")).toBeVisible();

    // Bob can mark Alice's pre-existing "Chlieb" item done
    const chliebRow = page.locator("text=Chlieb").locator("xpath=../..");
    await chliebRow
      .getByRole("checkbox", { name: "mark list item as done" })
      .click();

    // Bob has no delete button on Alice's item
    await expect(
      chliebRow.getByRole("button", { name: "delete list item" }),
    ).toHaveCount(0);

    // Bob cannot open an edit form by clicking Alice's item text
    await page.locator("text=Chlieb").first().click();
    await expect(page.getByRole("textbox")).toHaveCount(0);

    // Bob does have full control over his own new item
    const bobRow = page.locator("text=Bobova položka").locator("xpath=../..");
    await expect(
      bobRow.getByRole("button", { name: "delete list item" }),
    ).toBeVisible();
  });

  test("the list owner retains delete on an item a shared member created", async ({
    page,
  }) => {
    // Bob (member) adds an item first
    await login(page, BOB);
    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");
    await page.getByRole("button", { name: "Pridať novú položku do zoznamu" }).click();
    await page.fill("textarea", "Položka od Boba");
    await page.click('button:has-text("Pridať")');
    await expect(page.getByText(/do katalógu\?/)).toBeVisible();
    await page.getByRole("button", { name: "Preskočiť" }).click();
    await expect(page.getByText("Položka od Boba")).toBeVisible();

    // Alice (owner) logs in and can delete it
    await login(page, ALICE);
    await page.click("text=Nákup");
    await page.waitForSelector("text=Položka od Boba");

    const row = page.locator("text=Položka od Boba").locator("xpath=../..");
    await row.getByRole("button", { name: "delete list item" }).click();
    await page.getByRole("button", { name: "Zmazať", exact: true }).click();

    await expect(page.getByText("Položka od Boba")).toHaveCount(0);
  });
});
```

- [ ] **Step 2: Run the e2e scenario**

Run: `npx playwright test e2e/item-ownership.spec.js --project=desktop --reporter=line`
Expected: PASS (2 tests). If the mock store's seeded "Nákup" list items (Mlieko/Chlieb/Vajcia) have no `createdBy` (seeded before this feature), confirm they correctly fall back to "owner-only editable" — Bob should never get a delete button on them regardless, which is exactly what the first test asserts.

- [ ] **Step 3: Run the full existing e2e suite to check nothing regressed**

Run: `npm run test:e2e`
Expected: PASS across all e2e specs, including the pre-existing `e2e/list-category-grouping.spec.js` (whose "non-owner shared-list member does not see the reassign-category control" test is a related but distinct assertion from this task's).

- [ ] **Step 4: Commit**

```bash
git add e2e/item-ownership.spec.js
git commit -m "test: add e2e coverage for shared-list item ownership (add/mark-done open, edit/delete owner-or-creator-only)"
```

---

### Task 13: Docs + version bump

**Files:**
- Modify: `CLAUDE.md` (Firestore data model section)
- Modify: `package.json` (`version`)

**Interfaces:** none — this task only updates documentation and the version string; nothing in code consumes it.

- [ ] **Step 1: Update the Firestore data model section in `CLAUDE.md`**

Find the block:

```
lists/{listId}/items/{itemId}
  listItemText: string
  listItemDone: boolean
  createdAt: Timestamp
```

Replace with:

```
lists/{listId}/items/{itemId}
  listItemText: string
  listItemDone: boolean
  createdAt: Timestamp
  createdBy: string (uid)        ← who added the item; only they or the list owner may edit/delete it
  doneBy: { uid, email, at }[]   ← appended each time the item is marked done
  undoneBy: { uid, email, at }[] ← appended each time the item is marked undone
```

- [ ] **Step 2: Bump the version**

In `package.json`, change:

```json
  "version": "0.16.0",
```

to:

```json
  "version": "0.17.0",
```

- [ ] **Step 3: Run the full test suite and lint one final time**

Run: `npm run lint && npm test`
Expected: both PASS, zero lint errors, all unit/component tests green

- [ ] **Step 4: Commit**

```bash
git add CLAUDE.md package.json
git commit -m "docs: document item createdBy/doneBy/undoneBy in CLAUDE.md; bump version to 0.17.0"
```

---

## After This Plan

Push the branch and open a PR against `main` referencing issue #71 (per this repo's convention of never merging PRs directly — the human merges). Do not merge without explicit approval.
