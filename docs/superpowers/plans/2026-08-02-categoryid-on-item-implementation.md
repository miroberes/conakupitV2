# categoryId on list items — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Store `categoryId` directly on list items at creation time (issue #90 root cause #2), replacing render-time fuzzy text-matching, and remove the redundant `catalogEnabled` user flag — building on top of the catalog cross-user privacy scoping fix (root cause #1), which this design depends on for correctness and is implemented first, in this same plan.

**Architecture:** Three phases, each independently testable and committed separately. Phase 1 scopes `catalogItems`/`catalogCategories` reads to the current user's own + system (per `docs/superpowers/plans/2026-08-02-catalog-cross-user-privacy.md`). Phase 2 adds `categoryId` to list items across all three creation paths (new text, chip pick, catalog-picker pick), rewrites category grouping to a direct lookup, and redefines the per-row "move to category" action to be item-scoped instead of retroactive. Phase 3 removes the `catalogEnabled` flag and everything gating on it. Full behavioral spec: `docs/superpowers/specs/2026-08-02-categoryid-on-item-design.md`.

**Tech Stack:** React 18, Firestore (`firebase` SDK) + a parallel in-memory mock (`src/services/mockStore.js`), Vitest + React Testing Library, Playwright.

## Global Constraints

- Every PR bumps `package.json`'s version (currently `0.17.1`) — bump included in the final task of this plan, not a follow-up.
- Every feature needs tests — each task below ends with its own unit/component test; e2e coverage is added in dedicated tasks.
- Never commit to `main` directly — Task 1 creates a new branch.
- `npm run lint`, `npm test`, and `npm run test:e2e` must all pass before the final commit.

---

## Branch setup

### Task 1: Create the working branch

**Files:** none (git only)

- [ ] **Step 1: Create and switch to the branch**

```bash
git checkout main
git pull
git checkout -b fix/catalog-categoryid-and-privacy-90
```

- [ ] **Step 2: Confirm clean starting state**

Run: `git status`
Expected: `nothing to commit, working tree clean`, on branch `fix/catalog-categoryid-and-privacy-90`.

---

# Phase 1 — Catalog cross-user privacy scoping (prerequisite)

Implements `docs/superpowers/plans/2026-08-02-catalog-cross-user-privacy.md`. Required before Phase 2 because `isInCatalog` (used to branch between Flow A and Flow B) and the new category-suggestion dedup helper both depend on `catalogItems`/`categories` already being scoped to the current user's own + system — otherwise both would still leak other users' private catalogs.

### Task 2: Scope `firestore.rules` reads for categories and items

**Files:**
- Modify: `firestore.rules:78-114`

**Interfaces:**
- Produces: tightened `allow read` on `catalogCategories` and `catalogItems`; no other rule changes.

- [ ] **Step 1: Tighten the `catalogCategories` read rule**

In `firestore.rules`, inside `match /catalogCategories/{categoryId}`, replace:

```
allow read: if request.auth != null;
```

with:

```
allow read: if request.auth != null &&
  (resource.data.createdBy == request.auth.uid || resource.data.isSystem == true);
```

- [ ] **Step 2: Add a `currentCategory()` helper and tighten the `catalogItems` read rule**

Inside `match /catalogItems/{itemId}`, alongside the existing `targetCategory()` function, add:

```
function currentCategory() {
  return get(/databases/$(database)/documents/catalogCategories/$(resource.data.categoryId)).data;
}
```

Replace:

```
allow read: if request.auth != null;
```

with:

```
allow read: if request.auth != null &&
  (currentCategory().createdBy == request.auth.uid || currentCategory().isSystem == true);
```

Leave every `create`/`update`/`delete` rule in both collections unchanged — they already scope correctly via `targetCategory()` and ownership checks.

- [ ] **Step 3: Validate the rules file**

Run: `firebase deploy --only firestore:rules --dry-run` (or, if unavailable in this environment, `npx firebase-tools deploy --only firestore:rules --dry-run`)
Expected: no syntax errors reported. (This step only lints the rules; it does not deploy.)

- [ ] **Step 4: Commit**

```bash
git add firestore.rules
git commit -m "fix: scope catalogCategories/catalogItems reads to own + system (#90)"
```

---

### Task 3: Scope `catalog.real.js` subscriptions

**Files:**
- Modify: `src/services/catalog.real.js`

**Interfaces:**
- Produces: `subscribeToCategories(uid, onNext, onError)`, `subscribeToCatalog(categoryIds, onNext, onError)` — both signatures change (were `(onNext, onError)`).

- [ ] **Step 1: Rewrite `subscribeToCategories` to filter by uid or isSystem**

Replace the current `subscribeToCategories(onNext, onError)`:

```js
export function subscribeToCategories(onNext, onError) {
  return onSnapshot(
    collection(getFirebaseDb(), "catalogCategories"),
    (snapshot) => {
      onNext(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })));
    },
    onError,
  );
}
```

with a version that merges two queries and dedupes by id, emitting once both have delivered a first snapshot:

```js
export function subscribeToCategories(uid, onNext, onError) {
  const db = getFirebaseDb();
  const col = collection(db, "catalogCategories");
  const ownQuery = query(col, where("createdBy", "==", uid));
  const systemQuery = query(col, where("isSystem", "==", true));

  let ownDocs = null;
  let systemDocs = null;
  const emit = () => {
    if (ownDocs === null || systemDocs === null) return;
    const byId = new Map();
    [...ownDocs, ...systemDocs].forEach((doc) => byId.set(doc.id, doc));
    onNext([...byId.values()]);
  };

  const unsubOwn = onSnapshot(
    ownQuery,
    (snapshot) => {
      ownDocs = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
      emit();
    },
    onError,
  );
  const unsubSystem = onSnapshot(
    systemQuery,
    (snapshot) => {
      systemDocs = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
      emit();
    },
    onError,
  );

  return () => {
    unsubOwn();
    unsubSystem();
  };
}
```

Add `query` and `where` to the existing `firebase/firestore` import at the top of the file.

- [ ] **Step 2: Rewrite `subscribeToCatalog` to take category ids instead of subscribing unfiltered**

Replace the current `subscribeToCatalog(onNext, onError)`:

```js
export function subscribeToCatalog(onNext, onError) {
  return onSnapshot(
    collection(getFirebaseDb(), "catalogItems"),
    (snapshot) => {
      onNext(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })));
    },
    onError,
  );
}
```

with:

```js
export function subscribeToCatalog(categoryIds, onNext, onError) {
  if (categoryIds.length === 0) {
    onNext([]);
    return () => {};
  }

  const db = getFirebaseDb();
  const col = collection(db, "catalogItems");
  const chunks = [];
  for (let i = 0; i < categoryIds.length; i += 30) {
    chunks.push(categoryIds.slice(i, i + 30));
  }

  const perChunkDocs = chunks.map(() => null);
  const emit = () => {
    if (perChunkDocs.some((docs) => docs === null)) return;
    onNext(perChunkDocs.flat());
  };

  const unsubs = chunks.map((chunk, i) =>
    onSnapshot(
      query(col, where("categoryId", "in", chunk)),
      (snapshot) => {
        perChunkDocs[i] = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
        emit();
      },
      onError,
    ),
  );

  return () => unsubs.forEach((unsub) => unsub());
}
```

- [ ] **Step 3: Lint**

Run: `npm run lint -- src/services/catalog.real.js`
Expected: no errors.

- [ ] **Step 4: Commit**

```bash
git add src/services/catalog.real.js
git commit -m "fix: scope real subscribeToCategories/subscribeToCatalog to own + system (#90)"
```

---

### Task 4: Mirror the scoped signatures in the mock backend

**Files:**
- Modify: `src/services/mockStore.js`
- Modify: `src/services/catalog.mock.js`
- Test: `src/services/mockStore.test.js`

**Interfaces:**
- Consumes: nothing new.
- Produces: `store.subscribeToCategories(uid, onNext)`, `store.subscribeToCatalog(categoryIds, onNext)` — mock-store equivalents of Task 3's real signatures.

- [ ] **Step 1: Write the failing tests**

In `src/services/mockStore.test.js`, replace the two existing seed-data tests that assert unfiltered catalog access:

```js
it("seeds catalog items", () => {
    let catalogItems;
    store.subscribeToCatalog((data) => {
      catalogItems = data;
    });
    expect(catalogItems.length).toBeGreaterThan(0);
    expect(catalogItems.some((item) => item.text === "Mlieko")).toBe(true);
  });

  it("seeds most catalog items with alice as the creator, and one with bob", () => {
    const alice = store.findUserByEmail("alice@example.com");
    const bob = store.findUserByEmail("bob@example.com");
    let catalogItems;
    store.subscribeToCatalog((data) => {
      catalogItems = data;
    });
    expect(
      catalogItems.every(
        (item) => item.createdBy === alice.uid || item.createdBy === bob.uid,
      ),
    ).toBe(true);
    expect(catalogItems.some((item) => item.createdBy === bob.uid)).toBe(true);
  });
```

with:

```js
  it("scopes categories to the requesting user's own plus system categories", () => {
    const alice = store.findUserByEmail("alice@example.com");
    let aliceCategories;
    store.subscribeToCategories(alice.uid, (data) => {
      aliceCategories = data;
    });

    expect(aliceCategories.some((c) => c.name === "Mliečne")).toBe(true); // alice's own
    expect(aliceCategories.some((c) => c.name === "Novinky")).toBe(true); // isSystem
    expect(aliceCategories.some((c) => c.name === "Iné")).toBe(false); // bob's own
  });

  it("scopes catalog items to the given category ids", () => {
    const alice = store.findUserByEmail("alice@example.com");
    let aliceCategories;
    store.subscribeToCategories(alice.uid, (data) => {
      aliceCategories = data;
    });
    let aliceItems;
    store.subscribeToCatalog(
      aliceCategories.map((c) => c.id),
      (data) => {
        aliceItems = data;
      },
    );

    expect(aliceItems.some((item) => item.text === "Mlieko")).toBe(true);
    expect(aliceItems.some((item) => item.text === "Sviečka")).toBe(false); // bob's, non-system
  });

  it("emits an empty array from subscribeToCatalog when given no category ids", () => {
    let items;
    store.subscribeToCatalog([], (data) => {
      items = data;
    });
    expect(items).toEqual([]);
  });
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test -- mockStore.test.js`
Expected: FAIL — `store.subscribeToCategories` is not a function with this signature (current one takes only `onNext`), and item scoping assertions fail against the unfiltered old behavior.

- [ ] **Step 3: Implement the scoped mock store functions**

In `src/services/mockStore.js`, replace:

```js
export function subscribeToCatalog(onNext) {
  ensureStore();
  return catalogTopic.subscribe(() => {
    onNext([...catalogItems.entries()].map(([id, item]) => ({ id, ...item })));
  });
}

export function subscribeToCategories(onNext) {
  ensureStore();
  return catalogCategoriesTopic.subscribe(() => {
    onNext(
      [...catalogCategories.entries()].map(([id, category]) => ({
        id,
        ...category,
      })),
    );
  });
}
```

with:

```js
export function subscribeToCatalog(categoryIds, onNext) {
  ensureStore();
  if (categoryIds.length === 0) {
    onNext([]);
    return () => {};
  }
  return catalogTopic.subscribe(() => {
    onNext(
      [...catalogItems.entries()]
        .filter(([, item]) => categoryIds.includes(item.categoryId))
        .map(([id, item]) => ({ id, ...item })),
    );
  });
}

export function subscribeToCategories(uid, onNext) {
  ensureStore();
  return catalogCategoriesTopic.subscribe(() => {
    onNext(
      [...catalogCategories.entries()]
        .filter(([, category]) => category.createdBy === uid || category.isSystem)
        .map(([id, category]) => ({ id, ...category })),
    );
  });
}
```

(Exact original line numbers: grep for `export function subscribeToCatalog` and `export function subscribeToCategories` in `mockStore.js` — they sit right before `export function createCategory`.)

- [ ] **Step 4: Update `catalog.mock.js`'s passthrough signatures**

In `src/services/catalog.mock.js`, replace:

```js
export function subscribeToCatalog(onNext) {
  return store.subscribeToCatalog(onNext);
}

export function subscribeToCategories(onNext) {
  return store.subscribeToCategories(onNext);
}
```

with:

```js
export function subscribeToCatalog(categoryIds, onNext) {
  return store.subscribeToCatalog(categoryIds, onNext);
}

export function subscribeToCategories(uid, onNext) {
  return store.subscribeToCategories(uid, onNext);
}
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npm test -- mockStore.test.js`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/services/mockStore.js src/services/catalog.mock.js src/services/mockStore.test.js
git commit -m "fix: scope mock subscribeToCategories/subscribeToCatalog to own + system (#90)"
```

---

### Task 5: Chain the categories → items subscription in `CatalogContext`

**Files:**
- Modify: `src/contexts/CatalogContext.jsx:32-60`
- Test: `src/contexts/CatalogContext.test.jsx`

**Interfaces:**
- Consumes: `subscribeToCategories(uid, onNext, onError)`, `subscribeToCatalog(categoryIds, onNext, onError)` from Task 3/4.
- Produces: no change to `CatalogContext`'s public `value` shape from this task (that comes in Phase 2).

- [ ] **Step 1: Update the test harness's subscription mocks to reflect the new chained relationship**

In `src/contexts/CatalogContext.test.jsx`, the mock implementations for `subscribeToCatalog`/`subscribeToCategories` (lines ~45-54) currently capture `onNext` independently of each other and take no other arguments. Replace:

```js
  subscribeToCatalog.mockReset();
  subscribeToCatalog.mockImplementation((onNext) => {
    latestItemsOnNext = onNext;
    return () => {};
  });
  subscribeToCategories.mockReset();
  subscribeToCategories.mockImplementation((onNext) => {
    latestCategoriesOnNext = onNext;
    return () => {};
  });
```

with:

```js
  subscribeToCatalog.mockReset();
  subscribeToCatalog.mockImplementation((categoryIds, onNext) => {
    latestItemsOnNext = onNext;
    return () => {};
  });
  subscribeToCategories.mockReset();
  subscribeToCategories.mockImplementation((uid, onNext) => {
    latestCategoriesOnNext = onNext;
    return () => {};
  });
```

`emitCatalog`/`emitCategories` helpers (lines ~64-74) stay unchanged — they still just invoke the captured `onNext`. Every existing test in this file already calls `emitCategories(...)` before or alongside `emitCatalog(...)`; since the mock now captures whichever `onNext` was most recently passed regardless of order, no other test bodies need to change for this step. Run the full file once after this edit (next step) to confirm.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test -- CatalogContext.test.jsx`
Expected: FAIL — `CatalogContext.jsx` still calls `subscribeToCategories(onNext, onError)` (uid missing) and `subscribeToCatalog(onNext, onError)` independently of categories, so the mock implementations' new argument order breaks the existing effect wiring (e.g. `subscribeToCatalog` never receives a real `onNext` as its first positional arg).

- [ ] **Step 3: Rewrite the subscription effect**

In `src/contexts/CatalogContext.jsx`, replace the `useEffect` at lines 32-60:

```js
  useEffect(() => {
    if (!user) {
      setCatalogItems([]);
      setCategories([]);
      setLoadingCatalog(false);
      return undefined;
    }

    setLoadingCatalog(true);
    const unsubscribeItems = subscribeToCatalog(
      (data) => {
        setCatalogItems(data);
        setLoadingCatalog(false);
      },
      (err) => {
        setCatalogError(err.message);
        setLoadingCatalog(false);
      },
    );
    const unsubscribeCategories = subscribeToCategories(
      (data) => setCategories(data),
      (err) => setCatalogError(err.message),
    );

    return () => {
      unsubscribeItems();
      unsubscribeCategories();
    };
  }, [user]);
```

with:

```js
  useEffect(() => {
    if (!user) {
      setCatalogItems([]);
      setCategories([]);
      setLoadingCatalog(false);
      return undefined;
    }

    setLoadingCatalog(true);
    let unsubscribeItems = () => {};

    const unsubscribeCategories = subscribeToCategories(
      user.uid,
      (categoryData) => {
        setCategories(categoryData);
        unsubscribeItems();
        unsubscribeItems = subscribeToCatalog(
          categoryData.map((c) => c.id),
          (itemData) => {
            setCatalogItems(itemData);
            setLoadingCatalog(false);
          },
          (err) => {
            setCatalogError(err.message);
            setLoadingCatalog(false);
          },
        );
      },
      (err) => {
        setCatalogError(err.message);
        setLoadingCatalog(false);
      },
    );

    return () => {
      unsubscribeCategories();
      unsubscribeItems();
    };
  }, [user]);
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm test -- CatalogContext.test.jsx`
Expected: PASS — all existing describe blocks (`isInCatalog`, `saveToCatalog`, `moveCatalogItemToCategory`, etc.) still pass since `emitCategories`/`emitCatalog` still drive state the same way from the test's perspective.

- [ ] **Step 5: Commit**

```bash
git add src/contexts/CatalogContext.jsx src/contexts/CatalogContext.test.jsx
git commit -m "fix: chain categories->items subscription in CatalogContext (#90)"
```

---

### Task 6: e2e regression test for the privacy fix

**Files:**
- Create: `e2e/catalog-privacy.spec.js`

**Interfaces:**
- Consumes: seeded mock accounts `alice@example.com`/`Alice1234`, `bob@example.com`/`Bob12345` (per `CLAUDE.md`); Bob's private "Sviečka" item under his "Iné" category (seeded in `mockStore.js`).

- [ ] **Step 1: Write the e2e test**

Follow this repo's established e2e conventions exactly — `import { ALICE, login } from "./helpers.js"`, `page.click("text=Nákup")` to enter the list, `page.getByRole("button", { name: "Pridať novú položku do zoznamu" })` to open the add-item form, and `page.fill("textarea", ...)` to type into it (see `e2e/delete-and-catalog-prompt.spec.js` for the reference pattern):

```js
import { test, expect } from "@playwright/test";
import { ALICE, login } from "./helpers.js";

test.describe("catalog cross-user privacy", () => {
  test("alice does not see bob's private catalog in chip suggestions", async ({ page }) => {
    await login(page, ALICE);
    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    await page
      .getByRole("button", { name: "Pridať novú položku do zoznamu" })
      .click();
    await page.fill("textarea", "Svie");

    await expect(page.getByRole("button", { name: "Sviečka" })).not.toBeVisible();
  });
});
```

- [ ] **Step 2: Run it and confirm it passes against the now-scoped mock backend**

Run: `npm run test:e2e -- catalog-privacy.spec.js`
Expected: PASS.

- [ ] **Step 3: Commit**

```bash
git add e2e/catalog-privacy.spec.js
git commit -m "test: e2e regression coverage for catalog cross-user privacy fix (#90)"
```

---

# Phase 2 — categoryId on list items

### Task 7: Add `categoryId` to item creation across the data layer

**Files:**
- Modify: `src/services/lists.real.js:111-118`
- Modify: `src/services/lists.mock.js`
- Modify: `src/services/mockStore.js` (`createItem`)
- Modify: `src/contexts/ListsContext.jsx:157-160`
- Test: `src/contexts/ListsContext.test.jsx`

**Interfaces:**
- Produces: `createItem(text, categoryId)` on the `ListsContext` value (was `createItem(text)`); `categoryId` is optional/undefined-safe at every layer.

- [ ] **Step 1: Write the failing test**

In `src/contexts/ListsContext.test.jsx`, update `CreateItemProbe` (lines ~131-138):

```js
function CreateItemProbe() {
  const { createItem: contextCreateItem } = useLists();
  return (
    <button type="button" onClick={() => contextCreateItem("Maslo")}>
      create item
    </button>
  );
}
```

to also exercise the categoryId argument:

```js
function CreateItemProbe() {
  const { createItem: contextCreateItem } = useLists();
  return (
    <div>
      <button type="button" onClick={() => contextCreateItem("Maslo")}>
        create item
      </button>
      <button type="button" onClick={() => contextCreateItem("Maslo", "cat-1")}>
        create item with category
      </button>
    </div>
  );
}
```

Add a new test alongside wherever the existing `createItem` test lives (search the file for `"create item"`):

```js
it("passes categoryId through to the service when provided", async () => {
  // ...render with CreateItemProbe using the existing list-selection setup...
  await userEvent.click(screen.getByText("create item with category"));
  expect(createItem).toHaveBeenCalledWith(expect.any(String), "Maslo", "test-uid", "cat-1");
});

it("passes undefined categoryId through when not provided", async () => {
  await userEvent.click(screen.getByText("create item"));
  expect(createItem).toHaveBeenCalledWith(expect.any(String), "Maslo", "test-uid", undefined);
});
```

Wire these into whatever list-selection setup the existing `"create item"` test already uses (a list must be selected via `selectList` before `createItem` fires, per `ListsContext.jsx:157-158`'s `if (!currentListId || !user) return;` guard) — copy that setup rather than inventing new fixture code.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test -- ListsContext.test.jsx`
Expected: FAIL — `createItem` service mock is called with only 3 args, missing `categoryId`.

- [ ] **Step 3: Thread `categoryId` through every layer**

`src/contexts/ListsContext.jsx:157-160`, replace:

```js
  const createItem = async (text) => {
    if (!currentListId || !user) return;
    await serviceCreateItem(currentListId, text, user.uid);
  };
```

with:

```js
  const createItem = async (text, categoryId) => {
    if (!currentListId || !user) return;
    await serviceCreateItem(currentListId, text, user.uid, categoryId);
  };
```

`src/services/lists.real.js:111-118`, replace:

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

with:

```js
export async function createItem(listId, text, createdBy, categoryId) {
  const fields = {
    listItemText: text,
    listItemDone: false,
    createdAt: serverTimestamp(),
    createdBy,
  };
  if (categoryId) fields.categoryId = categoryId;
  await addDoc(collection(getFirebaseDb(), "lists", listId, "items"), fields);
}
```

`src/services/lists.mock.js`, replace:

```js
export async function createItem(listId, text, createdBy) {
  store.createItem(listId, text, createdBy);
}
```

with:

```js
export async function createItem(listId, text, createdBy, categoryId) {
  store.createItem(listId, text, createdBy, categoryId);
}
```

`src/services/mockStore.js`, replace:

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

with:

```js
export function createItem(listId, text, createdBy, categoryId) {
  ensureStore();
  const fields = {
    listItemText: text,
    listItemDone: false,
    createdAt: nextCreatedAt(),
    createdBy,
  };
  if (categoryId) fields.categoryId = categoryId;
  itemsByListId.get(listId).set(nextId(), fields);
  getItemsTopic(listId).publish();
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm test -- ListsContext.test.jsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/contexts/ListsContext.jsx src/contexts/ListsContext.test.jsx src/services/lists.real.js src/services/lists.mock.js src/services/mockStore.js
git commit -m "feat: thread categoryId through item creation (#90)"
```

---

### Task 8: Rewrite `groupListItemsByCategory` to a direct `categoryId` lookup

**Files:**
- Modify: `src/components/lists/groupListItemsByCategory.js`
- Test: `src/components/lists/groupListItemsByCategory.test.js`

**Interfaces:**
- Consumes: `item.categoryId` (from Task 7).
- Produces: `groupListItemsByCategory(items, categories, uncategorizedLabel)` — **signature changes** (drops the `catalogItems` and `currentUserId` params); each entry becomes `{ id, item }` (drops `matchedCatalogItem`).

- [ ] **Step 1: Replace the test file**

Replace the entire contents of `src/components/lists/groupListItemsByCategory.test.js`:

```js
import { describe, expect, it } from "vitest";
import groupListItemsByCategory from "./groupListItemsByCategory";

const CATEGORIES = [
  { id: "cat-1", name: "Mliečne", createdBy: "alice", isSystem: false },
  { id: "cat-2", name: "Pekáreň", createdBy: "alice", isSystem: false },
  { id: "cat-3", name: "Novinky", createdBy: "admin", isSystem: true },
];

describe("groupListItemsByCategory", () => {
  it("groups an item under its categoryId's category", () => {
    const items = {
      item1: { listItemText: "Mlieko", listItemDone: false, categoryId: "cat-1" },
    };

    const groups = groupListItemsByCategory(items, CATEGORIES, "Nezaradené");

    expect(groups).toEqual([
      {
        categoryName: "Mliečne",
        entries: [{ id: "item1", item: items.item1 }],
      },
    ]);
  });

  it("buckets an item with no categoryId under the uncategorized label", () => {
    const items = {
      item1: { listItemText: "Banán", listItemDone: false },
    };

    const groups = groupListItemsByCategory(items, CATEGORIES, "Nezaradené");

    expect(groups).toEqual([
      {
        categoryName: "Nezaradené",
        entries: [{ id: "item1", item: items.item1 }],
      },
    ]);
  });

  it("buckets an item whose categoryId no longer resolves to any category under the uncategorized label", () => {
    const items = {
      item1: { listItemText: "Mlieko", listItemDone: false, categoryId: "deleted-cat" },
    };

    const groups = groupListItemsByCategory(items, CATEGORIES, "Nezaradené");

    expect(groups).toEqual([
      {
        categoryName: "Nezaradené",
        entries: [{ id: "item1", item: items.item1 }],
      },
    ]);
  });

  it("groups an item under a system category", () => {
    const items = {
      item1: { listItemText: "Zľava týždňa", listItemDone: false, categoryId: "cat-3" },
    };

    const groups = groupListItemsByCategory(items, CATEGORIES, "Nezaradené");

    expect(groups).toEqual([
      {
        categoryName: "Novinky",
        entries: [{ id: "item1", item: items.item1 }],
      },
    ]);
  });

  it("sorts categories alphabetically and items within a category alphabetically", () => {
    const items = {
      item1: { listItemText: "Chlieb", listItemDone: false, categoryId: "cat-2" },
      item2: { listItemText: "Mlieko", listItemDone: false, categoryId: "cat-1" },
      item3: { listItemText: "Maslo", listItemDone: false, categoryId: "cat-1" },
    };

    const groups = groupListItemsByCategory(items, CATEGORIES, "Nezaradené");

    expect(groups.map((g) => g.categoryName)).toEqual(["Mliečne", "Pekáreň"]);
    expect(groups[0].entries.map((e) => e.item.listItemText)).toEqual([
      "Maslo",
      "Mlieko",
    ]);
  });

  it("groups done items alongside active ones, in the same category", () => {
    const items = {
      item1: { listItemText: "Mlieko", listItemDone: true, categoryId: "cat-1" },
    };

    const groups = groupListItemsByCategory(items, CATEGORIES, "Nezaradené");

    expect(groups).toEqual([
      {
        categoryName: "Mliečne",
        entries: [{ id: "item1", item: items.item1 }],
      },
    ]);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test -- groupListItemsByCategory.test.js`
Expected: FAIL — current implementation's signature and grouping logic don't match.

- [ ] **Step 3: Rewrite the implementation**

Replace the entire contents of `src/components/lists/groupListItemsByCategory.js`:

```js
export default function groupListItemsByCategory(
  items,
  categories,
  uncategorizedLabel,
) {
  const categoryById = new Map(categories.map((c) => [c.id, c]));
  const groups = new Map();

  Object.entries(items).forEach(([id, item]) => {
    const category = item.categoryId && categoryById.get(item.categoryId);
    const categoryName = category ? category.name : uncategorizedLabel;

    if (!groups.has(categoryName)) groups.set(categoryName, []);
    groups.get(categoryName).push({ id, item });
  });

  return [...groups.entries()]
    .sort(([a], [b]) =>
      a.localeCompare(b, "sk", { numeric: true, sensitivity: "accent" }),
    )
    .map(([categoryName, entries]) => ({
      categoryName,
      entries: entries.sort((a, b) =>
        a.item.listItemText.localeCompare(b.item.listItemText, "sk", {
          numeric: true,
          sensitivity: "accent",
        }),
      ),
    }));
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm test -- groupListItemsByCategory.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/components/lists/groupListItemsByCategory.js src/components/lists/groupListItemsByCategory.test.js
git commit -m "feat: group list items by stored categoryId instead of text-matching (#90)"
```

---

### Task 9: New `CatalogContext` resolvers — `resolveOwnCategoryId`, `resolveCategoryId`, `findOwnCatalogItemByText`, `categorySuggestionNames`

**Files:**
- Modify: `src/contexts/CatalogContext.jsx`
- Test: `src/contexts/CatalogContext.test.jsx`

**Interfaces:**
- Consumes: `categories`, `catalogItems`, `canManageCatalogItem`, `canManageCategory` (all already in `CatalogContext`).
- Produces (new, added to the context `value`):
  - `resolveOwnCategoryId(categoryName): Promise<string|null>` — own-only search, creates an own category if not found. (This is today's private `resolveOrCreateCategoryId`, renamed and exported, behavior unchanged.)
  - `resolveCategoryId(categoryName): Promise<string|null>` — searches all visible (own + system) categories by name first, reusing an id if found; creates a new **own** category only if no match anywhere.
  - `findOwnCatalogItemByText(text): object|null` — exact normalized-text lookup among catalog items the current user can manage.
  - `categorySuggestionNames: string[]` — own + system category names, deduped by name with own winning on collision.
- Modifies existing behavior: `saveToCatalog(text, categoryName)` now resolves and returns the `categoryId` (string) on success instead of `true`; returns `null` (not `false`) on failure. `moveCatalogItemToCategory(catalogItemId, categoryId)` now takes an already-resolved `categoryId` as its second argument instead of a category name — callers must resolve the name themselves first (via `resolveOwnCategoryId`).

- [ ] **Step 1: Write the failing tests**

In `src/contexts/CatalogContext.test.jsx`, the existing `saveToCatalog` describe block asserts a boolean result (e.g. `expect(screen.getByTestId("result")).toHaveTextContent("true")` after a successful save). Update `SaveProbe` (lines ~116-134) to render the resolved id instead of a boolean:

```js
function SaveProbe() {
  const { saveToCatalog: contextSaveToCatalog, catalogError } = useCatalog();
  const [result, setResult] = useState(null);
  return (
    <div>
      <button
        type="button"
        onClick={async () => {
          const categoryId = await contextSaveToCatalog("Maslo", "Mliečne");
          setResult(categoryId);
        }}
      >
        save
      </button>
      <span data-testid="result">{result ?? "null"}</span>
      <span data-testid="error">{catalogError ?? ""}</span>
    </div>
  );
}
```

Update the three success-case assertions in `describe("CatalogContext saveToCatalog", ...)` from `toHaveTextContent("true")` to `toHaveTextContent("cat-1")` / `toHaveTextContent("cat-new")` (matching whichever id that test's `createCategory`/existing-category setup resolves to), and the failure-case assertion from `toHaveTextContent("false")` to `toHaveTextContent("null")`.

Do the same for `MoveCatalogItemProbe` (lines ~206-224) — but note `moveCatalogItemToCategory` now takes a resolved `categoryId`, not a name, so update the probe's call and the describe block's tests to pass an id directly and assert the service was called with that id (no more `createCategory` involvement inside this function — the test's "creates a new category when no name match exists" case moves to the new `resolveOwnCategoryId` tests below instead):

```js
function MoveCatalogItemProbe() {
  const { moveCatalogItemToCategory: contextMove, catalogError } = useCatalog();
  const [result, setResult] = useState(null);
  return (
    <div>
      <button
        type="button"
        onClick={async () => {
          const success = await contextMove("item-1", "cat-1");
          setResult(success);
        }}
      >
        move
      </button>
      <span data-testid="result">{String(result)}</span>
      <span data-testid="error">{catalogError ?? ""}</span>
    </div>
  );
}

describe("CatalogContext moveCatalogItemToCategory", () => {
  it("calls the service with the given catalog item id and category id", async () => {
    moveCatalogItemToCategory.mockResolvedValueOnce();
    render(
      <CatalogProvider>
        <MoveCatalogItemProbe />
      </CatalogProvider>,
    );
    emitCatalog([]);
    emitCategories([]);

    await userEvent.click(screen.getByText("move"));

    expect(moveCatalogItemToCategory).toHaveBeenCalledWith("item-1", "cat-1");
    expect(screen.getByTestId("result")).toHaveTextContent("true");
  });

  it("returns false and surfaces the error message on failure", async () => {
    moveCatalogItemToCategory.mockRejectedValueOnce(new Error("permission denied"));
    render(
      <CatalogProvider>
        <MoveCatalogItemProbe />
      </CatalogProvider>,
    );
    emitCatalog([]);
    emitCategories([]);

    await userEvent.click(screen.getByText("move"));

    expect(screen.getByTestId("result")).toHaveTextContent("false");
    expect(screen.getByTestId("error")).toHaveTextContent("permission denied");
  });
});
```

Add new describe blocks at the end of the file for the new exports:

```js
function ResolveOwnCategoryIdProbe() {
  const { resolveOwnCategoryId } = useCatalog();
  const [result, setResult] = useState(null);
  return (
    <div>
      <button
        type="button"
        onClick={async () => setResult(await resolveOwnCategoryId("Mliečne"))}
      >
        resolve-own
      </button>
      <span data-testid="result">{result ?? "null"}</span>
    </div>
  );
}

describe("CatalogContext resolveOwnCategoryId", () => {
  it("reuses the user's own category matched by name", async () => {
    render(
      <CatalogProvider>
        <ResolveOwnCategoryIdProbe />
      </CatalogProvider>,
    );
    emitCatalog([]);
    emitCategories([
      { id: "cat-1", name: "Mliečne", createdBy: "test-uid", isSystem: false },
    ]);

    await userEvent.click(screen.getByText("resolve-own"));

    expect(createCategory).not.toHaveBeenCalled();
    expect(screen.getByTestId("result")).toHaveTextContent("cat-1");
  });

  it("forks a new own category when the name only matches a system category", async () => {
    createCategory.mockResolvedValueOnce("cat-new");
    render(
      <CatalogProvider>
        <ResolveOwnCategoryIdProbe />
      </CatalogProvider>,
    );
    emitCatalog([]);
    emitCategories([
      { id: "cat-sys", name: "Mliečne", createdBy: "admin-uid", isSystem: true },
    ]);

    await userEvent.click(screen.getByText("resolve-own"));

    expect(createCategory).toHaveBeenCalledWith("Mliečne", "test-uid", false);
    expect(screen.getByTestId("result")).toHaveTextContent("cat-new");
  });
});

function ResolveCategoryIdProbe() {
  const { resolveCategoryId } = useCatalog();
  const [result, setResult] = useState(null);
  return (
    <div>
      <button
        type="button"
        onClick={async () => setResult(await resolveCategoryId("Mliečne"))}
      >
        resolve
      </button>
      <span data-testid="result">{result ?? "null"}</span>
    </div>
  );
}

describe("CatalogContext resolveCategoryId", () => {
  it("reuses a system category matched by name without creating anything", async () => {
    render(
      <CatalogProvider>
        <ResolveCategoryIdProbe />
      </CatalogProvider>,
    );
    emitCatalog([]);
    emitCategories([
      { id: "cat-sys", name: "Mliečne", createdBy: "admin-uid", isSystem: true },
    ]);

    await userEvent.click(screen.getByText("resolve"));

    expect(createCategory).not.toHaveBeenCalled();
    expect(screen.getByTestId("result")).toHaveTextContent("cat-sys");
  });

  it("reuses the user's own category matched by name", async () => {
    render(
      <CatalogProvider>
        <ResolveCategoryIdProbe />
      </CatalogProvider>,
    );
    emitCatalog([]);
    emitCategories([
      { id: "cat-1", name: "Mliečne", createdBy: "test-uid", isSystem: false },
    ]);

    await userEvent.click(screen.getByText("resolve"));

    expect(createCategory).not.toHaveBeenCalled();
    expect(screen.getByTestId("result")).toHaveTextContent("cat-1");
  });

  it("creates a new own category when the name matches nothing at all", async () => {
    createCategory.mockResolvedValueOnce("cat-new");
    render(
      <CatalogProvider>
        <ResolveCategoryIdProbe />
      </CatalogProvider>,
    );
    emitCatalog([]);
    emitCategories([]);

    await userEvent.click(screen.getByText("resolve"));

    expect(createCategory).toHaveBeenCalledWith("Mliečne", "test-uid", false);
    expect(screen.getByTestId("result")).toHaveTextContent("cat-new");
  });
});

function FindOwnCatalogItemProbe({ text }) {
  const { findOwnCatalogItemByText } = useCatalog();
  const found = findOwnCatalogItemByText(text);
  return <span data-testid="result">{found ? found.id : "null"}</span>;
}

describe("CatalogContext findOwnCatalogItemByText", () => {
  it("finds a manageable catalog item by exact normalized text", () => {
    render(
      <CatalogProvider>
        <FindOwnCatalogItemProbe text="  mlieko  " />
      </CatalogProvider>,
    );
    emitCatalog([{ id: "ci-1", text: "Mlieko", createdBy: "test-uid" }]);
    emitCategories([]);

    expect(screen.getByTestId("result")).toHaveTextContent("ci-1");
  });

  it("returns null when the matching item belongs to someone else", () => {
    render(
      <CatalogProvider>
        <FindOwnCatalogItemProbe text="Mlieko" />
      </CatalogProvider>,
    );
    emitCatalog([{ id: "ci-1", text: "Mlieko", createdBy: "someone-else" }]);
    emitCategories([]);

    expect(screen.getByTestId("result")).toHaveTextContent("null");
  });

  it("returns null when there is no text match", () => {
    render(
      <CatalogProvider>
        <FindOwnCatalogItemProbe text="Banán" />
      </CatalogProvider>,
    );
    emitCatalog([{ id: "ci-1", text: "Mlieko", createdBy: "test-uid" }]);
    emitCategories([]);

    expect(screen.getByTestId("result")).toHaveTextContent("null");
  });
});

function SuggestionNamesProbe() {
  const { categorySuggestionNames } = useCatalog();
  return <span data-testid="result">{categorySuggestionNames.join(",")}</span>;
}

describe("CatalogContext categorySuggestionNames", () => {
  it("includes both own and system category names", () => {
    render(
      <CatalogProvider>
        <SuggestionNamesProbe />
      </CatalogProvider>,
    );
    emitCatalog([]);
    emitCategories([
      { id: "cat-1", name: "Mliečne", createdBy: "test-uid", isSystem: false },
      { id: "cat-2", name: "Novinky", createdBy: "admin", isSystem: true },
    ]);

    expect(screen.getByTestId("result")).toContain("Mliečne");
    expect(screen.getByTestId("result")).toContain("Novinky");
  });

  it("dedupes by name, own winning over a system category with the same name", () => {
    render(
      <CatalogProvider>
        <SuggestionNamesProbe />
      </CatalogProvider>,
    );
    emitCatalog([]);
    emitCategories([
      { id: "cat-sys", name: "Mliečne", createdBy: "admin", isSystem: true },
      { id: "cat-own", name: "Mliečne", createdBy: "test-uid", isSystem: false },
    ]);

    const names = screen.getByTestId("result").textContent.split(",");
    expect(names.filter((n) => n === "Mliečne")).toHaveLength(1);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test -- CatalogContext.test.jsx`
Expected: FAIL — `resolveOwnCategoryId`, `resolveCategoryId`, `findOwnCatalogItemByText`, `categorySuggestionNames` don't exist yet on the context value; `saveToCatalog`/`moveCatalogItemToCategory` still return/expect the old shapes.

- [ ] **Step 3: Implement the changes in `CatalogContext.jsx`**

Rename the existing private helper (currently `resolveOrCreateCategoryId`, lines ~81-88) to `resolveOwnCategoryId` and export it:

```js
  const resolveOwnCategoryId = async (categoryName) => {
    const trimmedName = categoryName.trim();
    const manageable = categories.filter((c) => canManageCategory(c));
    const existing = manageable.find(
      (c) => c.name.trim().toLowerCase() === trimmedName.toLowerCase(),
    );
    return existing?.id ?? serviceCreateCategory(trimmedName, user.uid, false);
  };
```

Add the new resolver right after it:

```js
  const resolveCategoryId = async (categoryName) => {
    const trimmedName = categoryName.trim();
    const existing = categories.find(
      (c) => c.name.trim().toLowerCase() === trimmedName.toLowerCase(),
    );
    return existing?.id ?? resolveOwnCategoryId(categoryName);
  };
```

Update `saveToCatalog` (lines ~90-100) to return the resolved id:

```js
  const saveToCatalog = async (text, categoryName) => {
    try {
      const categoryId = await resolveOwnCategoryId(categoryName);
      await serviceSaveToCatalog(text, categoryId, user.uid);
      setCatalogError(null);
      return categoryId;
    } catch (err) {
      setCatalogError(err.message);
      return null;
    }
  };
```

Update `moveCatalogItemToCategory` (lines ~102-112) to take a resolved `categoryId` instead of resolving a name itself:

```js
  const moveCatalogItemToCategory = async (itemId, categoryId) => {
    try {
      await serviceMoveCatalogItemToCategory(itemId, categoryId);
      setCatalogError(null);
      return true;
    } catch (err) {
      setCatalogError(err.message);
      return false;
    }
  };
```

Add `findOwnCatalogItemByText` and `categorySuggestionNames` near `isInCatalog` (lines ~62-70):

```js
  const findOwnCatalogItemByText = useCallback(
    (text) => {
      const normalized = text.trim().toLowerCase();
      return (
        catalogItems.find(
          (item) =>
            item.text.trim().toLowerCase() === normalized &&
            canManageCatalogItem(item),
        ) ?? null
      );
    },
    [catalogItems, canManageCatalogItem],
  );

  const categorySuggestionNames = useMemo(() => {
    const own = categories.filter((c) => !c.isSystem && c.createdBy === user?.uid);
    const rest = categories.filter((c) => c.isSystem || c.createdBy !== user?.uid);
    const byName = new Map();
    [...own, ...rest].forEach((c) => {
      const key = c.name.trim().toLowerCase();
      if (!byName.has(key)) byName.set(key, c);
    });
    return [...byName.values()].map((c) => c.name);
  }, [categories, user]);
```

Add `useMemo` to the existing `react` import at the top of the file (`useCallback` is already imported).

Add the four new names to the `value` object (near the end of the component, alongside the existing exports):

```js
    resolveOwnCategoryId,
    resolveCategoryId,
    findOwnCatalogItemByText,
    categorySuggestionNames,
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm test -- CatalogContext.test.jsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/contexts/CatalogContext.jsx src/contexts/CatalogContext.test.jsx
git commit -m "feat: add resolveOwnCategoryId/resolveCategoryId/findOwnCatalogItemByText/categorySuggestionNames to CatalogContext (#90)"
```

---

### Task 10: Repurpose `SaveToCatalogModal` into `AssignItemCategoryModal`

**Files:**
- Create: `src/components/modals/AssignItemCategoryModal.jsx` (content moved from `SaveToCatalogModal.jsx`)
- Delete: `src/components/modals/SaveToCatalogModal.jsx`
- Create: `src/components/modals/AssignItemCategoryModal.test.jsx` (content moved from `SaveToCatalogModal.test.jsx`)
- Delete: `src/components/modals/SaveToCatalogModal.test.jsx`

**Interfaces:**
- Produces: `<AssignItemCategoryModal visible itemText categories catalogError onConfirm onSkip />` — same shape as the old `SaveToCatalogModal` except `onSave` is renamed `onConfirm` (semantics: confirming no longer always means "save to catalog", per the design doc).

- [ ] **Step 1: Write the failing test file**

Create `src/components/modals/AssignItemCategoryModal.test.jsx` — identical to the current `SaveToCatalogModal.test.jsx` (read it first for the exact content) but importing `AssignItemCategoryModal` from `./AssignItemCategoryModal`, and with the prop `onSave` renamed to `onConfirm` throughout (both in the `renderModal` helper's default props and every `onSave`-referencing assertion, e.g. `expect(onSave)` becomes `expect(onConfirm)`).

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- AssignItemCategoryModal.test.jsx`
Expected: FAIL — file doesn't exist yet.

- [ ] **Step 3: Create the component**

Create `src/components/modals/AssignItemCategoryModal.jsx` with the same content as `src/components/modals/SaveToCatalogModal.jsx`, renaming the component and its `onSave` prop to `onConfirm`:

```jsx
import React, { useState } from "react";
import styled from "styled-components";
import { Trans, useTranslation } from "react-i18next";
import Button from "../ui/Button";
import Modal from "../ui/Modal";
import CategoryNameField from "./CategoryNameField";

const Message = styled.div`
  color: ${(props) => props.theme.colors.text};
  font-size: 0.95rem;
  margin-bottom: 12px;
`;

const Field = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
`;

const ErrorText = styled.p`
  font-size: 0.85rem;
  font-weight: 600;
  color: ${(props) => props.theme.colors.danger};
  margin: 0;
`;

const ButtonRow = styled.div`
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 16px;
`;

function AssignItemCategoryModal({
  visible,
  itemText,
  categories,
  catalogError,
  onConfirm,
  onSkip,
}) {
  const { t } = useTranslation();
  const [category, setCategory] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState(null);

  if (!visible) return null;

  const trimmedCategory = category.trim();

  const handleConfirm = async () => {
    if (!trimmedCategory) return;
    setLocalError(null);
    if (trimmedCategory.length < 3) {
      setLocalError(t("catalog.categoryTooShort"));
      return;
    }
    setSubmitting(true);
    const success = await onConfirm(itemText, category);
    setSubmitting(false);
    if (success) {
      setCategory("");
    }
  };

  const handleSkip = () => {
    setCategory("");
    onSkip();
  };

  return (
    <Modal onClose={handleSkip}>
      <Message>
        <Trans i18nKey="catalog.saveModalPrompt" values={{ itemText }}>
          Uložiť <strong>{{ itemText }}</strong> do katalógu?
        </Trans>
      </Message>
      <Field>
        <CategoryNameField
          value={category}
          onChange={setCategory}
          categories={categories}
          placeholder={t("catalog.categoryPlaceholder")}
        />
        {(catalogError || localError) && (
          <ErrorText>
            {t("common.errorPrefix", { message: catalogError || localError })}
          </ErrorText>
        )}
      </Field>
      <ButtonRow>
        <Button visible btnType="ghost" clicked={handleSkip}>
          {t("catalog.skip")}
        </Button>
        <Button
          visible
          clicked={handleConfirm}
          disabled={submitting || !trimmedCategory}
        >
          {t("catalog.save")}
        </Button>
      </ButtonRow>
    </Modal>
  );
}

export default AssignItemCategoryModal;
```

Delete `src/components/modals/SaveToCatalogModal.jsx` and `src/components/modals/SaveToCatalogModal.test.jsx`.

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test -- AssignItemCategoryModal.test.jsx`
Expected: PASS.

- [ ] **Step 5: Run the full unit suite to confirm nothing else references the deleted file**

Run: `npm test`
Expected: FAIL only on `ListDetailsPage.test.jsx` and any other file still importing `SaveToCatalogModal` — these are fixed in Task 11. Confirm via `grep -rn "SaveToCatalogModal" src` that the only remaining references are exactly the ones Task 11 will touch.

- [ ] **Step 6: Commit**

```bash
git add src/components/modals/AssignItemCategoryModal.jsx src/components/modals/AssignItemCategoryModal.test.jsx
git rm src/components/modals/SaveToCatalogModal.jsx src/components/modals/SaveToCatalogModal.test.jsx
git commit -m "refactor: rename SaveToCatalogModal to AssignItemCategoryModal (#90)"
```

---

### Task 11: Restructure `ListDetailsPage` around the three creation flows

**Files:**
- Modify: `src/pages/ListDetailsPage.jsx`
- Modify: `src/components/modals/CatalogPickerModal.jsx` (pass the whole item, not just its text, to `onPick`)
- Modify: `src/components/lists/ListOfItems.jsx` (reassign wiring, dedup category list, drop `matchedCatalogItem`)
- Modify: `src/components/lists/ListRow.jsx` (no change to its own logic — confirm `categoryNames` prop still flows through; see Step 5)
- Test: `src/pages/ListDetailsPage.test.jsx`
- Test: `src/components/lists/ListOfItems.test.jsx`
- Test: `src/components/modals/CatalogPickerModal.test.jsx`

This is the largest task in the plan — it wires together every context change from Tasks 7-10 into the actual add-item UI.

**Interfaces:**
- Consumes: `createItem(text, categoryId)` (Task 7), `groupListItemsByCategory(items, categories, label)` (Task 8), `resolveOwnCategoryId`/`resolveCategoryId`/`findOwnCatalogItemByText`/`categorySuggestionNames`/`saveToCatalog`/`moveCatalogItemToCategory(itemId, categoryId)` (Task 9), `AssignItemCategoryModal` (Task 10).
- Produces: `ListOfItems` gains a new prop `onReassignItemCategory(itemId, itemText, categoryName) => Promise<boolean>` (replaces the old `onReassignCategory(catalogItemId, categoryName)`); `categoryNames` prop is now sourced from `categorySuggestionNames`, not `manageableCategoryNames`, everywhere it's passed to a `CategoryNameField`-based component (`ListRow`'s reassign field, `AssignItemCategoryModal`'s `categories` prop).

- [ ] **Step 1: Update `CatalogPickerModal` to pass the whole item to `onPick`**

In `src/components/modals/CatalogPickerModal.jsx:104-111`, replace:

```jsx
      {items.map((item) => (
        <ItemButton
          key={item.id}
          type="button"
          onClick={() => onPick(item.text)}
        >
          {item.text}
        </ItemButton>
      ))}
```

with:

```jsx
      {items.map((item) => (
        <ItemButton
          key={item.id}
          type="button"
          onClick={() => onPick(item)}
        >
          {item.text}
        </ItemButton>
      ))}
```

In `src/components/modals/CatalogPickerModal.test.jsx`, find any test asserting `onPick` was called with a plain string (search for `onPick).toHaveBeenCalledWith`) and update it to assert the whole clicked item object instead — match the item fixture already used in that test's `catalogItems` prop.

- [ ] **Step 2: Update `ListOfItems` — drop `matchedCatalogItem`, rewire reassignment, dedup category list**

In `src/components/lists/ListOfItems.jsx`:

Replace the `groupListItemsByCategory` call (lines ~88-94):

```js
      const groups = groupListItemsByCategory(
        listItems,
        catalogItems,
        categories,
        currentUserId,
        t("catalog.uncategorized"),
      );
```

with:

```js
      const groups = groupListItemsByCategory(
        listItems,
        categories,
        t("catalog.uncategorized"),
      );
```

Replace the row-rendering block (lines ~108-134):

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

with:

```jsx
              {entries.map(({ id, item }) => {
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
                    canReassignCategory={canEditOrDelete}
                    categoryNames={categorySuggestionNames}
                    onReassignCategory={(newCategoryName) =>
                      onReassignItemCategory(id, item.listItemText, newCategoryName)
                    }
                  />
                );
              })}
```

Update the component's prop list (lines ~41-64): remove `catalogItems`, `canManageCatalogItem`, `manageableCategoryNames`, `onReassignCategory`; add `categorySuggestionNames` and `onReassignItemCategory`:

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
}) {
```

- [ ] **Step 3: Write the failing `ListOfItems` tests**

In `src/components/lists/ListOfItems.test.jsx`, update `renderListOfItems`'s default props (remove `catalogItems={[]}`, it's no longer a prop) and the `"ListOfItems category grouping"` describe block (lines ~119-156) to pass `categories` with `categoryId` directly on list items instead of relying on catalog-item text-matching:

```js
describe("ListOfItems category grouping", () => {
  const CATEGORIES = [
    { id: "cat-1", name: "Mliečne", createdBy: "test-uid", isSystem: false },
    { id: "cat-2", name: "Pekáreň", createdBy: "test-uid", isSystem: false },
  ];

  it("renders a heading per category, in alphabetical order", () => {
    const listItems = {
      item1: { listItemText: "Chlieb", listItemDone: false, categoryId: "cat-2" },
      item2: { listItemText: "Mlieko", listItemDone: false, categoryId: "cat-1" },
    };

    renderListOfItems({ listItems, categories: CATEGORIES });

    expect(screen.getByText("Mliečne")).toBeInTheDocument();
    expect(screen.getByText("Pekáreň")).toBeInTheDocument();
  });

  it("buckets an item with no categoryId under the translated uncategorized heading", () => {
    const listItems = { item1: { listItemText: "Banán", listItemDone: false } };

    renderListOfItems({ listItems, categories: CATEGORIES });

    expect(screen.getByText("Nezaradené")).toBeInTheDocument();
  });
});

describe("ListOfItems reassignment", () => {
  it("shows the reassign control for an item the current user can edit", () => {
    const listItems = {
      item1: { listItemText: "Mlieko", listItemDone: false, createdBy: "test-uid" },
    };

    renderListOfItems({ listItems, currentUserId: "test-uid", isListOwner: false });

    expect(
      screen.getByRole("button", { name: "presunúť položku do inej kategórie" }),
    ).toBeInTheDocument();
  });

  it("hides the reassign control for an item the current user cannot edit", () => {
    const listItems = {
      item1: { listItemText: "Mlieko", listItemDone: false, createdBy: "owner-uid" },
    };

    renderListOfItems({ listItems, currentUserId: "member-uid", isListOwner: false });

    expect(
      screen.queryByRole("button", { name: "presunúť položku do inej kategórie" }),
    ).not.toBeInTheDocument();
  });

  it("calls onReassignItemCategory with the item id, text, and typed category on confirm", async () => {
    const onReassignItemCategory = vi.fn().mockResolvedValue(true);
    const listItems = {
      item1: { listItemText: "Mlieko", listItemDone: false, createdBy: "test-uid" },
    };

    renderListOfItems({
      listItems,
      currentUserId: "test-uid",
      isListOwner: false,
      onReassignItemCategory,
    });

    await userEvent.click(
      screen.getByRole("button", { name: "presunúť položku do inej kategórie" }),
    );
    await userEvent.type(screen.getByPlaceholderText("Kategória"), "Ovocie");
    await userEvent.click(screen.getByText("Uložiť"));

    expect(onReassignItemCategory).toHaveBeenCalledWith("item1", "Mlieko", "Ovocie");
  });
});
```

Remove the now-obsolete `catalogItems` fixture (`CATALOG_ITEMS`) from this describe block entirely.

- [ ] **Step 4: Run the `ListOfItems` tests to verify they fail, then implement, then pass**

Run: `npm test -- ListOfItems.test.jsx`
Expected: FAIL (component still expects the old props/behavior from Step 2's not-yet-applied changes — apply Step 2 now if not already applied, then re-run).

After applying Step 2's changes: run `npm test -- ListOfItems.test.jsx` again.
Expected: PASS.

- [ ] **Step 5: Confirm `ListRow` needs no changes**

`ListRow.jsx` already takes `categoryNames` and calls `onReassignCategory(trimmedCategoryName)` generically (lines 87-133) — it has no knowledge of catalog items or ids, so it needs no source changes. Run `npm test -- ListRow.test.jsx` to confirm the existing suite still passes unmodified.

- [ ] **Step 6: Write the failing `ListDetailsPage` tests**

In `src/pages/ListDetailsPage.test.jsx`, update `baseCatalog` (lines ~54-71) to include the new context exports and drop ones no longer used by this page:

```js
const baseCatalog = {
  catalogItems: [],
  categories: [],
  categorySuggestionNames: [],
  isInCatalog: () => false,
  saveToCatalog: vi.fn(),
  resolveCategoryId: vi.fn(),
  resolveOwnCategoryId: vi.fn(),
  findOwnCatalogItemByText: () => null,
  updateCatalogItem: vi.fn(),
  deleteCatalogItem: vi.fn(),
  createCategory: vi.fn(),
  renameCategory: vi.fn(),
  deleteCategory: vi.fn(),
  canDeleteCategory: () => true,
  moveCatalogItemToCategory: vi.fn(),
  addItemToCategory: vi.fn(),
  canManageCatalogItem: () => false,
  canManageCategory: () => false,
  catalogError: null,
  clearCatalogError: vi.fn(),
};
```

Add a new describe block covering the three flows (place it alongside the existing `"ListDetailsPage valid list"` block, reusing its `LIST` fixture and `useAuth`/`useLists`/`useCatalog`/`useNavigate` mock-return setup pattern):

```js
describe("ListDetailsPage item creation flows", () => {
  const LIST = {
    listName: "Nákup",
    ownerId: "user-1",
    listSlug: "nakup",
    members: ["user-1"],
  };

  function setup(catalogOverrides = {}) {
    useAuth.mockReturnValue({ user: { uid: "user-1", email: "alice@example.com" } });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: LIST },
      items: {},
      findListBySlug: findListBySlugFor({ list1: LIST }),
    });
    useCatalog.mockReturnValue({ ...baseCatalog, ...catalogOverrides });
    renderAt("/list-editor/user-1/nakup");
  }

  it("Flow A: blocks item creation behind the category modal for genuinely new text, and dual-writes on confirm", async () => {
    const createItem = vi.fn();
    const saveToCatalog = vi.fn().mockResolvedValue("cat-new");
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: LIST },
      items: {},
      createItem,
      findListBySlug: findListBySlugFor({ list1: LIST }),
    });
    setup({ isInCatalog: () => false, saveToCatalog });

    await userEvent.click(screen.getByText("Pridať novú položku do zoznamu"));
    await userEvent.type(screen.getByRole("textbox"), "Jogurt");
    await userEvent.click(screen.getByText("Pridať"));

    expect(createItem).not.toHaveBeenCalled();
    await userEvent.type(screen.getByPlaceholderText("Kategória"), "Mliečne");
    await userEvent.click(screen.getByText("Uložiť"));

    expect(saveToCatalog).toHaveBeenCalledWith("Jogurt", "Mliečne");
    expect(createItem).toHaveBeenCalledWith("Jogurt", "cat-new");
  });

  it("Flow A skip: creates the item with no categoryId and does not touch the catalog", async () => {
    const createItem = vi.fn();
    const saveToCatalog = vi.fn();
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: LIST },
      items: {},
      createItem,
      findListBySlug: findListBySlugFor({ list1: LIST }),
    });
    setup({ isInCatalog: () => false, saveToCatalog });

    await userEvent.click(screen.getByText("Pridať novú položku do zoznamu"));
    await userEvent.type(screen.getByRole("textbox"), "Jogurt");
    await userEvent.click(screen.getByText("Pridať"));
    await userEvent.click(screen.getByText("Preskočiť"));

    expect(saveToCatalog).not.toHaveBeenCalled();
    expect(createItem).toHaveBeenCalledWith("Jogurt", undefined);
  });

  it("Flow B: blocks behind the category modal for text already in the catalog, and only sets categoryId (no catalog write)", async () => {
    const createItem = vi.fn();
    const resolveCategoryId = vi.fn().mockResolvedValue("cat-1");
    const saveToCatalog = vi.fn();
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: LIST },
      items: {},
      createItem,
      findListBySlug: findListBySlugFor({ list1: LIST }),
    });
    setup({ isInCatalog: () => true, resolveCategoryId, saveToCatalog });

    await userEvent.click(screen.getByText("Pridať novú položku do zoznamu"));
    await userEvent.type(screen.getByRole("textbox"), "Mlieko");
    await userEvent.click(screen.getByText("Pridať"));

    expect(createItem).not.toHaveBeenCalled();
    await userEvent.type(screen.getByPlaceholderText("Kategória"), "Mliečne");
    await userEvent.click(screen.getByText("Uložiť"));

    expect(saveToCatalog).not.toHaveBeenCalled();
    expect(resolveCategoryId).toHaveBeenCalledWith("Mliečne");
    expect(createItem).toHaveBeenCalledWith("Mlieko", "cat-1");
  });

  it("Flow C: picking from the catalog picker creates the item with the picked item's categoryId, no modal", async () => {
    const createItem = vi.fn();
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: LIST },
      items: {},
      createItem,
      findListBySlug: findListBySlugFor({ list1: LIST }),
    });
    setup({
      catalogItems: [{ id: "ci-1", text: "Mlieko", categoryId: "cat-1", createdBy: "user-1" }],
    });

    await userEvent.click(screen.getByRole("button", { name: "Vybrať z katalógu" }));
    await userEvent.click(screen.getByText("Mlieko"));

    expect(createItem).toHaveBeenCalledWith("Mlieko", "cat-1");
    expect(screen.queryByPlaceholderText("Kategória")).not.toBeInTheDocument();
  });
});
```

(Button label `"Pridať"` is confirmed against `item.addSubmit` in `src/locales/sk.json:32`.)

- [ ] **Step 7: Run the tests to verify they fail**

Run: `npm test -- ListDetailsPage.test.jsx`
Expected: FAIL — `ListDetailsPage.jsx` still eagerly creates items and imports the deleted `SaveToCatalogModal`.

- [ ] **Step 8: Rewrite `ListDetailsPage.jsx`**

Replace the import (line 12):

```js
import SaveToCatalogModal from "../components/modals/SaveToCatalogModal";
```

with:

```js
import AssignItemCategoryModal from "../components/modals/AssignItemCategoryModal";
```

Update the destructured `useCatalog()` values (lines ~94-111) to include the new exports and drop `catalogItems`'s old-purpose siblings that are no longer used directly by this page (keep `catalogItems` itself — still needed for `ListEditorForm`'s chip suggestions and `CatalogPickerModal`):

```js
  const {
    catalogItems,
    categories,
    categorySuggestionNames,
    isInCatalog,
    saveToCatalog,
    resolveCategoryId,
    findOwnCatalogItemByText,
    updateCatalogItem: updateCatalogItemInContext,
    deleteCatalogItem: deleteCatalogItemInContext,
    createCategory,
    renameCategory,
    deleteCategory,
    canDeleteCategory,
    moveCatalogItemToCategory,
    addItemToCategory,
    canManageCatalogItem,
    canManageCategory,
    catalogError,
    clearCatalogError,
  } = useCatalog();
```

Replace the `savingCatalogItemText` state (line 166) with:

```js
  const [pendingCategoryAssignment, setPendingCategoryAssignment] = useState(null);
```

Replace the non-editing branch of `listItemFormSubmitHandler` (lines ~198-217):

```js
    } else {
      if (!listItemText.trim()) {
        setLocalError(t("item.textRequired"));
        return;
      }
      if (isNameTooShort(listItemText)) {
        setLocalError(t("item.textTooShort"));
        return;
      }
      if (isDuplicateListItem(items, listItemText)) {
        setLocalError(t("item.duplicate"));
        return;
      }
      await createItem(listItemText);
      if (canEditCatalog !== false && !isInCatalog(listItemText)) {
        setSavingCatalogItemText(listItemText);
      }
      setListItemText("");
      setIsCreatingListItem(false);
    }
```

with:

```js
    } else {
      if (!listItemText.trim()) {
        setLocalError(t("item.textRequired"));
        return;
      }
      if (isNameTooShort(listItemText)) {
        setLocalError(t("item.textTooShort"));
        return;
      }
      if (isDuplicateListItem(items, listItemText)) {
        setLocalError(t("item.duplicate"));
        return;
      }
      setPendingCategoryAssignment({
        text: listItemText,
        alsoSaveToCatalog: !isInCatalog(listItemText),
      });
      setListItemText("");
      setIsCreatingListItem(false);
    }
```

Replace `handleSaveToCatalog`/`handleSkipCatalogSave` (lines ~264-276) with:

```js
  const handleConfirmCategoryAssignment = async (text, categoryName) => {
    const { alsoSaveToCatalog } = pendingCategoryAssignment;
    const categoryId = alsoSaveToCatalog
      ? await saveToCatalog(text, categoryName)
      : await resolveCategoryId(categoryName);
    if (!categoryId) return false;
    await createItem(text, categoryId);
    setPendingCategoryAssignment(null);
    return true;
  };

  const handleSkipCategoryAssignment = async () => {
    await createItem(pendingCategoryAssignment.text, undefined);
    setPendingCategoryAssignment(null);
    clearCatalogError();
  };

  const handleReassignItemCategory = async (itemId, itemText, categoryName) => {
    const categoryId = await resolveOwnCategoryId(categoryName);
    if (!categoryId) return false;
    await updateItem(itemId, { categoryId });
    const matchingCatalogItem = findOwnCatalogItemByText(itemText);
    if (matchingCatalogItem) {
      await moveCatalogItemToCategory(matchingCatalogItem.id, categoryId);
    }
    return true;
  };
```

`resolveOwnCategoryId` needs adding to the `useCatalog()` destructure above alongside `resolveCategoryId`.

Replace `handlePickCatalogItemFromAutocomplete` (lines ~308-315):

```js
  const handlePickCatalogItemFromAutocomplete = async (text) => {
    if (isDuplicateListItem(items, text)) {
      setLocalError(t("item.duplicate"));
      return;
    }
    await createItem(text);
    setListItemText("");
  };
```

with:

```js
  const handlePickCatalogItemFromAutocomplete = (text) => {
    if (isDuplicateListItem(items, text)) {
      setLocalError(t("item.duplicate"));
      return;
    }
    setPendingCategoryAssignment({ text, alsoSaveToCatalog: false });
    setListItemText("");
  };
```

Replace `handlePickCatalogItemFromPicker` (lines ~299-306):

```js
  const handlePickCatalogItemFromPicker = async (text) => {
    if (isDuplicateListItem(items, text)) {
      setLocalError(t("item.duplicate"));
      return;
    }
    await createItem(text);
    setIsCatalogPickerVisible(false);
  };
```

with:

```js
  const handlePickCatalogItemFromPicker = async (catalogItem) => {
    if (isDuplicateListItem(items, catalogItem.text)) {
      setLocalError(t("item.duplicate"));
      return;
    }
    await createItem(catalogItem.text, catalogItem.categoryId);
    setIsCatalogPickerVisible(false);
  };
```

Replace the `<SaveToCatalogModal ...>` JSX (lines ~467-474):

```jsx
      <SaveToCatalogModal
        visible={!!savingCatalogItemText}
        itemText={savingCatalogItemText}
        categories={manageableCategoryNames}
        catalogError={catalogError}
        onSave={handleSaveToCatalog}
        onSkip={handleSkipCatalogSave}
      />
```

with:

```jsx
      <AssignItemCategoryModal
        visible={!!pendingCategoryAssignment}
        itemText={pendingCategoryAssignment?.text}
        categories={categorySuggestionNames}
        catalogError={catalogError}
        onConfirm={handleConfirmCategoryAssignment}
        onSkip={handleSkipCategoryAssignment}
      />
```

Update the `<ListOfItems ...>` JSX (lines ~501-530) — remove `catalogItems`, `canManageCatalogItem`, `manageableCategoryNames`, `onReassignCategory`; add `categorySuggestionNames` and `onReassignItemCategory`:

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
      />
```

Also remove the now-unused `manageableCategoryNames` computation (search for `const manageableCategoryNames = categories.filter(...)`) if nothing else on this page still reads it — check its remaining use in the `<CatalogManageModal>` JSX further down; if `CatalogManageModal` still needs a manageable-names list for something unrelated to this task, keep the computation but rename clearly, otherwise delete it. (`CatalogManageModal` doesn't currently take a `manageableCategoryNames` prop — verify with `grep -n "manageableCategoryNames" src/pages/ListDetailsPage.jsx` after the edits above; if the only remaining reference was the one just removed, delete the `const manageableCategoryNames = ...` line entirely.)

**Leave `canEditCatalog` in place for now** — it's still destructured from `useAuth()` at line 72 and still passed to `<CatalogManageModal canEditCatalog={canEditCatalog} .../>` further down; removing it here would break that still-present prop. It's removed in Phase 3 (Task 16).

- [ ] **Step 9: Run the tests to verify they pass**

Run: `npm test -- ListDetailsPage.test.jsx`
Expected: PASS.

- [ ] **Step 10: Run the full unit suite**

Run: `npm test`
Expected: PASS. Fix any remaining fallout (e.g. other files importing the old `manageableCategoryNames` shape, or `ListEditorForm.test.jsx` if it referenced `SaveToCatalogModal` indirectly — it doesn't, per its own file, but confirm).

- [ ] **Step 11: Commit**

```bash
git add src/pages/ListDetailsPage.jsx src/pages/ListDetailsPage.test.jsx src/components/lists/ListOfItems.jsx src/components/lists/ListOfItems.test.jsx src/components/modals/CatalogPickerModal.jsx src/components/modals/CatalogPickerModal.test.jsx
git commit -m "feat: restructure item creation into three categoryId-assigning flows (#90)"
```

---

### Task 12: e2e coverage for the three creation flows and reassignment

**Files:**
- Create: `e2e/categoryid-on-item.spec.js`

**Interfaces:**
- Consumes: seeded mock accounts and catalog data from `mockStore.js` (alice's "Mliečne"/"Mlieko" category+item, bob's private "Iné"/"Sviečka", admin's system "Novinky" category).

- [ ] **Step 1: Write the e2e test**

Same conventions as Task 6 (`helpers.js`'s `login`, `page.fill("textarea", ...)`, `page.click('button:has-text("Pridať")')`). The catalog picker's category sections start collapsed (confirmed in `e2e/catalog-picker-counts.spec.js`) — opening it requires expanding "Môj katalóg (n)" and then the specific category heading before an item becomes clickable; icon-only buttons (catalog picker trigger, move-to-category) are queried via `getByLabel`, matching their `aria-label` (see `IconButton.jsx`), not `getByRole("button", ...)`.

```js
import { test, expect } from "@playwright/test";
import { ALICE, login } from "./helpers.js";

async function openList(page) {
  await login(page, ALICE);
  await page.click("text=Nákup");
  await page.waitForSelector("text=Chlieb");
}

async function addNewItem(page, text) {
  await page
    .getByRole("button", { name: "Pridať novú položku do zoznamu" })
    .click();
  await page.fill("textarea", text);
  await page.click('button:has-text("Pridať")');
}

test.describe("categoryId on list items", () => {
  test("brand-new item text blocks on category assignment and creates a catalog entry", async ({ page }) => {
    await openList(page);
    await addNewItem(page, "Jogurt");

    await expect(page.getByText(/do katalógu\?/)).toBeVisible();
    await page.getByPlaceholder("Kategória").fill("Mliečne");
    await page.click('button:has-text("Uložiť")');

    await expect(page.getByText("Mliečne")).toBeVisible();
    await expect(page.getByText("Jogurt")).toBeVisible();
  });

  test("skipping category assignment creates the item under Nezaradené with no catalog entry", async ({ page }) => {
    await openList(page);
    await addNewItem(page, "Banán");
    await page.getByRole("button", { name: "Preskočiť" }).click();

    await expect(page.getByText("Nezaradené")).toBeVisible();
    await expect(page.getByText("Banán")).toBeVisible();
  });

  test("picking a catalog item from the picker skips the modal entirely", async ({ page }) => {
    await openList(page);
    await page.getByLabel("Vybrať z katalógu").click();
    await page.getByText(/^Môj katalóg \(\d+\)$/).click();
    await page.getByText(/^Mliečne \(\d+\)$/).click();
    await page.getByText("Mlieko", { exact: true }).click();

    await expect(page.getByText(/do katalógu\?/)).not.toBeVisible();
    await expect(page.getByText("Mliečne")).toBeVisible();
  });

  test("reassigning one item's category does not affect another item with the same text", async ({ page }) => {
    await openList(page);
    await page.getByLabel("Vybrať z katalógu").click();
    await page.getByText(/^Môj katalóg \(\d+\)$/).click();
    await page.getByText(/^Mliečne \(\d+\)$/).click();
    await page.getByText("Mlieko", { exact: true }).click();

    await addNewItem(page, "Mlieko");
    await page.getByPlaceholder("Kategória").fill("Pekáreň");
    await page.click('button:has-text("Uložiť")');

    await expect(page.getByText("Mlieko", { exact: true })).toHaveCount(2);

    await page.getByLabel("presunúť položku do inej kategórie").first().click();
    await page.getByPlaceholder("Kategória").fill("Drogéria");
    await page.click('button:has-text("Uložiť")');

    await expect(page.getByText("Pekáreň")).toBeVisible();
    await expect(page.getByText("Drogéria")).toBeVisible();
  });
});
```

- [ ] **Step 2: Run the e2e suite**

Run: `npm run test:e2e -- categoryid-on-item.spec.js`
Expected: PASS. If any selector doesn't match (e.g. exact button label text), inspect via `npx playwright test categoryid-on-item.spec.js --debug` and correct the literal string against the actual rendered translation in `src/locales/sk.json`.

- [ ] **Step 3: Run the full e2e suite to confirm no regressions**

Run: `npm run test:e2e`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add e2e/categoryid-on-item.spec.js
git commit -m "test: e2e coverage for categoryId creation flows and reassignment (#90)"
```

---

# Phase 3 — Remove `catalogEnabled`

### Task 13: Remove `catalogEnabled` from `firestore.rules`

**Files:**
- Modify: `firestore.rules`

- [ ] **Step 1: Remove the `catalogEnabled()` function and its usages**

In `firestore.rules`, delete the `catalogEnabled()` function (near the top, alongside `isAdmin()`):

```
function catalogEnabled() {
  return profile().get('catalogEnabled', true) != false;
}
```

In `match /catalogCategories/{categoryId}`, replace:

```
allow create: if request.auth != null && catalogEnabled()
              && request.resource.data.createdBy == request.auth.uid
              && (request.resource.data.isSystem == false || isAdmin());
allow update, delete: if request.auth != null
              && (isAdmin() || (
                catalogEnabled()
                && resource.data.createdBy == request.auth.uid
                && resource.data.isSystem == false
              ));
```

with:

```
allow create: if request.auth != null
              && request.resource.data.createdBy == request.auth.uid
              && (request.resource.data.isSystem == false || isAdmin());
allow update, delete: if request.auth != null
              && (isAdmin() || (
                resource.data.createdBy == request.auth.uid
                && resource.data.isSystem == false
              ));
```

In `match /catalogItems/{itemId}`, replace:

```
allow create: if request.auth != null && catalogEnabled()
              && request.resource.data.createdBy == request.auth.uid
              && (
                isAdmin()
                || (targetCategory().createdBy == request.auth.uid && targetCategory().isSystem == false)
              );
allow update: if request.auth != null
              && (isAdmin() || (
                catalogEnabled()
                && resource.data.createdBy == request.auth.uid
                && (
                  !request.resource.data.diff(resource.data).affectedKeys().hasAny(['categoryId'])
                  || (targetCategory().createdBy == request.auth.uid && targetCategory().isSystem == false)
                )
              ));
allow delete: if request.auth != null
              && (isAdmin() || (catalogEnabled() && resource.data.createdBy == request.auth.uid));
```

with:

```
allow create: if request.auth != null
              && request.resource.data.createdBy == request.auth.uid
              && (
                isAdmin()
                || (targetCategory().createdBy == request.auth.uid && targetCategory().isSystem == false)
              );
allow update: if request.auth != null
              && (isAdmin() || (
                resource.data.createdBy == request.auth.uid
                && (
                  !request.resource.data.diff(resource.data).affectedKeys().hasAny(['categoryId'])
                  || (targetCategory().createdBy == request.auth.uid && targetCategory().isSystem == false)
                )
              ));
allow delete: if request.auth != null
              && (isAdmin() || resource.data.createdBy == request.auth.uid);
```

In `match /users/{uid}`, replace:

```
allow create: if request.auth != null && request.auth.uid == uid
              && !('role' in request.resource.data)
              && !('catalogEnabled' in request.resource.data);
allow update: if request.auth != null && request.auth.uid == uid
              && !request.resource.data.diff(resource.data).affectedKeys().hasAny(['role', 'catalogEnabled']);
```

with:

```
allow create: if request.auth != null && request.auth.uid == uid
              && !('role' in request.resource.data);
allow update: if request.auth != null && request.auth.uid == uid
              && !request.resource.data.diff(resource.data).affectedKeys().hasAny(['role']);
```

- [ ] **Step 2: Validate**

Run: `firebase deploy --only firestore:rules --dry-run`
Expected: no syntax errors.

- [ ] **Step 3: Commit**

```bash
git add firestore.rules
git commit -m "chore: remove catalogEnabled from firestore.rules, redundant with isSystem/createdBy/isAdmin checks (#90)"
```

---

### Task 14: Remove `canEditCatalog` from `AuthContext`

**Files:**
- Modify: `src/contexts/AuthContext.jsx:76-84`
- Test: `src/contexts/AuthContext.test.jsx`

- [ ] **Step 1: Remove the obsolete tests**

In `src/contexts/AuthContext.test.jsx`, delete the `"treats a not-yet-loaded profile as catalog-enabled"` and `"reports canEditCatalog false when the profile has catalogEnabled: false"` test cases (lines ~76-81 and ~91-97). In the remaining `Probe` component (lines ~48-56) and the `"defaults to non-admin and catalog-enabled..."` test (lines ~67-74), remove every `canEditCatalog` reference:

```js
function Probe() {
  const { isAdmin } = useAuth();
  return (
    <div>
      <span data-testid="isAdmin">{String(isAdmin)}</span>
    </div>
  );
}
```

```js
  it("defaults to non-admin once a profile with no role loads", () => {
    renderProbe();
    emitUser({ uid: "user-1", email: "alice@example.com" });
    emitProfile({ email: "alice@example.com" });

    expect(screen.getByTestId("isAdmin")).toHaveTextContent("false");
  });
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test -- AuthContext.test.jsx`
Expected: FAIL — `AuthContext.jsx` still provides `canEditCatalog` (harmless extra key) but the `Probe`'s missing `canEditCatalog` span means nothing fails yet from this side; the real failure comes from Step 1 leaving no `canEditCatalog`-testid assertions, which is correct — re-run after Step 3 to confirm PASS instead. (This test file has no code under test to fail against pre-emptively here since we're only deleting assertions — proceed directly to Step 3.)

- [ ] **Step 3: Remove `canEditCatalog` from `AuthContext.jsx`**

In `src/contexts/AuthContext.jsx`, replace:

```js
  const isAdmin = profile?.role === "admin";
  const canEditCatalog = profile?.catalogEnabled !== false;

  const value = {
    user,
    loading,
    authError,
    passwordResetSent,
    isAdmin,
    canEditCatalog,
    login,
```

with:

```js
  const isAdmin = profile?.role === "admin";

  const value = {
    user,
    loading,
    authError,
    passwordResetSent,
    isAdmin,
    login,
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm test -- AuthContext.test.jsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/contexts/AuthContext.jsx src/contexts/AuthContext.test.jsx
git commit -m "chore: remove canEditCatalog from AuthContext (#90)"
```

---

### Task 15: Simplify `canManageCategory`/`canManageCatalogItem` in `CatalogContext`

**Files:**
- Modify: `src/contexts/CatalogContext.jsx`
- Test: `src/contexts/CatalogContext.test.jsx`

- [ ] **Step 1: Update the tests**

In `src/contexts/CatalogContext.test.jsx`:

- Remove `canEditCatalog: true` / `canEditCatalog: false` from every `useAuth.mockReturnValue({...})` call in the file (search for `canEditCatalog` — appears in the shared `beforeEach` default and several per-test overrides).
- Delete the `"is false for the user's own item when canEditCatalog is false"` test (lines ~421-433) from `describe("CatalogContext canManageCatalogItem", ...)` — there's no longer a `catalogEnabled`-style flag to test against.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test -- CatalogContext.test.jsx`
Expected: FAIL — `useAuth` mock no longer returns `canEditCatalog`, but `canManageCategory`/`canManageCatalogItem` still reference it, so results silently change for tests that relied on the removed field being `true` by default (e.g. an item owned by `test-uid` might now read as manageable regardless — confirm by running before Step 3's implementation change; if everything happens to already pass because `undefined !== false` evaluates truthy the same way `true !== false` did, that's expected — this step's real failure signal is the deleted test still being referenced anywhere, which lint/test-run will catch as a stale import if you missed removing it).

- [ ] **Step 3: Simplify the implementation**

In `src/contexts/CatalogContext.jsx`, replace:

```js
  const canManageCategory = useCallback(
    (category) =>
      isAdmin ||
      (canEditCatalog !== false &&
        !category.isSystem &&
        category.createdBy === user?.uid),
    [isAdmin, canEditCatalog, user],
  );
```

with:

```js
  const canManageCategory = useCallback(
    (category) =>
      isAdmin || (!category.isSystem && category.createdBy === user?.uid),
    [isAdmin, user],
  );
```

Replace:

```js
  const canManageCatalogItem = useCallback(
    (item) =>
      isAdmin || (canEditCatalog !== false && item.createdBy === user?.uid),
    [isAdmin, canEditCatalog, user],
  );
```

with:

```js
  const canManageCatalogItem = useCallback(
    (item) => isAdmin || item.createdBy === user?.uid,
    [isAdmin, user],
  );
```

Update the destructure at the top of `CatalogProvider` — replace:

```js
  const { user, isAdmin, canEditCatalog } = useAuth();
```

with:

```js
  const { user, isAdmin } = useAuth();
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm test -- CatalogContext.test.jsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/contexts/CatalogContext.jsx src/contexts/CatalogContext.test.jsx
git commit -m "chore: drop canEditCatalog from canManageCategory/canManageCatalogItem (#90)"
```

---

### Task 16: Remove `canEditCatalog` from `CatalogManageModal` and wire `resolveOwnCategoryId` into its move-to-category flow

**Files:**
- Modify: `src/components/modals/CatalogManageModal.jsx`
- Modify: `src/pages/ListDetailsPage.jsx` (drop the `canEditCatalog` prop passed to `CatalogManageModal`; add `resolveOwnCategoryId`)
- Test: `src/components/modals/CatalogManageModal.test.jsx`

Recall from Task 9: `moveCatalogItemToCategory` now takes a `categoryId`, not a name — `CatalogManageModal`'s own "move item" flow (`saveMove`, distinct from the list-row reassignment built in Task 11) must resolve the typed name to an id itself before calling it.

- [ ] **Step 1: Update the test**

In `src/components/modals/CatalogManageModal.test.jsx`, remove `canEditCatalog` from every `renderModal`/default-props call (search for `canEditCatalog`) and delete the `"shows the disabled notice when canEditCatalog is false"` test (line ~486). Add a `resolveOwnCategoryId` mock (`vi.fn().mockResolvedValue("cat-1")`) to the default render props, and update any existing "move item" test to assert `onMoveItemToCategory` is now called with the resolved id rather than the typed name — find the current move-item test (search for `onMoveItemToCategory` in this file) and change its assertion from the typed category name to the mocked resolver's return value.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test -- CatalogManageModal.test.jsx`
Expected: FAIL — component still renders the disabled notice conditionally on a `canEditCatalog` prop that tests no longer pass meaningfully, and `saveMove` still calls `onMoveItemToCategory` with a raw name.

- [ ] **Step 3: Update the component**

In `src/components/modals/CatalogManageModal.jsx`, remove the `canEditCatalog` prop (line 106) and the `Notice` render (line 326):

```jsx
      {!canEditCatalog && <Notice>{t("catalog.manageDisabled")}</Notice>}
```

Delete this line entirely. Remove `canEditCatalog` from the function's destructured props list.

Add a new prop `resolveOwnCategoryId` to the destructured props, and update `saveMove` (lines ~188-197):

```js
  const saveMove = async () => {
    const trimmed = moveCategoryName.trim();
    setLocalError(null);
    if (trimmed.length < 3) {
      setLocalError(t("catalog.categoryTooShort"));
      return;
    }
    const success = await onMoveItemToCategory(movingId, trimmed);
    if (success) cancelMove();
  };
```

with:

```js
  const saveMove = async () => {
    const trimmed = moveCategoryName.trim();
    setLocalError(null);
    if (trimmed.length < 3) {
      setLocalError(t("catalog.categoryTooShort"));
      return;
    }
    const categoryId = await resolveOwnCategoryId(trimmed);
    if (!categoryId) return;
    const success = await onMoveItemToCategory(movingId, categoryId);
    if (success) cancelMove();
  };
```

- [ ] **Step 4: Update `ListDetailsPage.jsx`'s `<CatalogManageModal>` JSX**

Remove `canEditCatalog={canEditCatalog}` and add `resolveOwnCategoryId={resolveOwnCategoryId}` (already destructured from `useCatalog()` in Task 11's Step 8) to the `<CatalogManageModal ...>` element (around line 556-577). Also remove the now-fully-unused `canEditCatalog` destructure from `useAuth()` at the top of `ListDetailsPage.jsx` (line 72) — this was deliberately left in place during Task 11; remove it now that Task 14 has removed `canEditCatalog` from `AuthContext` entirely.

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npm test -- CatalogManageModal.test.jsx ListDetailsPage.test.jsx`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/components/modals/CatalogManageModal.jsx src/components/modals/CatalogManageModal.test.jsx src/pages/ListDetailsPage.jsx
git commit -m "chore: remove canEditCatalog from CatalogManageModal, resolve category names via resolveOwnCategoryId (#90)"
```

---

### Task 17: Remove the `catalog.manageDisabled` i18n key

**Files:**
- Modify: `src/locales/sk.json:69`
- Modify: `src/locales/en.json:69`

- [ ] **Step 1: Remove the key from both locale files**

Delete the line `"catalog.manageDisabled": "Vaše úpravy katalógu boli dočasne pozastavené.",` from `src/locales/sk.json` and `"catalog.manageDisabled": "Your catalog edits have been temporarily suspended.",` from `src/locales/en.json`.

- [ ] **Step 2: Run the locale consistency test**

Run: `npm test -- locales.test.js`
Expected: PASS — this test (per its existing purpose) checks sk/en have matching key sets; removing the key from both keeps them in sync.

- [ ] **Step 3: Run the full unit suite**

Run: `npm test`
Expected: PASS — confirms no remaining code references `t("catalog.manageDisabled")` (it was only used in `CatalogManageModal.jsx`, removed in Task 16).

- [ ] **Step 4: Commit**

```bash
git add src/locales/sk.json src/locales/en.json
git commit -m "chore: remove unused catalog.manageDisabled translation key (#90)"
```

---

# Finishing

### Task 18: Version bump, full verification, PR

**Files:**
- Modify: `package.json`
- Modify: `package-lock.json` (version field only, via `npm version`)

- [ ] **Step 1: Bump the version**

```bash
npm version minor --no-git-tag-version
```

Expected: `package.json`'s `"version"` goes from `0.17.1` to `0.18.0` (minor bump — removes a flag, changes item-creation UX and schema, not a patch-level fix).

- [ ] **Step 2: Full verification sweep**

```bash
npm run lint
npm test
npm run test:e2e
npm run build
```

Expected: all four pass clean.

- [ ] **Step 3: Commit the version bump**

```bash
git add package.json package-lock.json
git commit -m "chore: bump version to 0.18.0"
```

- [ ] **Step 4: Push and open the PR**

```bash
git push -u origin fix/catalog-categoryid-and-privacy-90
gh pr create --title "Store categoryId on list items, scope catalog privacy, remove catalogEnabled (#90)" --body "$(cat <<'EOF'
## Summary
- Scopes catalogItems/catalogCategories reads to the current user's own + system (fixes the cross-user catalog leak behind issue #90's live symptom).
- Adds categoryId to list items at creation time across all three add-item paths, replacing render-time fuzzy text-matching.
- Redefines the per-item "move to category" action to be scoped to the one item clicked instead of retroactive across every list.
- Removes the catalogEnabled user flag (found redundant with existing isSystem/createdBy/isAdmin write checks, never exercised by any test).

Design: docs/superpowers/specs/2026-08-02-categoryid-on-item-design.md
Plan: docs/superpowers/plans/2026-08-02-categoryid-on-item-implementation.md

## Test plan
- [ ] npm run lint
- [ ] npm test
- [ ] npm run test:e2e
- [ ] npm run build
- [ ] Manual smoke test against real conakupit-v2 project after rules deploy

🤖 Generated with [Claude Code](https://claude.com/claude-code)
EOF
)"
```

Do not merge — per project convention, only the user merges PRs.

- [ ] **Step 5: Note remaining PR hygiene from the privacy-fix plan**

PR #92 (branch `test/issue-90-chip-category-regression`) still has a description wrongly claiming "Closes #90 (no behavior change needed)". Flag this to the user for correction or closure once this PR is up — not part of this plan's commits, since it's a different, already-open PR.
