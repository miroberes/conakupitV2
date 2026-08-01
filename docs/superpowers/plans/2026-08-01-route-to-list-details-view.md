# Route to List Details View — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Clicking a list on `/list-editor` navigates to a dedicated `/list-editor/:userId/:listSlug` detail view showing only that list's items; all list-level actions (rename, share, delete) move to that detail view.

**Architecture:** Add a `listSlug` field to list documents (generated client-side on create/rename, backfilled for existing lists via a one-time admin script). `ListEditorPage` shrinks to an overview that only creates lists and links into detail views. A new `ListDetailsPage` resolves `:userId/:listSlug` against `ListsContext`'s `lists`, and owns everything that today lives inline on `ListEditorPage`: item CRUD, catalog modals, and list rename/share/delete. No new "modal state" hooks are introduced — since each page now owns a disjoint set of modals (create-only vs. everything else), there's no duplication between the two pages left to eliminate.

**Tech Stack:** React 18, React Router DOM, styled-components, react-i18next, Firestore (`firebase` + `firebase-admin` for the one-time migration script), Vitest + Testing Library, Playwright.

## Global Constraints

- Firebase project is `conakupit-v2` (see `.firebaserc` / CLAUDE.md).
- All user-facing strings are translated in both `src/locales/en.json` and `src/locales/sk.json` — every new key needs both.
- `npm run lint` only lints `./src`; `scripts/` (the migration script) is not linted or built, so it can use plain Node/CommonJS-unfriendly ESM without touching the app's Vite/ESLint setup.
- `lists` from `ListsContext` is a plain object keyed by Firestore document id (`{ [listId]: listData }`), never an array.
- Slug uniqueness is scoped per `ownerId`, not global.
- Interactive create/rename never auto-suffixes on a slug collision — it shows an error and requires the user to change the name. Auto-suffixing only happens inside the one-time migration script, which has no user to ask.
- Every PR to this repo bumps `package.json`'s version (project convention) — done in the final task here.

---

### Task 1: Slug generation utility

**Files:**
- Create: `src/utils/slug.js`
- Test: `src/utils/slug.test.js`

**Interfaces:**
- Produces: `slugify(name: string): string`, `hasSlugCollision(lists: object|null, ownerId: string, slug: string, excludeListId?: string|null): boolean` — both used by every later task that generates or checks a slug.

- [ ] **Step 1: Write the failing test**

```js
// src/utils/slug.test.js
import { describe, expect, it } from "vitest";
import { hasSlugCollision, slugify } from "./slug";

describe("slugify", () => {
  it("lowercases, hyphenates, and strips special characters", () => {
    expect(slugify("My Grocery's List!")).toBe("my-grocery-s-list");
  });

  it("strips diacritics so Slovak names stay URL-safe", () => {
    expect(slugify("Nákup")).toBe("nakup");
  });

  it("collapses repeated separators into a single hyphen", () => {
    expect(slugify("Foo   Bar--Baz")).toBe("foo-bar-baz");
  });

  it("trims leading and trailing hyphens", () => {
    expect(slugify("  !Hello!  ")).toBe("hello");
  });

  it("falls back to a stable placeholder when nothing survives cleaning", () => {
    expect(slugify("!!!???")).toBe("list");
  });
});

describe("hasSlugCollision", () => {
  const lists = {
    "list-1": { ownerId: "owner-a", listSlug: "groceries" },
    "list-2": { ownerId: "owner-b", listSlug: "groceries" },
  };

  it("returns true when another list owned by the same user has the slug", () => {
    expect(hasSlugCollision(lists, "owner-a", "groceries")).toBe(true);
  });

  it("returns false when the matching slug belongs to a different owner", () => {
    expect(hasSlugCollision(lists, "owner-c", "groceries")).toBe(false);
  });

  it("excludes the given list id from the check (for renames)", () => {
    expect(hasSlugCollision(lists, "owner-a", "groceries", "list-1")).toBe(false);
  });

  it("returns false when lists is null", () => {
    expect(hasSlugCollision(null, "owner-a", "groceries")).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/utils/slug.test.js`
Expected: FAIL — `Cannot find module './slug'`

- [ ] **Step 3: Write minimal implementation**

```js
// src/utils/slug.js
export function slugify(name) {
  const base = name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return base || "list";
}

export function hasSlugCollision(lists, ownerId, slug, excludeListId = null) {
  return Object.entries(lists || {}).some(
    ([id, list]) =>
      id !== excludeListId && list.ownerId === ownerId && list.listSlug === slug,
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/utils/slug.test.js`
Expected: PASS (9 tests)

- [ ] **Step 5: Commit**

```bash
git add src/utils/slug.js src/utils/slug.test.js
git commit -m "feat: add slug generation and collision-check utilities"
```

---

### Task 2: Relocate shared list/item validation helpers out of ListEditorPage

**Why:** `isNameTooShort` and `isDuplicateListItem` currently live inside `src/pages/ListEditorPage.jsx`. After Task 6, item handling (which uses `isDuplicateListItem`) moves to the new `ListDetailsPage`, while `ListEditorPage` (which uses `isNameTooShort`) keeps only list creation. Both pages need both/either function, so they move to a shared module first to avoid duplicating them later.

**Files:**
- Create: `src/utils/listValidation.js`
- Test: `src/utils/listValidation.test.js`
- Modify: `src/pages/ListEditorPage.jsx:1-35` (remove the two `export function` blocks, add an import)
- Modify: `src/pages/ListEditorPage.test.jsx:1-63` (drop the two relocated `describe` blocks, fix the import)

**Interfaces:**
- Produces: `isNameTooShort(text: string): boolean`, `isDuplicateListItem(items: object|null, text: string): boolean` — consumed by Task 5 (`ListEditorPage`) and Task 6 (`ListDetailsPage`).

- [ ] **Step 1: Write the failing test**

```js
// src/utils/listValidation.test.js
import { describe, expect, it } from "vitest";
import { isDuplicateListItem, isNameTooShort } from "./listValidation";

const ITEMS = {
  item1: { listItemText: "Mlieko", listItemDone: false },
  item2: { listItemText: "Chlieb", listItemDone: true },
};

describe("isDuplicateListItem", () => {
  it("returns true for an exact match", () => {
    expect(isDuplicateListItem(ITEMS, "Mlieko")).toBe(true);
  });

  it("returns true for a case-insensitive match", () => {
    expect(isDuplicateListItem(ITEMS, "mlieko")).toBe(true);
  });

  it("returns true for a whitespace-trimmed match", () => {
    expect(isDuplicateListItem(ITEMS, "  Mlieko  ")).toBe(true);
  });

  it("returns false when there is no match", () => {
    expect(isDuplicateListItem(ITEMS, "Maslo")).toBe(false);
  });

  it("returns false when there are no items yet", () => {
    expect(isDuplicateListItem(null, "Mlieko")).toBe(false);
  });
});

describe("isNameTooShort", () => {
  it("returns true for a 1-character string", () => {
    expect(isNameTooShort("a")).toBe(true);
  });

  it("returns true for a 2-character string", () => {
    expect(isNameTooShort("ab")).toBe(true);
  });

  it("returns false for a 3-character string", () => {
    expect(isNameTooShort("abc")).toBe(false);
  });

  it("returns true when trimming brings it under 3 characters", () => {
    expect(isNameTooShort("  ab  ")).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/utils/listValidation.test.js`
Expected: FAIL — `Cannot find module './listValidation'`

- [ ] **Step 3: Write minimal implementation, then update the two call sites**

```js
// src/utils/listValidation.js
export function isDuplicateListItem(items, text) {
  if (!items) return false;
  const normalized = text.trim().toLowerCase();
  return Object.values(items).some(
    (item) => item.listItemText.trim().toLowerCase() === normalized,
  );
}

export function isNameTooShort(text) {
  return text.trim().length < 3;
}
```

In `src/pages/ListEditorPage.jsx`, delete the two `export function isDuplicateListItem` / `export function isNameTooShort` blocks (current lines 25-35) and add, alongside the other imports at the top:

```js
import { isDuplicateListItem, isNameTooShort } from "../utils/listValidation";
```

In `src/pages/ListEditorPage.test.jsx`, change:

```js
import ListEditorPage, {
  isDuplicateListItem,
  isNameTooShort,
} from "./ListEditorPage";
```

to:

```js
import ListEditorPage from "./ListEditorPage";
```

and delete the two `describe("isDuplicateListItem", ...)` / `describe("isNameTooShort", ...)` blocks (now covered by `src/utils/listValidation.test.js`).

- [ ] **Step 4: Run tests to verify everything still passes**

Run: `npx vitest run src/utils/listValidation.test.js src/pages/ListEditorPage.test.jsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/utils/listValidation.js src/utils/listValidation.test.js src/pages/ListEditorPage.jsx src/pages/ListEditorPage.test.jsx
git commit -m "refactor: move list/item validation helpers to a shared utils module"
```

---

### Task 3: Persist `listSlug` through the service layer

**Files:**
- Modify: `src/services/mockStore.js` (`seed`, `createList`, `updateListName`)
- Modify: `src/services/lists.mock.js` (`createList`, `updateList`)
- Modify: `src/services/lists.real.js` (`createList`, `updateList`)
- Test: `src/services/mockStore.test.js`

**Interfaces:**
- Produces: `createList(uid, ownerEmail, name, listSlug)` and `updateList(listId, name, listSlug)` (both service layers) — consumed by Task 4 (`ListsContext`).

- [ ] **Step 1: Write the failing tests**

Add to `src/services/mockStore.test.js`, inside `describe("mockStore lists and items", ...)`:

```js
it("persists the given listSlug when creating a list", () => {
  const alice = store.findUserByEmail("alice@example.com");
  let aliceLists;
  store.subscribeToLists(alice.uid, (data) => {
    aliceLists = data;
  });

  store.createList(alice.uid, alice.email, "Nový zoznam", "novy-zoznam");

  const created = Object.values(aliceLists).find(
    (l) => l.listName === "Nový zoznam",
  );
  expect(created.listSlug).toBe("novy-zoznam");
});

it("updateListName persists a new listSlug alongside the new name", () => {
  const alice = store.findUserByEmail("alice@example.com");
  let aliceLists;
  store.subscribeToLists(alice.uid, (data) => {
    aliceLists = data;
  });
  store.createList(alice.uid, alice.email, "Starý názov", "stary-nazov");
  const listId = Object.keys(aliceLists).find(
    (id) => aliceLists[id].listName === "Starý názov",
  );

  store.updateListName(listId, "Nový názov", "novy-nazov");

  expect(aliceLists[listId].listName).toBe("Nový názov");
  expect(aliceLists[listId].listSlug).toBe("novy-nazov");
});
```

Add a new top-level describe for the seed data:

```js
describe("mockStore seeded list slugs", () => {
  it("seeds listSlug values for the seeded lists", () => {
    const alice = store.findUserByEmail("alice@example.com");
    let aliceLists;
    store.subscribeToLists(alice.uid, (data) => {
      aliceLists = data;
    });
    const nakup = Object.values(aliceLists).find((l) => l.listName === "Nákup");
    expect(nakup.listSlug).toBe("nakup");

    const bob = store.findUserByEmail("bob@example.com");
    let bobLists;
    store.subscribeToLists(bob.uid, (data) => {
      bobLists = data;
    });
    const drogeria = Object.values(bobLists).find((l) => l.listName === "Drogéria");
    expect(drogeria.listSlug).toBe("drogeria");
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/services/mockStore.test.js`
Expected: FAIL — `created.listSlug` / `nakup.listSlug` etc. are `undefined`

- [ ] **Step 3: Implement**

In `src/services/mockStore.js`, update `seed()` to add `listSlug` to both seeded lists:

```js
listsById.set(nakupId, {
  listName: "Nákup",
  listSlug: "nakup",
  ownerId: aliceUid,
  ownerEmail: "alice@example.com",
  members: [aliceUid, bobUid, adminUid],
  sharedWith: {
    [bobUid]: "bob@example.com",
    [adminUid]: "admin@example.com",
  },
  createdAt: nextCreatedAt(),
});
```

```js
listsById.set(drogeriaId, {
  listName: "Drogéria",
  listSlug: "drogeria",
  ownerId: bobUid,
  ownerEmail: "bob@example.com",
  members: [bobUid],
  sharedWith: {},
  createdAt: nextCreatedAt(),
});
```

Update `createList` and `updateListName`:

```js
export function createList(uid, ownerEmail, name, listSlug) {
  ensureStore();
  const id = nextId();
  listsById.set(id, {
    listName: name,
    listSlug,
    ownerId: uid,
    ownerEmail,
    members: [uid],
    sharedWith: {},
    createdAt: nextCreatedAt(),
  });
  itemsByListId.set(id, new Map());
  listsTopic.publish();
}

export function updateListName(listId, name, listSlug) {
  ensureStore();
  listsById.set(listId, {
    ...listsById.get(listId),
    listName: name,
    listSlug,
  });
  listsTopic.publish();
}
```

In `src/services/lists.mock.js`:

```js
export async function createList(uid, ownerEmail, name, listSlug) {
  store.createList(uid, ownerEmail, name, listSlug);
}

export async function updateList(listId, name, listSlug) {
  store.updateListName(listId, name, listSlug);
}
```

In `src/services/lists.real.js`:

```js
export async function createList(uid, ownerEmail, name, listSlug) {
  const db = getFirebaseDb();
  await addDoc(collection(db, "lists"), {
    listName: name,
    listSlug,
    ownerId: uid,
    ownerEmail,
    members: [uid],
    sharedWith: {},
    createdAt: serverTimestamp(),
  });
}

export async function updateList(listId, name, listSlug) {
  await updateDoc(doc(getFirebaseDb(), "lists", listId), {
    listName: name,
    listSlug,
  });
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/services/mockStore.test.js`
Expected: PASS

Also run the full unit suite to confirm the seed change didn't break anything relying on the old seed shape:

Run: `npm test`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/services/mockStore.js src/services/lists.mock.js src/services/lists.real.js src/services/mockStore.test.js
git commit -m "feat: persist listSlug through the list service layer"
```

---

### Task 4: Thread `listSlug` through ListsContext, add `findListBySlug`

**Files:**
- Modify: `src/contexts/ListsContext.jsx:106-116,166-192` (`createList`, `updateList`, context value)
- Test: `src/contexts/ListsContext.test.jsx`

**Interfaces:**
- Consumes: `serviceCreateList(uid, ownerEmail, name, listSlug)`, `serviceUpdateList(listId, name, listSlug)` from Task 3.
- Produces: `createList(name, listSlug)`, `updateList(listId, name, listSlug)`, `findListBySlug(userId, listSlug): { id, ...listData } | null` on the `useLists()` value — consumed by Task 5 (`ListEditorPage`) and Task 6 (`ListDetailsPage`).

- [ ] **Step 1: Write the failing tests**

Add near the top of `src/contexts/ListsContext.test.jsx`, alongside the other probe components:

```jsx
function CreateListProbe() {
  const { createList: contextCreateList } = useLists();
  return (
    <button
      type="button"
      onClick={() => contextCreateList("Nový zoznam", "novy-zoznam")}
    >
      create
    </button>
  );
}

function FindListBySlugProbe({ userId, listSlug }) {
  const { findListBySlug } = useLists();
  const [result, setResult] = useState(null);
  return (
    <div>
      <button
        type="button"
        onClick={() => setResult(findListBySlug(userId, listSlug))}
      >
        find
      </button>
      <span data-testid="result">{result ? result.id : "null"}</span>
    </div>
  );
}
```

Update the `beforeEach` to also reset the newly-asserted mock:

```js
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
  createList.mockClear();
});
```

(`createList` must also be imported from `../services/lists` at the top of the file — it already is via the existing `vi.mock` block.)

Add new describe blocks at the end of the file:

```js
describe("ListsContext createList", () => {
  it("passes the given slug through to the service layer", async () => {
    render(
      <ListsProvider>
        <CreateListProbe />
      </ListsProvider>,
    );
    emitLists({});

    await userEvent.click(screen.getByText("create"));

    expect(createList).toHaveBeenCalledWith(
      "test-uid",
      "alice@example.com",
      "Nový zoznam",
      "novy-zoznam",
    );
  });
});

describe("ListsContext findListBySlug", () => {
  it("finds a list owned by the given user with the matching slug", async () => {
    render(
      <ListsProvider>
        <FindListBySlugProbe userId="owner-1" listSlug="groceries" />
      </ListsProvider>,
    );
    emitLists({
      "list-1": {
        listName: "Groceries",
        ownerId: "owner-1",
        listSlug: "groceries",
      },
    });

    await userEvent.click(screen.getByText("find"));

    expect(screen.getByTestId("result")).toHaveTextContent("list-1");
  });

  it("returns null when no list matches", async () => {
    render(
      <ListsProvider>
        <FindListBySlugProbe userId="owner-1" listSlug="nonexistent" />
      </ListsProvider>,
    );
    emitLists({
      "list-1": {
        listName: "Groceries",
        ownerId: "owner-1",
        listSlug: "groceries",
      },
    });

    await userEvent.click(screen.getByText("find"));

    expect(screen.getByTestId("result")).toHaveTextContent("null");
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/contexts/ListsContext.test.jsx`
Expected: FAIL — `createList` called with only 3 args; `findListBySlug` is not a function

- [ ] **Step 3: Implement**

In `src/contexts/ListsContext.jsx`, replace `createList` and `updateList`, and add `findListBySlug`:

```js
const createList = async (name, listSlug) => {
  if (!user) return;
  await serviceCreateList(user.uid, user.email, name, listSlug);
};

const updateList = async (listId, name, listSlug) => {
  await serviceUpdateList(listId, name, listSlug);
  if (currentListId === listId) {
    setCurrentListName(name);
  }
};

const findListBySlug = (userId, listSlug) => {
  const entry = Object.entries(lists || {}).find(
    ([, l]) => l.ownerId === userId && l.listSlug === listSlug,
  );
  return entry ? { id: entry[0], ...entry[1] } : null;
};
```

Add `findListBySlug` to the `value` object passed to `ListsContext.Provider`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/contexts/ListsContext.test.jsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/contexts/ListsContext.jsx src/contexts/ListsContext.test.jsx
git commit -m "feat: thread listSlug through ListsContext and add findListBySlug"
```

---

### Task 5: Simplify `ListOfLists` and `ListEditorPage` to a navigate-only overview

**Why:** Clicking a list now always navigates to its detail view instead of toggling inline expansion, so the per-row edit/share/delete icons (which only ever appeared for the "currently expanded" row) and the `listContent` inline-items slot have nothing left to gate on and are removed. `ListEditorPage` keeps only list creation.

**Files:**
- Modify: `src/components/lists/ListOfLists.jsx` (full rewrite)
- Modify: `src/components/lists/ListOfLists.test.jsx` (full rewrite)
- Modify: `src/pages/ListEditorPage.jsx` (full rewrite)
- Modify: `src/pages/ListEditorPage.test.jsx` (full rewrite)
- Modify: `src/locales/en.json`, `src/locales/sk.json` (add `list.slugDuplicate`)

**Interfaces:**
- Consumes: `slugify`, `hasSlugCollision` (Task 1), `isNameTooShort` (Task 2), `createList(name, listSlug)` (Task 4).
- Produces: `ListOfLists({ lists, clicked, loadingLists, onCreateList })` where `clicked(listId, listData)` fires on row click — this is the new, simplified prop contract; no other component consumes `ListOfLists` outside `ListEditorPage`.

- [ ] **Step 1: Add the new translation keys**

In `src/locales/en.json`, add next to `"list.duplicateName"`:

```json
"list.slugDuplicate": "A list with a similar name already exists, please choose a different name",
```

In `src/locales/sk.json`, add next to `"list.duplicateName"`:

```json
"list.slugDuplicate": "Zoznam s podobným názvom už existuje, zvoľte prosím iný názov",
```

- [ ] **Step 2: Write the failing tests for `ListOfLists`**

Replace `src/components/lists/ListOfLists.test.jsx` with:

```jsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import theme from "../../theme";
import "../../i18n";
import ListOfLists from "./ListOfLists";

const CURRENT_USER = { uid: "current-user-uid" };

vi.mock("../../contexts/AuthContext", () => ({
  useAuth: () => ({ user: CURRENT_USER }),
}));

function renderLists(lists, clicked = () => {}) {
  return render(
    <ThemeProvider theme={theme}>
      <ListOfLists
        lists={lists}
        clicked={clicked}
        loadingLists={false}
        onCreateList={() => {}}
      />
    </ThemeProvider>,
  );
}

describe("ListOfLists navigation", () => {
  it("calls clicked with the list id and data when a row is clicked", async () => {
    const clicked = vi.fn();
    const listData = {
      listName: "Zoznam",
      ownerId: CURRENT_USER.uid,
      listSlug: "zoznam",
    };
    renderLists({ list1: listData }, clicked);

    await userEvent.click(screen.getByText("Zoznam"));

    expect(clicked).toHaveBeenCalledWith("list1", listData);
  });

  it("shows the owner's email tag for a list you don't own", () => {
    renderLists({
      list1: {
        listName: "Zdieľaný",
        ownerId: "someone-else-uid",
        ownerEmail: "bob@example.com",
        listSlug: "zdielany",
      },
    });

    expect(screen.getByText("(bob)")).toBeInTheDocument();
  });

  it("does not show an owner tag for a list you own", () => {
    renderLists({
      list1: { listName: "Zoznam", ownerId: CURRENT_USER.uid, listSlug: "zoznam" },
    });

    expect(screen.queryByText(/^\(/)).not.toBeInTheDocument();
  });
});

describe("ListOfLists ordering", () => {
  it("sorts lists alphanumerically, case-insensitively, respecting Slovak accents", () => {
    const lists = {
      list1: { listName: "Nákup 10", ownerId: CURRENT_USER.uid, listSlug: "nakup-10" },
      list2: { listName: "nákup 2", ownerId: CURRENT_USER.uid, listSlug: "nakup-2" },
      list3: { listName: "Ulica", ownerId: CURRENT_USER.uid, listSlug: "ulica" },
      list4: { listName: "Auto", ownerId: CURRENT_USER.uid, listSlug: "auto" },
      list5: { listName: "banán", ownerId: CURRENT_USER.uid, listSlug: "banan" },
    };

    const { container } = renderLists(lists);

    const expectedOrder = ["Auto", "banán", "nákup 2", "Nákup 10", "Ulica"];
    const positions = expectedOrder.map((name) =>
      container.textContent.indexOf(name),
    );

    positions.forEach((pos, i) => {
      expect(pos).toBeGreaterThanOrEqual(0);
      if (i > 0) expect(pos).toBeGreaterThan(positions[i - 1]);
    });
  });
});

describe("ListOfLists translated labels", () => {
  it("shows the translated heading and create-list button", () => {
    renderLists({
      list1: { listName: "Zoznam", ownerId: CURRENT_USER.uid, listSlug: "zoznam" },
    });

    expect(screen.getByText("Moje zoznamy")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Vytvoriť nový zoznam" }),
    ).toBeInTheDocument();
  });

  it("shows the translated empty-state message when there are no lists", () => {
    renderLists({});

    expect(screen.getByText("Nemáte žiadne zoznamy")).toBeInTheDocument();
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npx vitest run src/components/lists/ListOfLists.test.jsx`
Expected: FAIL — old component still expects `currentListName`/`onDelete`/etc., `clicked` is called with the old 3-arg signature

- [ ] **Step 4: Rewrite `ListOfLists.jsx`**

```jsx
import React from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import { useAuth } from "../../contexts/AuthContext";
import Spinner from "../ui/Spinner";
import Button from "../ui/Button";
import IconButton from "../ui/IconButton";
import { AddIcon, ChevronIcon } from "../ui/icons";

const SectionLabel = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 18px 12px 8px;
  font-size: 0.88rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: ${(props) => props.theme.colors.textMuted};
`;

const ListRowStyled = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 11px 12px;
  cursor: pointer;
  border-bottom: 1px solid ${(props) => props.theme.colors.border};

  &:hover {
    background: ${(props) => props.theme.colors.surfaceSunken};
  }
`;

const ListName = styled.span`
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.92rem;
  font-weight: 500;
  color: ${(props) => props.theme.colors.text};
`;

const OwnerTag = styled.span`
  font-size: 0.78rem;
  font-weight: 400;
  color: ${(props) => props.theme.colors.textMuted};
  margin-left: 4px;
`;

const Chevron = styled(ChevronIcon)`
  flex-shrink: 0;
  width: 16px;
  height: 16px;
  color: ${(props) => props.theme.colors.textMuted};
`;

const EmptyState = styled.div`
  padding: 24px 12px;
  text-align: center;
  color: ${(props) => props.theme.colors.textMuted};
  font-size: 0.9rem;
`;

function ListOfLists({ lists, clicked, loadingLists, onCreateList }) {
  const { user } = useAuth();
  const { t } = useTranslation();

  if (loadingLists) return <Spinner />;

  if (lists && Object.keys(lists).length !== 0) {
    const sortedEntries = Object.entries(lists).sort(([, a], [, b]) =>
      a.listName.localeCompare(b.listName, "sk", {
        numeric: true,
        sensitivity: "accent",
      }),
    );

    return (
      <>
        <SectionLabel>
          {t("list.myLists")}
          <IconButton
            clicked={onCreateList}
            icon={AddIcon}
            altName={t("list.createNew")}
          />
        </SectionLabel>
        {sortedEntries.map(([listId, listData]) => {
          const isOwner = listData.ownerId === user?.uid;
          return (
            <ListRowStyled key={listId} onClick={() => clicked(listId, listData)}>
              <ListName>
                {listData.listName}
                {!isOwner && listData.ownerEmail && (
                  <OwnerTag>({listData.ownerEmail.split("@")[0]})</OwnerTag>
                )}
              </ListName>
              <Chevron />
            </ListRowStyled>
          );
        })}
      </>
    );
  }

  if (loadingLists) return null;

  return (
    <EmptyState>
      {t("list.noLists")}
      <div>
        <Button visible clicked={onCreateList}>
          {t("list.createNew")}
        </Button>
      </div>
    </EmptyState>
  );
}

export default ListOfLists;
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run src/components/lists/ListOfLists.test.jsx`
Expected: PASS

- [ ] **Step 6: Write the failing tests for `ListEditorPage`**

Replace `src/pages/ListEditorPage.test.jsx` with:

```jsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useNavigate } from "react-router-dom";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../i18n";
import { useAuth } from "../contexts/AuthContext";
import { useLists } from "../contexts/ListsContext";
import theme from "../theme";
import ListEditorPage from "./ListEditorPage";

vi.mock("../contexts/AuthContext", () => ({ useAuth: vi.fn() }));
vi.mock("../contexts/ListsContext", () => ({ useLists: vi.fn() }));
vi.mock("react-router-dom", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, useNavigate: vi.fn() };
});

const baseLists = {
  lists: {},
  loadingLists: false,
  createList: vi.fn(),
  listsError: null,
  clearListsError: vi.fn(),
};

function renderPage() {
  return render(
    <MemoryRouter>
      <ThemeProvider theme={theme}>
        <ListEditorPage />
      </ThemeProvider>
    </MemoryRouter>,
  );
}

describe("ListEditorPage logged-out view", () => {
  it("shows the translated login prompt and link", () => {
    useAuth.mockReturnValue({ user: null });
    useLists.mockReturnValue(baseLists);
    useNavigate.mockReturnValue(vi.fn());

    renderPage();

    expect(screen.getByText("Pre prístup k zoznamom")).toBeInTheDocument();
    expect(screen.getByText(/Prihlásenie/)).toBeInTheDocument();
  });
});

describe("ListEditorPage logged-in empty state", () => {
  it("shows the translated 'no lists' message", () => {
    useAuth.mockReturnValue({ user: { uid: "user-1", email: "alice@example.com" } });
    useLists.mockReturnValue({ ...baseLists, lists: {} });
    useNavigate.mockReturnValue(vi.fn());

    renderPage();

    expect(screen.getByText("Nemáte žiadne zoznamy")).toBeInTheDocument();
  });
});

describe("ListEditorPage list navigation", () => {
  it("navigates to the detail route for the clicked list", async () => {
    const navigate = vi.fn();
    useAuth.mockReturnValue({ user: { uid: "user-1", email: "alice@example.com" } });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: { listName: "Nákup", ownerId: "user-1", listSlug: "nakup" } },
    });
    useNavigate.mockReturnValue(navigate);

    renderPage();
    await userEvent.click(screen.getByText("Nákup"));

    expect(navigate).toHaveBeenCalledWith("/list-editor/user-1/nakup");
  });
});

describe("ListEditorPage list creation", () => {
  function setup(overrides = {}) {
    const navigate = vi.fn();
    useAuth.mockReturnValue({ user: { uid: "user-1", email: "alice@example.com" } });
    useLists.mockReturnValue({ ...baseLists, ...overrides });
    useNavigate.mockReturnValue(navigate);
    return { navigate };
  }

  it("shows an error when submitting an empty name", async () => {
    setup();
    renderPage();

    await userEvent.click(screen.getByRole("button", { name: "Vytvoriť nový zoznam" }));
    await userEvent.click(screen.getByRole("button", { name: "Pridať zoznam" }));

    expect(screen.getByText("Chyba: Zoznam musí mať názov")).toBeInTheDocument();
  });

  it("shows an error for a name shorter than 3 characters", async () => {
    setup();
    renderPage();

    await userEvent.click(screen.getByRole("button", { name: "Vytvoriť nový zoznam" }));
    await userEvent.type(screen.getByRole("textbox"), "ab");
    await userEvent.click(screen.getByRole("button", { name: "Pridať zoznam" }));

    expect(
      screen.getByText("Chyba: Názov zoznamu musí mať aspoň 3 znaky"),
    ).toBeInTheDocument();
  });

  it("shows an error when the exact name is already taken", async () => {
    setup({ lists: { list1: { listName: "Nákup", ownerId: "user-1", listSlug: "nakup" } } });
    renderPage();

    await userEvent.click(screen.getByRole("button", { name: "Vytvoriť nový zoznam" }));
    await userEvent.type(screen.getByRole("textbox"), "Nákup");
    await userEvent.click(screen.getByRole("button", { name: "Pridať zoznam" }));

    expect(
      screen.getByText("Chyba: Zoznam s názvom Nákup už existuje"),
    ).toBeInTheDocument();
  });

  it("shows an error when a different name would collide on slug", async () => {
    setup({ lists: { list1: { listName: "Nákup!", ownerId: "user-1", listSlug: "nakup" } } });
    renderPage();

    await userEvent.click(screen.getByRole("button", { name: "Vytvoriť nový zoznam" }));
    await userEvent.type(screen.getByRole("textbox"), "Nákup?");
    await userEvent.click(screen.getByRole("button", { name: "Pridať zoznam" }));

    expect(
      screen.getByText(
        "Chyba: Zoznam s podobným názvom už existuje, zvoľte prosím iný názov",
      ),
    ).toBeInTheDocument();
  });

  it("creates the list with a generated slug on valid input", async () => {
    const createList = vi.fn();
    setup({ createList });
    renderPage();

    await userEvent.click(screen.getByRole("button", { name: "Vytvoriť nový zoznam" }));
    await userEvent.type(screen.getByRole("textbox"), "Chalupa");
    await userEvent.click(screen.getByRole("button", { name: "Pridať zoznam" }));

    expect(createList).toHaveBeenCalledWith("Chalupa", "chalupa");
  });
});
```

- [ ] **Step 7: Run test to verify it fails**

Run: `npx vitest run src/pages/ListEditorPage.test.jsx`
Expected: FAIL — old component still renders items/catalog UI and uses `selectList`

- [ ] **Step 8: Rewrite `ListEditorPage.jsx`**

```jsx
import React, { useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import { useLists } from "../contexts/ListsContext";
import { useAuth } from "../contexts/AuthContext";
import ListOfLists from "../components/lists/ListOfLists";
import ListModal from "../components/modals/ListModal";
import { isNameTooShort } from "../utils/listValidation";
import { hasSlugCollision, slugify } from "../utils/slug";

const ErrorText = styled.p`
  font-size: 0.85rem;
  font-weight: 600;
  color: ${(props) => props.theme.colors.danger};
  padding: 8px 12px 0;
  margin: 0;
`;

const LoginMessage = styled.div`
  padding: 40px 20px;
  text-align: center;
  color: ${(props) => props.theme.colors.textMuted};

  a {
    text-decoration: none;
    font-weight: 600;
    color: ${(props) => props.theme.colors.ink};
  }
  a:hover {
    color: ${(props) => props.theme.colors.inkHover};
  }
`;

function ListEditorPage() {
  const { user } = useAuth();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { lists, loadingLists, createList, listsError, clearListsError } =
    useLists();

  const [newListName, setNewListName] = useState("");
  const [isListModalVisible, setIsListModalVisible] = useState(false);
  const [localError, setLocalError] = useState(null);

  if (!user) {
    return (
      <LoginMessage>
        <br />
        {t("auth.accessPrompt")}
        <br />
        <br />
        <NavLink to="/login">{`>> ${t("auth.login")} << `}</NavLink>
      </LoginMessage>
    );
  }

  const listClickHandler = (listId, listData) => {
    navigate(`/list-editor/${listData.ownerId}/${listData.listSlug}`);
  };

  const listCreateClickHandler = () => {
    setNewListName("");
    setLocalError(null);
    clearListsError();
    setIsListModalVisible(true);
  };

  const listCreateSubmitHandler = async () => {
    if (!newListName.trim()) {
      setLocalError(t("list.nameRequired"));
      return;
    }
    if (isNameTooShort(newListName)) {
      setLocalError(t("list.nameTooShort"));
      return;
    }
    if (lists && Object.values(lists).some((l) => l.listName === newListName)) {
      setLocalError(t("list.duplicateName", { name: newListName }));
      return;
    }
    const slug = slugify(newListName);
    if (hasSlugCollision(lists, user.uid, slug)) {
      setLocalError(t("list.slugDuplicate"));
      return;
    }
    await createList(newListName, slug);
    setNewListName("");
    setIsListModalVisible(false);
    setLocalError(null);
  };

  const listModalCancelHandler = () => {
    setNewListName("");
    setIsListModalVisible(false);
    setLocalError(null);
    clearListsError();
  };

  const error = listsError || localError;

  return (
    <div>
      {error && <ErrorText>{t("common.errorPrefix", { message: error })}</ErrorText>}

      <ListModal
        isListModalVisible={isListModalVisible}
        listModalAction="createList"
        onListModalCancel={listModalCancelHandler}
        listModalInputChangeHandler={(e) => setNewListName(e.target.value)}
        listNameModalInputValue={newListName}
        onListSubmit={listCreateSubmitHandler}
      />

      <ListOfLists
        lists={lists}
        clicked={listClickHandler}
        loadingLists={loadingLists}
        onCreateList={listCreateClickHandler}
      />
    </div>
  );
}

export default ListEditorPage;
```

- [ ] **Step 9: Run test to verify it passes**

Run: `npx vitest run src/pages/ListEditorPage.test.jsx`
Expected: PASS

- [ ] **Step 10: Commit**

```bash
git add src/components/lists/ListOfLists.jsx src/components/lists/ListOfLists.test.jsx src/pages/ListEditorPage.jsx src/pages/ListEditorPage.test.jsx src/locales/en.json src/locales/sk.json
git commit -m "refactor: ListEditorPage overview navigates to detail view instead of expanding inline"
```

---

### Task 6: `ListDetailsPage` — items, catalog modals, and list actions for a single list

**Files:**
- Modify: `src/components/ui/icons.jsx` (add `BackIcon`)
- Create: `src/pages/ListDetailsPage.jsx`
- Create: `src/pages/ListDetailsPage.test.jsx`
- Modify: `src/locales/en.json`, `src/locales/sk.json` (add `list.notFound`, `list.backToAll`)

**Interfaces:**
- Consumes: `findListBySlug(userId, listSlug)` (Task 4) to resolve the route params against `lists`; `selectList(listId, listName)`, `updateList(listId, name, listSlug)`, `deleteList(listId)`, `canDeleteList(listId)` (Task 3/4); `slugify`, `hasSlugCollision` (Task 1); `isNameTooShort`, `isDuplicateListItem` (Task 2).
- Produces: default export `ListDetailsPage` (no props — reads `useParams()`), consumed by Task 7's route.

- [ ] **Step 1: Add the new translation keys**

In `src/locales/en.json`, add next to `"list.notEmpty"`:

```json
"list.notFound": "List not found",
"list.backToAll": "Back to all lists",
```

In `src/locales/sk.json`, add next to `"list.notEmpty"`:

```json
"list.notFound": "Zoznam nebol nájdený",
"list.backToAll": "Späť na všetky zoznamy",
```

- [ ] **Step 2: Add `BackIcon`**

In `src/components/ui/icons.jsx`, add:

```jsx
export function BackIcon(props) {
  return (
    <svg {...base} {...props}>
      <path
        d="M12 4l-6 6 6 6M6 10h10"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
```

- [ ] **Step 3: Write the failing tests**

Create `src/pages/ListDetailsPage.test.jsx`:

```jsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router-dom";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../i18n";
import { useAuth } from "../contexts/AuthContext";
import { useLists } from "../contexts/ListsContext";
import { useCatalog } from "../contexts/CatalogContext";
import theme from "../theme";
import ListDetailsPage from "./ListDetailsPage";

vi.mock("../contexts/AuthContext", () => ({ useAuth: vi.fn() }));
vi.mock("../contexts/ListsContext", () => ({ useLists: vi.fn() }));
vi.mock("../contexts/CatalogContext", () => ({ useCatalog: vi.fn() }));
vi.mock("react-router-dom", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, useNavigate: vi.fn() };
});

// Mirrors the real ListsContext.findListBySlug (Task 4) against whichever
// `lists` object a given test passes in, so the component's own lookup
// resolves the same way it would against the real context.
function findListBySlugFor(lists) {
  return (userId, listSlug) => {
    const entry = Object.entries(lists || {}).find(
      ([, l]) => l.ownerId === userId && l.listSlug === listSlug,
    );
    return entry ? { id: entry[0], ...entry[1] } : null;
  };
}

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
  shareList: vi.fn(),
  removeShare: vi.fn(),
  clearListsError: vi.fn(),
};

const baseCatalog = {
  catalogItems: [],
  categories: [],
  isInCatalog: () => false,
  saveToCatalog: vi.fn(),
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

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ThemeProvider theme={theme}>
        <Routes>
          <Route
            path="/list-editor/:userId/:listSlug"
            element={<ListDetailsPage />}
          />
        </Routes>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

describe("ListDetailsPage not-found handling", () => {
  it("shows the not-found message and redirects to /list-editor after a delay", () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const navigate = vi.fn();
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
      canEditCatalog: true,
    });
    useLists.mockReturnValue(baseLists);
    useCatalog.mockReturnValue(baseCatalog);
    useNavigate.mockReturnValue(navigate);

    renderAt("/list-editor/user-1/nonexistent");

    expect(screen.getByText("Zoznam nebol nájdený")).toBeInTheDocument();

    vi.advanceTimersByTime(3000);
    expect(navigate).toHaveBeenCalledWith("/list-editor", { replace: true });

    vi.useRealTimers();
  });
});

describe("ListDetailsPage valid list", () => {
  const LIST = {
    listName: "Nákup",
    ownerId: "user-1",
    listSlug: "nakup",
    members: ["user-1"],
  };

  it("renders the list name, items, and selects the list on mount", () => {
    const selectList = vi.fn();
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
      canEditCatalog: true,
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: LIST },
      items: { item1: { listItemText: "Mlieko", listItemDone: false } },
      selectList,
      findListBySlug: findListBySlugFor({ list1: LIST }),
    });
    useCatalog.mockReturnValue(baseCatalog);
    useNavigate.mockReturnValue(vi.fn());

    renderAt("/list-editor/user-1/nakup");

    expect(screen.getByText("Nákup", { selector: "h1" })).toBeInTheDocument();
    expect(screen.getByText("Mlieko")).toBeInTheDocument();
    expect(selectList).toHaveBeenCalledWith("list1", "Nákup");
  });

  it("clears the current list and navigates back when the back button is clicked", async () => {
    const navigate = vi.fn();
    const selectList = vi.fn();
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
      canEditCatalog: true,
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: LIST },
      items: {},
      selectList,
      findListBySlug: findListBySlugFor({ list1: LIST }),
    });
    useCatalog.mockReturnValue(baseCatalog);
    useNavigate.mockReturnValue(navigate);

    const { unmount } = renderAt("/list-editor/user-1/nakup");
    await userEvent.click(screen.getByLabelText("Späť na všetky zoznamy"));

    expect(navigate).toHaveBeenCalledWith("/list-editor");

    unmount();
    expect(selectList).toHaveBeenLastCalledWith(null, null);
  });

  it("shows share and delete icons for the owner, hides them for a non-owner member", () => {
    useAuth.mockReturnValue({
      user: { uid: "user-2", email: "bob@example.com" },
      canEditCatalog: true,
    });
    const lists = { list1: { ...LIST, members: ["user-1", "user-2"] } };
    useLists.mockReturnValue({
      ...baseLists,
      lists,
      items: {},
      findListBySlug: findListBySlugFor(lists),
    });
    useCatalog.mockReturnValue(baseCatalog);
    useNavigate.mockReturnValue(vi.fn());

    renderAt("/list-editor/user-1/nakup");

    expect(screen.queryByLabelText("Zdieľať zoznam")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Zmazať zoznam")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Upraviť názov zoznamu")).toBeInTheDocument();
  });

  it("creates a new item through the add-item form", async () => {
    const createItem = vi.fn();
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
      canEditCatalog: true,
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: LIST },
      items: {},
      createItem,
      findListBySlug: findListBySlugFor({ list1: LIST }),
    });
    useCatalog.mockReturnValue(baseCatalog);
    useNavigate.mockReturnValue(vi.fn());

    renderAt("/list-editor/user-1/nakup");

    await userEvent.click(screen.getByText("Pridať novú položku do zoznamu"));
    await userEvent.type(screen.getByRole("textbox"), "Maslo");
    await userEvent.click(screen.getByText("Pridať"));

    expect(createItem).toHaveBeenCalledWith("Maslo");
  });
});
```

- [ ] **Step 4: Run test to verify it fails**

Run: `npx vitest run src/pages/ListDetailsPage.test.jsx`
Expected: FAIL — `Cannot find module './ListDetailsPage'`

- [ ] **Step 5: Implement `ListDetailsPage.jsx`**

```jsx
import React, { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import { useLists } from "../contexts/ListsContext";
import { useAuth } from "../contexts/AuthContext";
import { useCatalog } from "../contexts/CatalogContext";
import ListOfItems from "../components/lists/ListOfItems";
import ListEditorForm from "../components/ListEditorForm/ListEditorForm";
import ListModal from "../components/modals/ListModal";
import ShareListModal from "../components/modals/ShareListModal";
import SaveToCatalogModal from "../components/modals/SaveToCatalogModal";
import CatalogPickerModal from "../components/modals/CatalogPickerModal";
import CatalogManageModal from "../components/modals/CatalogManageModal";
import DeleteModal from "../components/modals/DeleteModal";
import IconButton from "../components/ui/IconButton";
import Spinner from "../components/ui/Spinner";
import { BackIcon, DeleteIcon, EditIcon, ShareIcon } from "../components/ui/icons";
import { isDuplicateListItem, isNameTooShort } from "../utils/listValidation";
import { hasSlugCollision, slugify } from "../utils/slug";

const ErrorText = styled.p`
  font-size: 0.85rem;
  font-weight: 600;
  color: ${(props) => props.theme.colors.danger};
  padding: 8px 12px 0;
  margin: 0;
`;

const HeaderRow = styled.div`
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 6px 6px 6px 12px;
  border-bottom: 1px solid ${(props) => props.theme.colors.border};
`;

const ListNameHeading = styled.h1`
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: ${(props) => props.theme.font.display};
  font-size: 1.05rem;
  font-weight: 700;
  color: ${(props) => props.theme.colors.text};
  margin: 0;
`;

const NotFoundMessage = styled.div`
  padding: 40px 20px;
  text-align: center;
  color: ${(props) => props.theme.colors.textMuted};
`;

function ListDetailsPage() {
  const { userId, listSlug } = useParams();
  const navigate = useNavigate();
  const { user, canEditCatalog, isAdmin } = useAuth();
  const { t } = useTranslation();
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
    shareList,
    removeShare,
    clearListsError,
  } = useLists();
  const {
    catalogItems,
    categories,
    isInCatalog,
    saveToCatalog,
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

  const list = useMemo(
    () => findListBySlug(userId, listSlug),
    [findListBySlug, userId, listSlug],
  );

  useEffect(() => {
    if (!list) return undefined;
    selectList(list.id, list.listName);
    return () => selectList(null, null);
    // list.id/list.listName fully capture what this effect reacts to;
    // selectList is stable (useCallback in ListsContext).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list?.id, list?.listName]);

  useEffect(() => {
    if (loadingLists || list) return undefined;
    const timer = setTimeout(
      () => navigate("/list-editor", { replace: true }),
      3000,
    );
    return () => clearTimeout(timer);
  }, [loadingLists, list, navigate]);

  const [listItemText, setListItemText] = useState("");
  const [isCreatingListItem, setIsCreatingListItem] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [deletingItemId, setDeletingItemId] = useState(null);
  const [newListName, setNewListName] = useState("");
  const [isListModalVisible, setIsListModalVisible] = useState(false);
  const [isDeletingList, setIsDeletingList] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [localError, setLocalError] = useState(null);
  const [savingCatalogItemText, setSavingCatalogItemText] = useState(null);
  const [isCatalogPickerVisible, setIsCatalogPickerVisible] = useState(false);
  const [isCatalogManageVisible, setIsCatalogManageVisible] = useState(false);

  if (loadingLists) return <Spinner />;

  if (!list) {
    return <NotFoundMessage>{t("list.notFound")}</NotFoundMessage>;
  }

  const isCurrentListOwner = list.ownerId === user.uid;

  // ---- Item handlers ----

  const listItemFormSubmitHandler = async (event) => {
    event.preventDefault();
    setLocalError(null);

    if (editingItem) {
      if (!editingItem.listItemText.trim()) {
        setLocalError(t("item.textRequired"));
        return;
      }
      if (isNameTooShort(editingItem.listItemText)) {
        setLocalError(t("item.textTooShort"));
        return;
      }
      await updateItem(editingItem.id, {
        listItemText: editingItem.listItemText,
      });
      setEditingItem(null);
      setIsCreatingListItem(false);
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
  };

  const cancelListItemEditingHandler = (event) => {
    event.preventDefault();
    setIsCreatingListItem(false);
    setListItemText("");
    setEditingItem(null);
    setLocalError(null);
  };

  const listItemClickHandler = (id) => {
    setEditingItem({ ...items[id], id });
    setIsCreatingListItem(true);
    setDeletingItemId(null);
    setLocalError(null);
  };

  const listItemMarkDoneClickHandler = async (id) => {
    const item = items[id];
    const markingDone = !item.listItemDone;
    await updateItem(id, { listItemDone: markingDone });
    setDeletingItemId(null);
    setIsCreatingListItem(false);
    setLocalError(null);
  };

  const listItemDeleteClickHandler = (id) => {
    setDeletingItemId(id);
    setIsCreatingListItem(false);
    clearListsError();
  };

  const listItemDeleteConfirmedHandler = async () => {
    await deleteItem(deletingItemId);
    setDeletingItemId(null);
  };

  const listItemDeleteCanceledHandler = () => setDeletingItemId(null);

  const handleSaveToCatalog = async (text, category) => {
    const success = await saveToCatalog(text, category);
    if (success) {
      setSavingCatalogItemText(null);
    }
    return success;
  };

  const handleSkipCatalogSave = async () => {
    await saveToCatalog(savingCatalogItemText, t("catalog.uncategorized"));
    setSavingCatalogItemText(null);
    clearCatalogError();
  };

  const handleOpenCatalogPicker = () => {
    setLocalError(null);
    setIsCatalogPickerVisible(true);
  };

  const handleCloseCatalogPicker = () => {
    setIsCatalogPickerVisible(false);
    setLocalError(null);
  };

  const handleOpenCatalogManage = () => {
    setIsCatalogPickerVisible(false);
    setIsCatalogManageVisible(true);
    clearCatalogError();
  };

  const handleCloseCatalogManage = () => {
    setIsCatalogManageVisible(false);
    clearCatalogError();
  };

  const handlePickCatalogItemFromPicker = async (text) => {
    if (isDuplicateListItem(items, text)) {
      setLocalError(t("item.duplicate"));
      return;
    }
    await createItem(text);
    setIsCatalogPickerVisible(false);
  };

  const handlePickCatalogItemFromAutocomplete = async (text) => {
    if (isDuplicateListItem(items, text)) {
      setLocalError(t("item.duplicate"));
      return;
    }
    await createItem(text);
    setListItemText("");
  };

  // ---- List-level handlers (rename / share / delete) ----

  const listUpdateClickHandler = () => {
    setNewListName(list.listName);
    setIsListModalVisible(true);
    setLocalError(null);
  };

  const listUpdateSubmitHandler = async () => {
    if (!newListName.trim()) {
      setLocalError(t("list.nameRequired"));
      return;
    }
    if (isNameTooShort(newListName)) {
      setLocalError(t("list.nameTooShort"));
      return;
    }
    if (
      Object.entries(lists).some(
        ([id, l]) => id !== list.id && l.listName === newListName,
      )
    ) {
      setLocalError(t("list.duplicateName", { name: newListName }));
      return;
    }
    const slug = slugify(newListName);
    if (hasSlugCollision(lists, list.ownerId, slug, list.id)) {
      setLocalError(t("list.slugDuplicate"));
      return;
    }
    await updateList(list.id, newListName, slug);
    setIsListModalVisible(false);
    setLocalError(null);
    // the URL's slug segment is now stale; move to the new one so the page
    // doesn't 404 against its own rename.
    navigate(`/list-editor/${list.ownerId}/${slug}`, { replace: true });
  };

  const listModalCancelHandler = () => {
    setNewListName("");
    setIsListModalVisible(false);
    setLocalError(null);
    clearListsError();
  };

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

  const handleShare = async (listId, email) => {
    try {
      await shareList(listId, email);
    } catch (err) {
      setLocalError(err.message);
    }
  };

  const handleRemoveShare = async (listId, uid) => {
    try {
      await removeShare(listId, uid);
    } catch (err) {
      setLocalError(err.message);
    }
  };

  // ---- Render ----

  const error = listsError || localError;
  const isUpdating = !!editingItem;
  const isItemFormVisible = isCreatingListItem || isUpdating;
  const submitButtonCaption = isUpdating
    ? t("item.editSubmit")
    : t("item.addSubmit");
  const manageableCategoryNames = categories
    .filter((category) => canManageCategory(category))
    .map((category) => category.name);

  return (
    <div>
      <HeaderRow>
        <IconButton
          icon={BackIcon}
          altName={t("list.backToAll")}
          clicked={() => navigate("/list-editor")}
        />
        <ListNameHeading>{list.listName}</ListNameHeading>
        <IconButton
          icon={EditIcon}
          altName={t("list.renameTitle")}
          clicked={listUpdateClickHandler}
        />
        {isCurrentListOwner && (
          <IconButton
            icon={ShareIcon}
            altName={t("list.share")}
            clicked={() => setIsSharing(true)}
          />
        )}
        {isCurrentListOwner && (
          <IconButton
            icon={DeleteIcon}
            altName={t("list.delete")}
            clicked={listDeleteClickHandler}
          />
        )}
      </HeaderRow>

      {error && !isCatalogPickerVisible && !isItemFormVisible && (
        <ErrorText>{t("common.errorPrefix", { message: error })}</ErrorText>
      )}

      <DeleteModal
        visible={isDeletingList}
        confirm={listDeleteConfirmedHandler}
        cancel={listDeleteCanceledHandler}
        listDeleting={list.listName}
      />

      <ListModal
        isListModalVisible={isListModalVisible}
        listModalAction="updateList"
        onListModalCancel={listModalCancelHandler}
        listModalInputChangeHandler={(e) => setNewListName(e.target.value)}
        listNameModalInputValue={newListName}
        onListSubmit={listUpdateSubmitHandler}
      />

      <SaveToCatalogModal
        visible={!!savingCatalogItemText}
        itemText={savingCatalogItemText}
        categories={manageableCategoryNames}
        catalogError={catalogError}
        onSave={handleSaveToCatalog}
        onSkip={handleSkipCatalogSave}
      />

      {(isCreatingListItem || isUpdating) && (
        <ListEditorForm
          onSubmit={listItemFormSubmitHandler}
          updating={isUpdating}
          listItemUpdating={editingItem}
          listItemText={listItemText}
          onChange={(e) => {
            if (isUpdating) {
              setEditingItem((prev) => ({
                ...prev,
                listItemText: e.target.value,
              }));
            } else {
              setListItemText(e.target.value);
            }
          }}
          submitButtonCaption={submitButtonCaption}
          onCancel={cancelListItemEditingHandler}
          catalogItems={catalogItems}
          onPickCatalogItem={handlePickCatalogItemFromAutocomplete}
          onOpenCatalogPicker={isUpdating ? undefined : handleOpenCatalogPicker}
          errorMessage={isCatalogPickerVisible ? null : error}
        />
      )}

      <ListOfItems
        currentListName={list.listName}
        listItems={items}
        catalogItems={catalogItems}
        categories={categories}
        currentUserId={user.uid}
        canManageCatalogItem={canManageCatalogItem}
        isListOwner={isCurrentListOwner}
        manageableCategoryNames={manageableCategoryNames}
        onReassignCategory={moveCatalogItemToCategory}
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

      {isSharing && (
        <ShareListModal
          listId={list.id}
          listData={list}
          ownerId={list.ownerId}
          onShare={handleShare}
          onRemoveShare={handleRemoveShare}
          onClose={() => setIsSharing(false)}
        />
      )}

      {isCatalogPickerVisible && (
        <CatalogPickerModal
          visible
          catalogItems={catalogItems}
          categories={categories}
          currentUserId={user.uid}
          onPick={handlePickCatalogItemFromPicker}
          onClose={handleCloseCatalogPicker}
          onManage={handleOpenCatalogManage}
          errorMessage={error}
        />
      )}

      {isCatalogManageVisible && (
        <CatalogManageModal
          visible
          catalogItems={catalogItems}
          categories={categories}
          currentUserId={user.uid}
          canManageCatalogItem={canManageCatalogItem}
          canManageCategory={canManageCategory}
          canDeleteCategory={canDeleteCategory}
          canEditCatalog={canEditCatalog}
          isAdmin={isAdmin}
          catalogError={catalogError}
          onUpdate={updateCatalogItemInContext}
          onDelete={deleteCatalogItemInContext}
          onCreateCategory={createCategory}
          onRenameCategory={renameCategory}
          onDeleteCategory={deleteCategory}
          onAddItemToCategory={addItemToCategory}
          onMoveItemToCategory={moveCatalogItemToCategory}
          onClose={handleCloseCatalogManage}
        />
      )}
    </div>
  );
}

export default ListDetailsPage;
```

- [ ] **Step 6: Run test to verify it passes**

Run: `npx vitest run src/pages/ListDetailsPage.test.jsx`
Expected: PASS

- [ ] **Step 7: Commit**

```bash
git add src/components/ui/icons.jsx src/pages/ListDetailsPage.jsx src/pages/ListDetailsPage.test.jsx src/locales/en.json src/locales/sk.json
git commit -m "feat: add ListDetailsPage with item CRUD and list-level actions"
```

---

### Task 7: Wire up the `/list-editor/:userId/:listSlug` route

**Files:**
- Modify: `src/App.jsx`
- Create: `src/App.test.jsx`

**Interfaces:**
- Consumes: `ListDetailsPage` (Task 6).

- [ ] **Step 1: Write the failing test**

Create `src/App.test.jsx`:

```jsx
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "./i18n";
import { useAuth } from "./contexts/AuthContext";
import theme from "./theme";
import App from "./App";

vi.mock("./contexts/AuthContext", () => ({ useAuth: vi.fn() }));
vi.mock("./contexts/ListsContext", () => ({
  useLists: () => ({
    lists: {},
    loadingLists: false,
    items: null,
    loadingItems: false,
    listsError: null,
    selectList: vi.fn(),
    findListBySlug: () => null,
    createList: vi.fn(),
    updateList: vi.fn(),
    deleteList: vi.fn(),
    canDeleteList: vi.fn(),
    createItem: vi.fn(),
    updateItem: vi.fn(),
    deleteItem: vi.fn(),
    shareList: vi.fn(),
    removeShare: vi.fn(),
    clearListsError: vi.fn(),
  }),
}));
vi.mock("./contexts/CatalogContext", () => ({
  useCatalog: () => ({
    catalogItems: [],
    categories: [],
    isInCatalog: () => false,
    saveToCatalog: vi.fn(),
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
  }),
}));

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ThemeProvider theme={theme}>
        <App />
      </ThemeProvider>
    </MemoryRouter>,
  );
}

describe("App routing for the list details route", () => {
  it("renders ListDetailsPage's not-found state for an unmatched slug", () => {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });

    renderAt("/list-editor/user-1/nonexistent");

    expect(screen.getByText("Zoznam nebol nájdený")).toBeInTheDocument();
  });

  it("does not render the details page under the plain /list-editor route", () => {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });

    renderAt("/list-editor");

    expect(screen.queryByText("Zoznam nebol nájdený")).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/App.test.jsx`
Expected: FAIL — no route matches `/list-editor/:userId/:listSlug`, so nothing renders "Zoznam nebol nájdený" (falls through to the catch-all `Navigate to="/"`)

- [ ] **Step 3: Implement**

In `src/App.jsx`:

```jsx
import React from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import Layout from "./components/layout/Layout";
import HomePage from "./pages/HomePage";
import LoginPage from "./pages/LoginPage";
import ListEditorPage from "./pages/ListEditorPage";
import ListDetailsPage from "./pages/ListDetailsPage";
import { useAuth } from "./contexts/AuthContext";

function LogoutRoute() {
  const { logout } = useAuth();
  React.useEffect(() => {
    logout();
  }, [logout]);
  return <Navigate to="/" replace />;
}

function App() {
  const { user } = useAuth();

  return (
    <Layout>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/logout" element={<LogoutRoute />} />
        {user && (
          <>
            <Route path="/list-editor" element={<ListEditorPage />} />
            <Route
              path="/list-editor/:userId/:listSlug"
              element={<ListDetailsPage />}
            />
          </>
        )}
        <Route path="/" element={<HomePage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  );
}

export default App;
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/App.test.jsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/App.jsx src/App.test.jsx
git commit -m "feat: route /list-editor/:userId/:listSlug to ListDetailsPage"
```

---

### Task 8: One-time Firestore migration script for existing lists

**Why:** Lists created before this feature ships have no `listSlug` field. `ListDetailsPage` treats a missing/unmatched slug as 404 (Task 6) — no client-side fallback is generated on the fly. This script backfills `listSlug` for every existing list, once, via the Firebase Admin SDK (which bypasses Firestore security rules, so it can write to lists it doesn't own). It's safe to re-run: any list that already has a `listSlug` is skipped.

**Files:**
- Create: `scripts/backfill-list-slugs.mjs`
- Modify: `package.json` (add `firebase-admin` devDependency and a `migrate:list-slugs` script)
- Modify: `CLAUDE.md` (document the command under a new "Data migrations" note)

**Interfaces:**
- Consumes: `slugify(name: string): string` from `src/utils/slug.js` (Task 1) — imported directly. That file is plain ESM (`export function`, no JSX, no bundler-specific syntax), and this script runs as native Node ESM (`.mjs`), so no build step is needed to load it.
- Produces: a runnable Node script; no exports consumed elsewhere.

- [ ] **Step 1: Add the `firebase-admin` devDependency and npm script**

```bash
npm install --save-dev firebase-admin
```

In `package.json`, add to `"scripts"`:

```json
"migrate:list-slugs": "node scripts/backfill-list-slugs.mjs"
```

- [ ] **Step 2: Write the script**

```js
#!/usr/bin/env node
// One-time migration: backfills the listSlug field for every existing
// `lists/{listId}` document that doesn't have one yet. Safe to re-run —
// any list that already has a listSlug is left untouched.
//
// Requires Application Default Credentials for the conakupit-v2 project
// (e.g. `gcloud auth application-default login`, or
// GOOGLE_APPLICATION_CREDENTIALS pointing at a service account key).
//
// Run with: npm run migrate:list-slugs

import { initializeApp, applicationDefault } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { slugify } from "../src/utils/slug.js";

const PROJECT_ID = "conakupit-v2";

async function main() {
  initializeApp({ credential: applicationDefault(), projectId: PROJECT_ID });
  const db = getFirestore();

  const snapshot = await db.collection("lists").get();

  const byOwner = new Map();
  let alreadyMigrated = 0;
  snapshot.forEach((docSnap) => {
    const data = docSnap.data();
    if (data.listSlug) {
      alreadyMigrated += 1;
      return;
    }
    const list = { id: docSnap.id, ...data };
    if (!byOwner.has(list.ownerId)) byOwner.set(list.ownerId, []);
    byOwner.get(list.ownerId).push(list);
  });

  const writes = [];
  byOwner.forEach((ownerLists, ownerId) => {
    ownerLists.sort((a, b) => {
      const aTime = a.createdAt?.toMillis?.() ?? 0;
      const bTime = b.createdAt?.toMillis?.() ?? 0;
      return aTime - bTime;
    });

    const usedSlugs = new Set();
    ownerLists.forEach((list) => {
      const base = slugify(list.listName);
      let candidate = base;
      let suffix = 2;
      while (usedSlugs.has(candidate)) {
        candidate = `${base}-${suffix}`;
        suffix += 1;
      }
      usedSlugs.add(candidate);
      writes.push({ id: list.id, ownerId, name: list.listName, listSlug: candidate });
    });
  });

  for (const write of writes) {
    // eslint-disable-next-line no-await-in-loop
    await db.collection("lists").doc(write.id).update({ listSlug: write.listSlug });
    console.log(
      `updated ${write.id} (owner ${write.ownerId}): "${write.name}" -> ${write.listSlug}`,
    );
  }

  console.log(
    `\nDone. Updated ${writes.length} list(s), skipped ${alreadyMigrated} already-migrated list(s).`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
```

- [ ] **Step 3: Document the command**

In `CLAUDE.md`, under the `## Commands` section, add:

```
npm run migrate:list-slugs   # one-time: backfill listSlug on existing Firestore lists (see scripts/backfill-list-slugs.mjs)
```

- [ ] **Step 4: Verify manually against mock/dev data (no automated test — this is an ops script against live Firestore)**

There is no seeded Firestore to run this against in CI, and the mock store already ships seeded `listSlug` values (Task 3), so this script has no unit test. Verify it manually once against the real `conakupit-v2` project before relying on it, or dry-run by pointing `PROJECT_ID`/credentials at a scratch Firebase project if one is available.

- [ ] **Step 5: Commit**

```bash
git add scripts/backfill-list-slugs.mjs package.json package-lock.json CLAUDE.md
git commit -m "feat: add one-time migration script to backfill listSlug on existing lists"
```

---

### Task 9: End-to-end coverage and version bump

**Files:**
- Create: `e2e/route-to-list-details.spec.js`
- Modify: `package.json` (version bump — project convention, every PR bumps it)

**Interfaces:**
- Consumes: seeded mock-store data from Task 3 (`mock-alice`'s "Nákup" list has `listSlug: "nakup"`).

- [ ] **Step 1: Write the e2e spec**

```js
// e2e/route-to-list-details.spec.js
import { test, expect } from "@playwright/test";
import { ALICE, login } from "./helpers.js";

test.describe("route to list details view", () => {
  test("clicking a list navigates to its detail URL and back returns to the overview", async ({
    page,
  }) => {
    await login(page, ALICE);

    await page.click("text=Nákup");
    await page.waitForURL("**/list-editor/mock-alice/nakup");
    await expect(page.getByText("Chlieb")).toBeVisible();

    await page.getByRole("button", { name: "Späť na všetky zoznamy" }).click();
    await page.waitForURL("**/list-editor");
    await expect(page.getByText("Moje zoznamy")).toBeVisible();
  });

  test("navigating directly to an unknown slug shows a 404 message and redirects back", async ({
    page,
  }) => {
    await login(page, ALICE);

    await page.goto("/list-editor/mock-alice/does-not-exist");
    await expect(page.getByText("Zoznam nebol nájdený")).toBeVisible();

    await page.waitForURL("**/list-editor", { timeout: 5000 });
    await expect(page.getByText("Moje zoznamy")).toBeVisible();
  });

  test("list actions (share, rename) are available from the detail view", async ({
    page,
  }) => {
    await login(page, ALICE);
    await page.click("text=Nákup");
    await page.waitForURL("**/list-editor/mock-alice/nakup");

    await page.getByLabel("Zdieľať zoznam").click();
    await expect(
      page.getByText("Zdieľať zoznam", { selector: "h3" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Zatvoriť" }).click();

    await page.getByLabel("Upraviť názov zoznamu").click();
    await page.getByRole("textbox").fill("Nákup 2");
    await page.getByRole("button", { name: "Zmeniť názov zoznamu" }).click();

    await page.waitForURL("**/list-editor/mock-alice/nakup-2");
    await expect(page.getByText("Nákup 2", { selector: "h1" })).toBeVisible();
  });

  test("deleting an empty list from the detail view returns to the overview", async ({
    page,
  }) => {
    await login(page, ALICE);

    await page.getByRole("button", { name: "Vytvoriť nový zoznam" }).click();
    await page.getByRole("textbox").fill("Dočasný zoznam");
    await page.getByRole("button", { name: "Pridať zoznam" }).click();
    await expect(page.getByText("Dočasný zoznam")).toBeVisible();

    await page.click("text=Dočasný zoznam");
    await page.waitForURL("**/list-editor/mock-alice/docasny-zoznam");

    await page.getByLabel("Zmazať zoznam").click();
    await page.getByRole("button", { name: "Zmazať", exact: true }).click();

    await page.waitForURL("**/list-editor");
    await expect(page.getByText("Dočasný zoznam")).toHaveCount(0);
  });
});
```

- [ ] **Step 2: Run the e2e suite**

Run: `npm run test:e2e -- e2e/route-to-list-details.spec.js`
Expected: PASS (4 tests, all projects)

- [ ] **Step 3: Run the full test and lint suites**

Run: `npm test && npm run lint && npm run test:e2e`
Expected: all PASS — this also re-confirms the existing e2e specs (`list-category-grouping.spec.js`, `delete-and-catalog-prompt.spec.js`, `catalog-manage.spec.js`) still pass unmodified, since they only click a list by name and then assert on item text, which now happens on the detail route instead of inline.

- [ ] **Step 4: Bump the version**

In `package.json`, change:

```json
"version": "0.13.0",
```

to:

```json
"version": "0.14.0",
```

- [ ] **Step 5: Commit**

```bash
git add e2e/route-to-list-details.spec.js package.json
git commit -m "test: add e2e coverage for the list details route; bump version to 0.14.0"
```
