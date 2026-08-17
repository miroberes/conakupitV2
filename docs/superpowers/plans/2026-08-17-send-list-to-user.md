# Send a list to another user Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a list owner send a shopping list to another user by email; the recipient sees it as a pending invite and, on accept, gets an independent copy of the list plus the same items added to their own catalog.

**Architecture:** A new top-level `listSends/{sendId}` Firestore collection holds a snapshot (item text + category name) taken at send time, not a live reference. `ListsContext` gains `incomingListSends`/`sendList`/`acceptListSend`/`declineListSend`; category/catalog resolution on accept reuses the existing `CatalogContext` primitives (`resolveOwnCategoryId`, `saveToCatalog`, `isInCatalog`), orchestrated at the page level in `ListEditorPage.jsx` (accept) and `ListDetailsPage.jsx` (send) — mirroring how `ListDetailsPage` already composes both contexts for the existing save-to-catalog prompt.

**Tech Stack:** React 18, Firestore (`firebase/firestore`), styled-components, react-i18next, Vitest + Testing Library, Playwright (mock mode), `@firebase/rules-unit-testing`.

## Global Constraints

- All new UI strings need both `sk.json` and `en.json` entries — `src/locales/locales.test.js` fails the build if the key sets diverge.
- Follow the existing real/mock service split: `src/services/<domain>.js` re-exports from `<domain>.real.js` or `<domain>.mock.js` based on `import.meta.env.MODE === "mock"` (see `src/services/catalog.js`, `src/services/lists.js`).
- Design tokens (colors, spacing units already in use elsewhere) come from `src/theme.js` — never hardcode a color/shadow/radius.
- Every PR bumps `package.json`'s `version` — this feature bumps it once, in the final task.
- ESLint is airbnb + prettier; sequential `await` inside a loop needs an explicit `// eslint-disable-next-line no-await-in-loop` with a comment explaining why (see Task 9), and this codebase avoids `for...of` (airbnb's `no-restricted-syntax`) in favor of classic indexed `for` loops when a sequential loop is unavoidable.
- Run `npm run lint` and the relevant `npx vitest run <file>` after each task; run the full `npm test`, `npm run lint`, and `npm run build` in the final task.

---

### Task 1: Firestore rules for `listSends`

**Files:**
- Modify: `firestore.rules`
- Modify: `firestore-tests/rules.test.mjs`

**Interfaces:**
- Produces: the `listSends/{sendId}` collection's access rules, which every later task's Firestore reads/writes depend on.

- [ ] **Step 1: Add the `listSends` match block to `firestore.rules`**

Add this new top-level `match` block, as a sibling of the existing `match /lists/{listId}`, `match /nicknames/{key}`, etc. (same indentation level, inside `service cloud.firestore { match /databases/{database}/documents { ... } }`):

```
    match /listSends/{sendId} {
      allow read: if request.auth != null &&
        (request.auth.uid == resource.data.fromUid || request.auth.uid == resource.data.toUid);

      allow create: if request.auth != null
        && request.resource.data.fromUid == request.auth.uid
        && request.resource.data.status == "pending"
        && request.resource.data.toUid != request.auth.uid;

      allow update: if request.auth != null
        && request.auth.uid == resource.data.toUid
        && resource.data.status == "pending"
        && request.resource.data.status in ["accepted", "declined"]
        && request.resource.data.diff(resource.data).affectedKeys().hasOnly(["status", "respondedAt"]);

      allow delete: if false;
    }
```

- [ ] **Step 2: Add `getDoc` to the rules test file's imports**

In `firestore-tests/rules.test.mjs`, change:

```js
import {
  doc,
  setDoc,
  updateDoc,
  deleteField,
  serverTimestamp,
} from "firebase/firestore";
```

to:

```js
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteField,
  serverTimestamp,
} from "firebase/firestore";
```

- [ ] **Step 3: Write the failing rules tests**

Append this new `describe` block at the end of `firestore-tests/rules.test.mjs` (after the existing `catalogCategories` block):

```js
describe("listSends/{sendId} rules", () => {
  const SEND_ID = "send-1";
  const FROM = "sender-uid";
  const TO = "recipient-uid";

  function basePendingSend(overrides = {}) {
    return {
      fromUid: FROM,
      fromNickname: "alice",
      toUid: TO,
      listName: "Nákup",
      items: [{ text: "Mlieko", categoryName: null }],
      status: "pending",
      createdAt: serverTimestamp(),
      respondedAt: null,
      ...overrides,
    };
  }

  it("allows the sender to create a pending send to someone else", async () => {
    const senderDb = testEnv.authenticatedContext(FROM).firestore();
    await assertSucceeds(
      setDoc(doc(senderDb, "listSends", SEND_ID), basePendingSend()),
    );
  });

  it("blocks creating a send addressed to yourself", async () => {
    const senderDb = testEnv.authenticatedContext(FROM).firestore();
    await assertFails(
      setDoc(
        doc(senderDb, "listSends", SEND_ID),
        basePendingSend({ toUid: FROM }),
      ),
    );
  });

  it("blocks creating a send that impersonates a different sender", async () => {
    const senderDb = testEnv.authenticatedContext(FROM).firestore();
    await assertFails(
      setDoc(
        doc(senderDb, "listSends", SEND_ID),
        basePendingSend({ fromUid: OTHER }),
      ),
    );
  });

  it("blocks creating a send that isn't pending", async () => {
    const senderDb = testEnv.authenticatedContext(FROM).firestore();
    await assertFails(
      setDoc(
        doc(senderDb, "listSends", SEND_ID),
        basePendingSend({ status: "accepted" }),
      ),
    );
  });

  describe("with a pending send seeded", () => {
    beforeEach(async () => {
      await seed(async (db) => {
        await setDoc(doc(db, "listSends", SEND_ID), basePendingSend());
      });
    });

    it("lets the recipient accept it", async () => {
      const recipientDb = testEnv.authenticatedContext(TO).firestore();
      await assertSucceeds(
        updateDoc(doc(recipientDb, "listSends", SEND_ID), {
          status: "accepted",
          respondedAt: serverTimestamp(),
        }),
      );
    });

    it("lets the recipient decline it", async () => {
      const recipientDb = testEnv.authenticatedContext(TO).firestore();
      await assertSucceeds(
        updateDoc(doc(recipientDb, "listSends", SEND_ID), {
          status: "declined",
          respondedAt: serverTimestamp(),
        }),
      );
    });

    it("blocks the sender from responding to their own send", async () => {
      const senderDb = testEnv.authenticatedContext(FROM).firestore();
      await assertFails(
        updateDoc(doc(senderDb, "listSends", SEND_ID), {
          status: "accepted",
          respondedAt: serverTimestamp(),
        }),
      );
    });

    it("blocks a third party from reading the send", async () => {
      const otherDb = testEnv.authenticatedContext(OTHER).firestore();
      await assertFails(getDoc(doc(otherDb, "listSends", SEND_ID)));
    });

    it("blocks the recipient from altering the item snapshot when responding", async () => {
      const recipientDb = testEnv.authenticatedContext(TO).firestore();
      await assertFails(
        updateDoc(doc(recipientDb, "listSends", SEND_ID), {
          status: "accepted",
          respondedAt: serverTimestamp(),
          items: [],
        }),
      );
    });
  });
});
```

- [ ] **Step 4: Run the rules test suite to verify it passes**

Run: `npm run test:rules`
Expected: all tests pass, including the new `listSends/{sendId} rules` block. This command starts and stops the Firestore emulator automatically (needs a JDK on `PATH`).

- [ ] **Step 5: Commit**

```bash
git add firestore.rules firestore-tests/rules.test.mjs
git commit -m "feat: add listSends collection and Firestore rules"
```

---

### Task 2: `mockStore.js` support for list sends

**Files:**
- Modify: `src/services/mockStore.js`
- Modify: `src/services/mockStore.test.js`

**Interfaces:**
- Produces: `store.subscribeToIncomingListSends(uid, onNext)`, `store.createListSend(fromUid, fromNickname, toUid, listName, items) -> id`, `store.declineListSend(sendId)`, `store.acceptListSend(sendId, resolvedItems, uid, listName, listSlug) -> listId`.
- Consumes: existing `listsById`, `itemsByListId`, `listsTopic`, `nextId()`, `nextCreatedAt()`, `createTopic()`, `ensureStore()` (all already in `mockStore.js`).

- [ ] **Step 1: Add module-level state for list sends**

In `src/services/mockStore.js`, add a new `let` declaration alongside the existing ones near the top of the file (after `let notesTopics;`):

```js
let listSendsById;
let listSendsTopic;
```

- [ ] **Step 2: Initialize it in `resetStore()`**

In `resetStore()`, add these two lines alongside the other topic/map resets (near `notesByItemKey = new Map();` / `notesTopics = new Map();`):

```js
  listSendsById = new Map();
  listSendsTopic = createTopic();
```

- [ ] **Step 3: Write the failing store tests**

Append this new `describe` block at the end of `src/services/mockStore.test.js`:

```js
describe("mockStore list sends", () => {
  it("only surfaces a pending send to its intended recipient", () => {
    const alice = store.findUserByEmail("alice@example.com");
    const bob = store.findUserByEmail("bob@example.com");

    let bobSends;
    let aliceSends;
    store.subscribeToIncomingListSends(bob.uid, (data) => {
      bobSends = data;
    });
    store.subscribeToIncomingListSends(alice.uid, (data) => {
      aliceSends = data;
    });

    store.createListSend(
      alice.uid,
      "alice",
      bob.uid,
      "Chalupa",
      [{ text: "Stan", categoryName: null }],
    );

    expect(bobSends).toHaveLength(1);
    expect(bobSends[0]).toMatchObject({
      fromUid: alice.uid,
      fromNickname: "alice",
      toUid: bob.uid,
      listName: "Chalupa",
      status: "pending",
    });
    expect(aliceSends).toHaveLength(0);
  });

  it("declineListSend flips the status and removes it from the pending subscription", () => {
    const alice = store.findUserByEmail("alice@example.com");
    const bob = store.findUserByEmail("bob@example.com");

    let bobSends;
    store.subscribeToIncomingListSends(bob.uid, (data) => {
      bobSends = data;
    });
    const sendId = store.createListSend(alice.uid, "alice", bob.uid, "Chalupa", []);

    store.declineListSend(sendId);

    expect(bobSends).toHaveLength(0);
  });

  it("acceptListSend creates an independent list with resolved categories and flips the send to accepted", () => {
    const alice = store.findUserByEmail("alice@example.com");
    const bob = store.findUserByEmail("bob@example.com");

    let bobSends;
    let bobLists;
    store.subscribeToIncomingListSends(bob.uid, (data) => {
      bobSends = data;
    });
    store.subscribeToLists(bob.uid, (data) => {
      bobLists = data;
    });
    const sendId = store.createListSend(alice.uid, "alice", bob.uid, "Chalupa", [
      { text: "Stan", categoryName: "Vybavenie" },
    ]);

    const categoryId = store.createCategory("Vybavenie", bob.uid, false);
    const newListId = store.acceptListSend(
      sendId,
      [{ text: "Stan", categoryId }],
      bob.uid,
      "Chalupa",
      "chalupa",
    );

    expect(bobSends).toHaveLength(0);
    expect(bobLists[newListId]).toMatchObject({
      listName: "Chalupa",
      listSlug: "chalupa",
      ownerId: bob.uid,
      members: [bob.uid],
    });

    let newListItems;
    store.subscribeToItems(newListId, (data) => {
      newListItems = data;
    });
    const [item] = Object.values(newListItems);
    expect(item).toMatchObject({
      listItemText: "Stan",
      listItemDone: false,
      createdBy: bob.uid,
      categoryId,
    });
  });

  it("acceptListSend creates an uncategorized item when no categoryId is given", () => {
    const alice = store.findUserByEmail("alice@example.com");
    const bob = store.findUserByEmail("bob@example.com");

    const sendId = store.createListSend(alice.uid, "alice", bob.uid, "Chalupa", [
      { text: "Baterka", categoryName: null },
    ]);
    const newListId = store.acceptListSend(
      sendId,
      [{ text: "Baterka", categoryId: null }],
      bob.uid,
      "Chalupa",
      "chalupa",
    );

    let newListItems;
    store.subscribeToItems(newListId, (data) => {
      newListItems = data;
    });
    const [item] = Object.values(newListItems);
    expect(item.categoryId).toBeUndefined();
  });
});
```

- [ ] **Step 2 (test run): verify the new tests fail**

Run: `npx vitest run src/services/mockStore.test.js`
Expected: FAIL — `store.subscribeToIncomingListSends is not a function` (and similar for the other three).

- [ ] **Step 4: Implement the store functions**

Append this new section at the end of `src/services/mockStore.js` (after the existing `export function deleteCatalogItem(id) { ... }`):

```js
// ---- List sends ----

export function subscribeToIncomingListSends(uid, onNext) {
  ensureStore();
  return listSendsTopic.subscribe(() => {
    const data = [...listSendsById.entries()]
      .filter(([, send]) => send.toUid === uid && send.status === "pending")
      .sort((a, b) => a[1].createdAt - b[1].createdAt)
      .map(([id, send]) => ({ id, ...send }));
    onNext(data);
  });
}

export function createListSend(fromUid, fromNickname, toUid, listName, items) {
  ensureStore();
  const id = nextId();
  listSendsById.set(id, {
    fromUid,
    fromNickname,
    toUid,
    listName,
    items,
    status: "pending",
    createdAt: nextCreatedAt(),
    respondedAt: null,
  });
  listSendsTopic.publish();
  return id;
}

export function declineListSend(sendId) {
  ensureStore();
  listSendsById.set(sendId, {
    ...listSendsById.get(sendId),
    status: "declined",
    respondedAt: nextCreatedAt(),
  });
  listSendsTopic.publish();
}

export function acceptListSend(sendId, resolvedItems, uid, listName, listSlug) {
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

  const items = new Map();
  resolvedItems.forEach(({ text, categoryId }) => {
    const fields = {
      listItemText: text,
      listItemDone: false,
      createdAt: nextCreatedAt(),
      createdBy: uid,
    };
    if (categoryId) fields.categoryId = categoryId;
    items.set(nextId(), fields);
  });
  itemsByListId.set(listId, items);

  listSendsById.set(sendId, {
    ...listSendsById.get(sendId),
    status: "accepted",
    respondedAt: nextCreatedAt(),
  });

  listsTopic.publish();
  listSendsTopic.publish();
  return listId;
}
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npx vitest run src/services/mockStore.test.js`
Expected: PASS, all tests including the four new ones.

- [ ] **Step 6: Commit**

```bash
git add src/services/mockStore.js src/services/mockStore.test.js
git commit -m "feat: mock store support for list sends"
```

---

### Task 3: `listSends` service module (real + mock + dispatcher)

**Files:**
- Create: `src/services/listSends.real.js`
- Create: `src/services/listSends.mock.js`
- Create: `src/services/listSends.js`
- Create: `src/services/listSends.real.test.js`

**Interfaces:**
- Consumes: `store.subscribeToIncomingListSends`/`createListSend`/`declineListSend`/`acceptListSend` (Task 2); `getFirebaseDb` from `src/firebase.js` (existing).
- Produces: `subscribeToIncomingListSends(uid, onNext, onError)`, `createListSend(fromUid, fromNickname, toUid, listName, items)`, `declineListSend(sendId)`, `acceptListSend(sendId, resolvedItems, uid, listName, listSlug) -> Promise<string>` — all imported from `../services/listSends` by `ListsContext` in Task 5.

- [ ] **Step 1: Write `src/services/listSends.mock.js`**

```js
import * as store from "./mockStore";

export function subscribeToIncomingListSends(uid, onNext) {
  return store.subscribeToIncomingListSends(uid, onNext);
}

export async function createListSend(
  fromUid,
  fromNickname,
  toUid,
  listName,
  items,
) {
  return store.createListSend(fromUid, fromNickname, toUid, listName, items);
}

export async function declineListSend(sendId) {
  store.declineListSend(sendId);
}

export async function acceptListSend(
  sendId,
  resolvedItems,
  uid,
  listName,
  listSlug,
) {
  return store.acceptListSend(sendId, resolvedItems, uid, listName, listSlug);
}
```

- [ ] **Step 2: Write `src/services/listSends.real.js`**

```js
import {
  addDoc,
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { getFirebaseDb } from "../firebase";

export function subscribeToIncomingListSends(uid, onNext, onError) {
  const db = getFirebaseDb();
  const sendsQuery = query(
    collection(db, "listSends"),
    where("toUid", "==", uid),
    where("status", "==", "pending"),
    orderBy("createdAt"),
  );

  return onSnapshot(
    sendsQuery,
    (snapshot) => {
      onNext(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })));
    },
    onError,
  );
}

export async function createListSend(
  fromUid,
  fromNickname,
  toUid,
  listName,
  items,
) {
  const ref = await addDoc(collection(getFirebaseDb(), "listSends"), {
    fromUid,
    fromNickname,
    toUid,
    listName,
    items,
    status: "pending",
    createdAt: serverTimestamp(),
    respondedAt: null,
  });
  return ref.id;
}

export async function declineListSend(sendId) {
  await updateDoc(doc(getFirebaseDb(), "listSends", sendId), {
    status: "declined",
    respondedAt: serverTimestamp(),
  });
}

// Not a single writeBatch across list + items + the send-status update: the
// items' create rule calls isMember() on the parent list doc via get(), and
// relying on that get() seeing an as-yet-uncommitted write earlier in the
// same batch is an unverified assumption about Firestore's rule-evaluation
// semantics. Creating the list first (its own create rule needs no get() at
// all) guarantees the list is visible before the items batch runs.
export async function acceptListSend(
  sendId,
  resolvedItems,
  uid,
  listName,
  listSlug,
) {
  const db = getFirebaseDb();
  const listRef = doc(collection(db, "lists"));
  await setDoc(listRef, {
    listName,
    listSlug,
    ownerId: uid,
    members: [uid],
    sharedWith: {},
    createdAt: serverTimestamp(),
  });

  const batch = writeBatch(db);
  resolvedItems.forEach(({ text, categoryId }) => {
    const itemRef = doc(collection(db, "lists", listRef.id, "items"));
    const fields = {
      listItemText: text,
      listItemDone: false,
      createdAt: serverTimestamp(),
      createdBy: uid,
    };
    if (categoryId) fields.categoryId = categoryId;
    batch.set(itemRef, fields);
  });
  batch.update(doc(db, "listSends", sendId), {
    status: "accepted",
    respondedAt: serverTimestamp(),
  });
  await batch.commit();

  return listRef.id;
}
```

- [ ] **Step 3: Write `src/services/listSends.js`**

```js
import * as real from "./listSends.real";
import * as mock from "./listSends.mock";

const impl = import.meta.env.MODE === "mock" ? mock : real;

export const {
  subscribeToIncomingListSends,
  createListSend,
  declineListSend,
  acceptListSend,
} = impl;
```

- [ ] **Step 4: Write the failing test for `listSends.real.js`**

Create `src/services/listSends.real.test.js`:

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
  addDoc: vi.fn(),
  setDoc: vi.fn(),
  updateDoc: vi.fn(),
  writeBatch: vi.fn(),
  query: vi.fn((...args) => args),
  where: vi.fn(),
  orderBy: vi.fn(),
  onSnapshot: vi.fn(),
  serverTimestamp: vi.fn(() => "SERVER_TIMESTAMP"),
}));
vi.mock("../firebase", () => ({ getFirebaseDb: vi.fn(() => ({})) }));

import {
  addDoc,
  doc,
  setDoc,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import {
  acceptListSend,
  createListSend,
  declineListSend,
} from "./listSends.real";

describe("listSends.real createListSend/declineListSend", () => {
  it("createListSend addDocs a pending send with the given fields", async () => {
    addDoc.mockResolvedValueOnce({ id: "send-1" });

    const id = await createListSend("uid-from", "alice", "uid-to", "Nákup", [
      { text: "Mlieko", categoryName: null },
    ]);

    expect(id).toBe("send-1");
    expect(addDoc).toHaveBeenCalledWith(
      expect.objectContaining({ path: "listSends" }),
      expect.objectContaining({
        fromUid: "uid-from",
        fromNickname: "alice",
        toUid: "uid-to",
        listName: "Nákup",
        items: [{ text: "Mlieko", categoryName: null }],
        status: "pending",
        respondedAt: null,
      }),
    );
  });

  it("declineListSend updates status and respondedAt only", async () => {
    await declineListSend("send-1");

    expect(updateDoc).toHaveBeenCalledWith(
      expect.objectContaining({ path: "listSends/send-1" }),
      { status: "declined", respondedAt: "SERVER_TIMESTAMP" },
    );
  });
});

describe("listSends.real acceptListSend", () => {
  let batchSets;
  let batchUpdates;

  beforeEach(() => {
    batchSets = [];
    batchUpdates = [];
    setDoc.mockReset();
    setDoc.mockResolvedValue(undefined);
    writeBatch.mockReset();
    writeBatch.mockImplementation(() => ({
      set: (ref, fields) => batchSets.push({ path: ref.path, fields }),
      update: (ref, fields) => batchUpdates.push({ path: ref.path, fields }),
      commit: vi.fn().mockResolvedValue(undefined),
    }));
  });

  it("creates the list via setDoc before batching the items and the send update", async () => {
    doc.mockImplementationOnce(() => ({
      __type: "doc",
      path: "lists/new-list-1",
      id: "new-list-1",
    }));

    const listId = await acceptListSend(
      "send-1",
      [
        { text: "Mlieko", categoryId: "cat-1" },
        { text: "Baterka", categoryId: null },
      ],
      "uid-recipient",
      "Nákup",
      "nakup",
    );

    expect(listId).toBe("new-list-1");
    expect(setDoc).toHaveBeenCalledWith(
      expect.objectContaining({ path: "lists/new-list-1" }),
      expect.objectContaining({
        listName: "Nákup",
        listSlug: "nakup",
        ownerId: "uid-recipient",
        members: ["uid-recipient"],
        sharedWith: {},
      }),
    );
    expect(batchSets).toHaveLength(2);
    expect(batchSets[0].fields).toMatchObject({
      listItemText: "Mlieko",
      createdBy: "uid-recipient",
      categoryId: "cat-1",
    });
    expect(batchSets[1].fields).toMatchObject({ listItemText: "Baterka" });
    expect(batchSets[1].fields.categoryId).toBeUndefined();
    expect(batchUpdates).toEqual([
      {
        path: "listSends/send-1",
        fields: { status: "accepted", respondedAt: "SERVER_TIMESTAMP" },
      },
    ]);
  });
});
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `npx vitest run src/services/listSends.real.test.js`
Expected: PASS.

- [ ] **Step 6: Run lint**

Run: `npm run lint`
Expected: no new errors.

- [ ] **Step 7: Commit**

```bash
git add src/services/listSends.real.js src/services/listSends.mock.js src/services/listSends.js src/services/listSends.real.test.js
git commit -m "feat: listSends service module (real + mock)"
```

---

### Task 4: `SendIcon`

**Files:**
- Modify: `src/components/ui/icons.jsx`

**Interfaces:**
- Produces: `SendIcon` (a React component, same shape as `ShareIcon`/`DeleteIcon` etc.), used by Task 7.

- [ ] **Step 1: Add `SendIcon`**

In `src/components/ui/icons.jsx`, add this export (anywhere among the other icon exports, e.g. after `ShareIcon`):

```jsx
export function SendIcon(props) {
  return (
    <svg {...base} {...props}>
      <path
        d="M3 10L17 3.5 12.5 17 9.5 11.5 3 10Z"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <path
        d="M17 3.5L9.5 11.5"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}
```

There's no `icons.test.jsx` in this codebase (icons are exercised indirectly through the components that render them) — no test file to add here.

- [ ] **Step 2: Run lint**

Run: `npm run lint`
Expected: no new errors.

- [ ] **Step 3: Commit**

```bash
git add src/components/ui/icons.jsx
git commit -m "feat: add SendIcon"
```

---

### Task 5: `ListsContext` — `incomingListSends`, `sendList`, `acceptListSend`, `declineListSend`

**Files:**
- Modify: `src/contexts/ListsContext.jsx`
- Modify: `src/contexts/ListsContext.test.jsx`

**Interfaces:**
- Consumes: `findUserByEmail` from `../services/lists` (existing import); `subscribeToIncomingListSends`, `createListSend`, `declineListSend`, `acceptListSend` from `../services/listSends` (Task 3).
- Produces (added to the context value, consumed by Tasks 7 and 9): `incomingListSends` (array), `sendList(listName, items, email) -> Promise<void>`, `declineListSend(sendId) -> Promise<void>`, `acceptListSend(sendId, resolvedItems, listName, listSlug) -> Promise<void>`.

- [ ] **Step 1: Write the failing tests**

In `src/contexts/ListsContext.test.jsx`, add the new service mock to the existing `vi.mock("../services/lists", ...)` — no, `listSends` is a separate module, so add a *new* mock block right after the existing one:

```js
vi.mock("../services/listSends", () => ({
  subscribeToIncomingListSends: vi.fn(),
  createListSend: vi.fn(),
  declineListSend: vi.fn(),
  acceptListSend: vi.fn(),
}));
```

Add the corresponding import at the top, alongside the existing `"../services/lists"` import block:

```js
import {
  acceptListSend,
  createListSend,
  declineListSend,
  subscribeToIncomingListSends,
} from "../services/listSends";
```

In the `beforeEach`, alongside the existing `subscribeToLists`/`subscribeToItems` setup, add:

```js
  subscribeToIncomingListSends.mockReset();
  subscribeToIncomingListSends.mockImplementation((uid, onNext) => {
    latestIncomingSendsOnNext = onNext;
    return () => {};
  });
  createListSend.mockReset();
  declineListSend.mockReset();
  acceptListSend.mockReset();
```

Declare `latestIncomingSendsOnNext` alongside the other `let latest...OnNext;` declarations near the top of the file, and add an `emitIncomingListSends` helper next to `emitLists`/`emitItems`:

```js
function emitIncomingListSends(sends) {
  act(() => {
    latestIncomingSendsOnNext(sends);
  });
}
```

Add probe components next to `ShareListProbe`:

```jsx
function IncomingListSendsProbe() {
  const { incomingListSends } = useLists();
  return (
    <ul>
      {incomingListSends.map((send) => (
        <li key={send.id}>{send.listName}</li>
      ))}
    </ul>
  );
}

function SendListProbe({ listName, items, email }) {
  const { sendList: contextSendList, listsError } = useLists();
  return (
    <div>
      <button
        type="button"
        onClick={() => contextSendList(listName, items, email)}
      >
        send
      </button>
      <span data-testid="error">{listsError ?? ""}</span>
    </div>
  );
}

function AcceptListSendProbe({ sendId, resolvedItems, listName, listSlug }) {
  const { acceptListSend: contextAcceptListSend } = useLists();
  return (
    <button
      type="button"
      onClick={() =>
        contextAcceptListSend(sendId, resolvedItems, listName, listSlug)
      }
    >
      accept
    </button>
  );
}

function DeclineListSendProbe({ sendId }) {
  const { declineListSend: contextDeclineListSend } = useLists();
  return (
    <button type="button" onClick={() => contextDeclineListSend(sendId)}>
      decline
    </button>
  );
}
```

Add these `describe` blocks (e.g. right after the existing `"ListsContext shareList success"` block):

```jsx
describe("ListsContext incomingListSends", () => {
  it("reflects the pending sends emitted by the subscription", () => {
    render(
      <ListsProvider>
        <IncomingListSendsProbe />
      </ListsProvider>,
    );
    emitLists({});
    emitIncomingListSends([
      { id: "send-1", listName: "Chalupa", fromNickname: "bob" },
    ]);

    expect(screen.getByText("Chalupa")).toBeInTheDocument();
  });
});

describe("ListsContext sendList", () => {
  it("surfaces the translated user-not-found error and does not call the service layer", async () => {
    findUserByEmail.mockResolvedValueOnce(null);

    render(
      <ListsProvider>
        <SendListProbe
          listName="Nákup"
          items={[]}
          email="unknown@example.com"
        />
      </ListsProvider>,
    );
    emitLists({});

    await userEvent.click(screen.getByText("send"));

    expect(screen.getByTestId("error")).toHaveTextContent(
      "Používateľ s týmto e-mailom neexistuje.",
    );
    expect(createListSend).not.toHaveBeenCalled();
  });

  it("surfaces the translated self-share error and does not call the service layer", async () => {
    findUserByEmail.mockResolvedValueOnce({
      uid: "test-uid",
      email: "alice@example.com",
    });

    render(
      <ListsProvider>
        <SendListProbe
          listName="Nákup"
          items={[]}
          email="alice@example.com"
        />
      </ListsProvider>,
    );
    emitLists({});

    await userEvent.click(screen.getByText("send"));

    expect(screen.getByTestId("error")).toHaveTextContent(
      "Zoznam nemôžete zdieľať sami so sebou.",
    );
    expect(createListSend).not.toHaveBeenCalled();
  });

  it("calls the service layer with the sender's uid/nickname, the invitee's uid, and the given snapshot", async () => {
    findUserByEmail.mockResolvedValueOnce({
      uid: "invitee-uid",
      email: "carol@example.com",
    });
    createListSend.mockResolvedValueOnce("send-1");
    const items = [{ text: "Mlieko", categoryName: null }];

    render(
      <ListsProvider>
        <SendListProbe
          listName="Nákup"
          items={items}
          email="carol@example.com"
        />
      </ListsProvider>,
    );
    emitLists({});

    await userEvent.click(screen.getByText("send"));

    expect(createListSend).toHaveBeenCalledWith(
      "test-uid",
      "alice",
      "invitee-uid",
      "Nákup",
      items,
    );
  });
});

describe("ListsContext acceptListSend / declineListSend", () => {
  it("acceptListSend delegates to the service layer with the current user's uid", async () => {
    acceptListSend.mockResolvedValueOnce(undefined);
    const resolvedItems = [{ text: "Mlieko", categoryId: "cat-1" }];

    render(
      <ListsProvider>
        <AcceptListSendProbe
          sendId="send-1"
          resolvedItems={resolvedItems}
          listName="Nákup"
          listSlug="nakup"
        />
      </ListsProvider>,
    );
    emitLists({});

    await userEvent.click(screen.getByText("accept"));

    expect(acceptListSend).toHaveBeenCalledWith(
      "send-1",
      resolvedItems,
      "test-uid",
      "Nákup",
      "nakup",
    );
  });

  it("declineListSend delegates to the service layer", async () => {
    declineListSend.mockResolvedValueOnce(undefined);

    render(
      <ListsProvider>
        <DeclineListSendProbe sendId="send-1" />
      </ListsProvider>,
    );
    emitLists({});

    await userEvent.click(screen.getByText("decline"));

    expect(declineListSend).toHaveBeenCalledWith("send-1");
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/contexts/ListsContext.test.jsx`
Expected: FAIL — `useLists(...).incomingListSends` is undefined / `contextSendList is not a function`, etc.

- [ ] **Step 3: Implement the context additions**

In `src/contexts/ListsContext.jsx`:

Add a new import block after the existing `"../services/lists"` import:

```js
import {
  acceptListSend as serviceAcceptListSend,
  createListSend as serviceCreateListSend,
  declineListSend as serviceDeclineListSend,
  subscribeToIncomingListSends,
} from "../services/listSends";
```

Add state, alongside the other `useState` declarations near the top of `ListsProvider`:

```js
  const [incomingListSends, setIncomingListSends] = useState([]);
```

Add a subscription effect, alongside the existing `lists` subscription effect:

```js
  useEffect(() => {
    if (!user) {
      setIncomingListSends([]);
      return undefined;
    }
    const unsubscribe = subscribeToIncomingListSends(
      user.uid,
      setIncomingListSends,
      (err) => setListsError(err.message),
    );
    return () => unsubscribe();
  }, [user]);
```

Add the three new functions, near `shareList`/`removeShare`:

```js
  const sendList = async (listName, items, email) => {
    if (!user || !profile?.nickname) return;
    const invitee = await findUserByEmail(email);
    if (!invitee) {
      setListsError(t("share.userNotFound"));
      return;
    }
    if (invitee.uid === user.uid) {
      setListsError(t("share.cannotShareWithSelf"));
      return;
    }
    await serviceCreateListSend(
      user.uid,
      profile.nickname,
      invitee.uid,
      listName,
      items,
    );
  };

  const declineListSend = async (sendId) => {
    await serviceDeclineListSend(sendId);
  };

  const acceptListSend = async (sendId, resolvedItems, listName, listSlug) => {
    if (!user) return;
    await serviceAcceptListSend(
      sendId,
      resolvedItems,
      user.uid,
      listName,
      listSlug,
    );
  };
```

Add all four to the `value` object:

```js
    incomingListSends,
    sendList,
    declineListSend,
    acceptListSend,
```

(Place them near `shareList, removeShare,` in the `value` object for readability.)

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/contexts/ListsContext.test.jsx`
Expected: PASS, all tests including the new ones.

- [ ] **Step 5: Run lint**

Run: `npm run lint`
Expected: no new errors.

- [ ] **Step 6: Commit**

```bash
git add src/contexts/ListsContext.jsx src/contexts/ListsContext.test.jsx
git commit -m "feat: ListsContext support for sending and responding to list sends"
```

---

### Task 6: `SendListModal`

**Files:**
- Create: `src/components/modals/SendListModal.jsx`
- Create: `src/components/modals/SendListModal.test.jsx`
- Modify: `src/locales/sk.json`
- Modify: `src/locales/en.json`

**Interfaces:**
- Consumes: `Modal`, `Button`, `Input` (existing `src/components/ui/*`).
- Produces: `<SendListModal onSend={(email) => Promise} onClose={() => void} />`, used by Task 7.

- [ ] **Step 1: Add the locale keys**

In `src/locales/sk.json`, add near the existing `"list.share": "Zdieľať zoznam",` line:

```json
  "list.send": "Poslať zoznam",
```

and near the existing `"share.invite": "Pozvať",` line:

```json
  "share.sendInvite": "Poslať",
```

In `src/locales/en.json`, add the matching pair in the same relative positions:

```json
  "list.send": "Send list",
```

```json
  "share.sendInvite": "Send",
```

- [ ] **Step 2: Write the failing test**

Create `src/components/modals/SendListModal.test.jsx`:

```jsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../../i18n";
import theme from "../../theme";
import SendListModal from "./SendListModal";

function renderModal(props = {}) {
  const onSend = vi.fn().mockResolvedValue();
  const onClose = vi.fn();
  render(
    <ThemeProvider theme={theme}>
      <SendListModal onSend={onSend} onClose={onClose} {...props} />
    </ThemeProvider>,
  );
  return { onSend, onClose };
}

describe("SendListModal translated labels", () => {
  it("shows the translated title, email placeholder, send, and close labels", () => {
    renderModal();

    expect(
      screen.getByRole("heading", { name: "Poslať zoznam" }),
    ).toBeInTheDocument();
    expect(
      screen.getByPlaceholderText("e-mailová adresa"),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Poslať" })).toBeInTheDocument();
    expect(
      screen.getAllByRole("button", { name: "Zatvoriť" }),
    ).toHaveLength(2);
  });
});

describe("SendListModal submission", () => {
  it("calls onSend with the trimmed email and clears the input on success", async () => {
    const { onSend } = renderModal();

    await userEvent.type(
      screen.getByPlaceholderText("e-mailová adresa"),
      "  bob@example.com  ",
    );
    await userEvent.click(screen.getByRole("button", { name: "Poslať" }));

    expect(onSend).toHaveBeenCalledWith("bob@example.com");
    expect(screen.getByPlaceholderText("e-mailová adresa")).toHaveValue("");
  });

  it("shows an error message and keeps the email when onSend rejects", async () => {
    const onSend = vi.fn().mockRejectedValue(new Error("Niečo zlyhalo"));
    renderModal({ onSend });

    await userEvent.type(
      screen.getByPlaceholderText("e-mailová adresa"),
      "bob@example.com",
    );
    await userEvent.click(screen.getByRole("button", { name: "Poslať" }));

    expect(await screen.findByText("Niečo zlyhalo")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("e-mailová adresa")).toHaveValue(
      "bob@example.com",
    );
  });
});

describe("SendListModal close affordance", () => {
  it("calls onClose when the new X button is clicked (distinct from the footer Close button)", async () => {
    const { onClose } = renderModal();

    const closeButtons = screen.getAllByRole("button", { name: "Zatvoriť" });
    expect(closeButtons).toHaveLength(2);

    await userEvent.click(closeButtons[0]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `npx vitest run src/components/modals/SendListModal.test.jsx`
Expected: FAIL — cannot find module `./SendListModal`.

- [ ] **Step 4: Implement `SendListModal.jsx`**

Create `src/components/modals/SendListModal.jsx`:

```jsx
import { useState } from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import Button from "../ui/Button";
import Input from "../ui/Input";
import Modal from "../ui/Modal";

const Title = styled.h3`
  font-family: ${(props) => props.theme.font.display};
  margin: 0 0 16px;
  font-size: 1.05rem;
  color: ${(props) => props.theme.colors.text};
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

const CloseRow = styled.div`
  display: flex;
  justify-content: flex-end;
`;

function SendListModal({ onSend, onClose }) {
  const { t } = useTranslation();
  const [email, setEmail] = useState("");
  const [localError, setLocalError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSend = async () => {
    if (!email.trim()) return;
    setLocalError(null);
    setSubmitting(true);
    try {
      await onSend(email.trim());
      setEmail("");
    } catch (err) {
      setLocalError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      onClose={onClose}
      footer={
        <CloseRow>
          <Button visible btnType="ghost" clicked={onClose}>
            {t("common.close")}
          </Button>
        </CloseRow>
      }
    >
      <Title>{t("list.send")}</Title>

      <Field>
        <Input
          type="email"
          placeholder={t("common.emailPlaceholder")}
          value={email}
          inputChanged={(e) => setEmail(e.target.value)}
        />
        {localError && <ErrorText>{localError}</ErrorText>}
        <Button visible clicked={handleSend} disabled={submitting}>
          {t("share.sendInvite")}
        </Button>
      </Field>
    </Modal>
  );
}

export default SendListModal;
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npx vitest run src/components/modals/SendListModal.test.jsx`
Expected: PASS.

- [ ] **Step 6: Run the locale parity test and lint**

Run: `npx vitest run src/locales/locales.test.js && npm run lint`
Expected: both pass.

- [ ] **Step 7: Commit**

```bash
git add src/components/modals/SendListModal.jsx src/components/modals/SendListModal.test.jsx src/locales/sk.json src/locales/en.json
git commit -m "feat: add SendListModal"
```

---

### Task 7: Wire the Send action into `ListDetailsPage`

**Files:**
- Modify: `src/pages/ListDetailsPage.jsx`
- Modify: `src/pages/ListDetailsPage.test.jsx`

**Interfaces:**
- Consumes: `sendList` from `useLists()` (Task 5); `categories` from `useCatalog()` (existing); `SendListModal` (Task 6); `SendIcon` (Task 4).

- [ ] **Step 1: Write the failing tests**

In `src/pages/ListDetailsPage.test.jsx`, add `sendList: vi.fn()` to the `baseLists` object (alongside the existing `shareList: vi.fn(),`).

Add this new `describe` block (e.g. right after the existing `"shows share, delete and edit icons for the owner"` test, inside the same top-level `describe("ListDetailsPage valid list", ...)` block, reusing its `LIST` constant):

```jsx
  it("shows the send icon for the owner and opens SendListModal on click", async () => {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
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

    await userEvent.click(screen.getByLabelText("Poslať zoznam"));

    expect(
      screen.getByRole("heading", { name: "Poslať zoznam" }),
    ).toBeInTheDocument();
  });

  it("builds the item snapshot (text + category name) and calls sendList with the list name and email", async () => {
    const sendList = vi.fn().mockResolvedValue();
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    const lists = { list1: { ...LIST, members: ["user-1"] } };
    useLists.mockReturnValue({
      ...baseLists,
      sendList,
      lists,
      items: {
        item1: { listItemText: "Mlieko", listItemDone: false, categoryId: "cat-1" },
        item2: { listItemText: "Baterka", listItemDone: false },
      },
      findListBySlug: findListBySlugFor(lists),
    });
    useCatalog.mockReturnValue({
      ...baseCatalog,
      categories: [{ id: "cat-1", name: "Mliečne", isSystem: false }],
    });
    useNavigate.mockReturnValue(vi.fn());

    renderAt("/list-editor/user-1/nakup");
    await userEvent.click(screen.getByLabelText("Poslať zoznam"));
    await userEvent.type(
      screen.getByPlaceholderText("e-mailová adresa"),
      "bob@example.com",
    );
    await userEvent.click(screen.getByRole("button", { name: "Poslať" }));

    expect(sendList).toHaveBeenCalledWith(
      "Nákup",
      [
        { text: "Mlieko", categoryName: "Mliečne" },
        { text: "Baterka", categoryName: null },
      ],
      "bob@example.com",
    );
  });
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/pages/ListDetailsPage.test.jsx`
Expected: FAIL — `Poslať zoznam` label not found.

- [ ] **Step 3: Wire the modal and handler into `ListDetailsPage.jsx`**

Add `SendListModal` and `SendIcon` to the existing imports:

```js
import SendListModal from "../components/modals/SendListModal";
```

```js
import {
  BackIcon,
  DeleteIcon,
  EditIcon,
  SearchIcon,
  SendIcon,
  ShareIcon,
} from "../components/ui/icons";
```

Add `sendList` to the `useLists()` destructure (alongside `shareList, removeShare,`):

```js
    sendList,
```

Add new state, alongside `const [isSharing, setIsSharing] = useState(false);`:

```js
  const [isSendingList, setIsSendingList] = useState(false);
```

Add the snapshot builder and handler, alongside `handleShare`/`handleRemoveShare`:

```js
  const buildListSendSnapshot = () => {
    const itemsArray = items ? Object.values(items) : [];
    return itemsArray.map((item) => ({
      text: item.listItemText,
      categoryName: categories.find((c) => c.id === item.categoryId)?.name ?? null,
    }));
  };

  const handleSendList = async (email) => {
    try {
      await sendList(list.listName, buildListSendSnapshot(), email);
    } catch (err) {
      setLocalError(err.message);
    }
  };
```

Add the icon button, right after the existing Share `IconButton` block:

```jsx
        {!isSearchingList && isCurrentListOwner && (
          <IconButton
            icon={SendIcon}
            altName={t("list.send")}
            clicked={() => setIsSendingList(true)}
          />
        )}
```

Add the modal render, right after the `{isSharing && (<ShareListModal .../>)}` block:

```jsx
      {isSendingList && (
        <SendListModal
          onSend={handleSendList}
          onClose={() => setIsSendingList(false)}
        />
      )}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/pages/ListDetailsPage.test.jsx`
Expected: PASS, all tests including the new ones.

- [ ] **Step 5: Run lint**

Run: `npm run lint`
Expected: no new errors.

- [ ] **Step 6: Commit**

```bash
git add src/pages/ListDetailsPage.jsx src/pages/ListDetailsPage.test.jsx
git commit -m "feat: wire Send list action into ListDetailsPage"
```

---

### Task 8: `IncomingListSends` component

**Files:**
- Create: `src/components/lists/IncomingListSends.jsx`
- Create: `src/components/lists/IncomingListSends.test.jsx`
- Modify: `src/locales/sk.json`
- Modify: `src/locales/en.json`

**Interfaces:**
- Produces: `<IncomingListSends sends={array} respondingId={string|null} onAccept={(send) => void} onDecline={(sendId) => void} />`, used by Task 9. `sends` entries have shape `{ id, listName, fromNickname, items }` (the `items` field is present but not rendered by this component — it's read by the accept handler in Task 9).

- [ ] **Step 1: Add the locale keys**

In `src/locales/sk.json`, add near the existing `"share.cannotShareWithSelf"` line (or any convenient spot — key order doesn't matter, only the key set):

```json
  "listSends.pendingTitle": "Čakajúce pozvánky",
  "listSends.from": "od {{nickname}}",
  "listSends.accept": "Prijať",
  "listSends.decline": "Odmietnuť",
```

In `src/locales/en.json`, add the matching keys:

```json
  "listSends.pendingTitle": "Pending invites",
  "listSends.from": "from {{nickname}}",
  "listSends.accept": "Accept",
  "listSends.decline": "Decline",
```

- [ ] **Step 2: Write the failing test**

Create `src/components/lists/IncomingListSends.test.jsx`:

```jsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../../i18n";
import theme from "../../theme";
import IncomingListSends from "./IncomingListSends";

function renderList(props = {}) {
  const onAccept = vi.fn();
  const onDecline = vi.fn();
  const result = render(
    <ThemeProvider theme={theme}>
      <IncomingListSends
        sends={[]}
        respondingId={null}
        onAccept={onAccept}
        onDecline={onDecline}
        {...props}
      />
    </ThemeProvider>,
  );
  return { ...result, onAccept, onDecline };
}

describe("IncomingListSends", () => {
  it("renders nothing when there are no pending sends", () => {
    const { container } = renderList({ sends: [] });
    expect(container).toBeEmptyDOMElement();
  });

  it("renders one row per pending invite with the list name and sender", () => {
    renderList({
      sends: [
        { id: "send-1", listName: "Nákup", fromNickname: "alice", items: [] },
        { id: "send-2", listName: "Darčeky", fromNickname: "bob", items: [] },
      ],
    });

    expect(screen.getByText("Nákup")).toBeInTheDocument();
    expect(screen.getByText("od alice")).toBeInTheDocument();
    expect(screen.getByText("Darčeky")).toBeInTheDocument();
    expect(screen.getByText("od bob")).toBeInTheDocument();
  });

  it("calls onAccept with the full send and onDecline with just the id", async () => {
    const send = { id: "send-1", listName: "Nákup", fromNickname: "alice", items: [] };
    const { onAccept, onDecline } = renderList({ sends: [send] });

    await userEvent.click(screen.getByRole("button", { name: "Prijať" }));
    expect(onAccept).toHaveBeenCalledWith(send);

    await userEvent.click(screen.getByRole("button", { name: "Odmietnuť" }));
    expect(onDecline).toHaveBeenCalledWith("send-1");
  });

  it("disables both buttons for the row currently being responded to", () => {
    renderList({
      sends: [{ id: "send-1", listName: "Nákup", fromNickname: "alice", items: [] }],
      respondingId: "send-1",
    });

    expect(screen.getByRole("button", { name: "Prijať" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Odmietnuť" })).toBeDisabled();
  });
});
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `npx vitest run src/components/lists/IncomingListSends.test.jsx`
Expected: FAIL — cannot find module `./IncomingListSends`.

- [ ] **Step 4: Implement `IncomingListSends.jsx`**

Create `src/components/lists/IncomingListSends.jsx`:

```jsx
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import Button from "../ui/Button";

const Wrapper = styled.div`
  border-bottom: 1px solid ${(props) => props.theme.colors.border};
`;

const SectionLabel = styled.div`
  padding: 18px 12px 8px;
  font-size: 0.88rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: ${(props) => props.theme.colors.textMuted};
`;

const InviteRow = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  padding: 11px 12px;
  border-bottom: 1px solid ${(props) => props.theme.colors.border};

  &:last-child {
    border-bottom: none;
  }
`;

const InviteInfo = styled.div`
  min-width: 0;
  flex: 1;
`;

const InviteListName = styled.div`
  font-size: 0.92rem;
  font-weight: 500;
  color: ${(props) => props.theme.colors.text};
`;

const InviteFrom = styled.div`
  font-size: 0.8rem;
  color: ${(props) => props.theme.colors.textMuted};
`;

const InviteActions = styled.div`
  display: flex;
  gap: 8px;
  flex-shrink: 0;
`;

function IncomingListSends({ sends, respondingId, onAccept, onDecline }) {
  const { t } = useTranslation();

  if (!sends || sends.length === 0) return null;

  return (
    <Wrapper>
      <SectionLabel>{t("listSends.pendingTitle")}</SectionLabel>
      {sends.map((send) => (
        <InviteRow key={send.id}>
          <InviteInfo>
            <InviteListName>{send.listName}</InviteListName>
            <InviteFrom>
              {t("listSends.from", { nickname: send.fromNickname })}
            </InviteFrom>
          </InviteInfo>
          <InviteActions>
            <Button
              visible
              btnType="ghost"
              disabled={respondingId === send.id}
              clicked={() => onDecline(send.id)}
            >
              {t("listSends.decline")}
            </Button>
            <Button
              visible
              disabled={respondingId === send.id}
              clicked={() => onAccept(send)}
            >
              {t("listSends.accept")}
            </Button>
          </InviteActions>
        </InviteRow>
      ))}
    </Wrapper>
  );
}

export default IncomingListSends;
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npx vitest run src/components/lists/IncomingListSends.test.jsx`
Expected: PASS.

- [ ] **Step 6: Run the locale parity test and lint**

Run: `npx vitest run src/locales/locales.test.js && npm run lint`
Expected: both pass.

- [ ] **Step 7: Commit**

```bash
git add src/components/lists/IncomingListSends.jsx src/components/lists/IncomingListSends.test.jsx src/locales/sk.json src/locales/en.json
git commit -m "feat: add IncomingListSends component"
```

---

### Task 9: Wire the pending-invites section and accept/decline handlers into `ListEditorPage`

**Files:**
- Modify: `src/pages/ListEditorPage.jsx`
- Modify: `src/pages/ListEditorPage.test.jsx`

**Interfaces:**
- Consumes: `incomingListSends`, `acceptListSend`, `declineListSend` from `useLists()` (Task 5); `resolveOwnCategoryId`, `isInCatalog`, `saveToCatalog` from `useCatalog()` (existing); `IncomingListSends` (Task 8); `hasSlugCollision`, `slugify` from `../utils/slug` (existing import).

- [ ] **Step 1: Write the failing tests**

In `src/pages/ListEditorPage.test.jsx`:

Add the import and mock for `useCatalog`:

```js
import { useCatalog } from "../contexts/CatalogContext";
```

```js
vi.mock("../contexts/CatalogContext", () => ({ useCatalog: vi.fn() }));
```

Add `beforeEach` to the imports from `"vitest"` (currently `describe, expect, it, vi`):

```js
import { beforeEach, describe, expect, it, vi } from "vitest";
```

Add a `baseCatalog` constant and a top-level `beforeEach`, right after `baseLists`:

```js
const baseCatalog = {
  categories: [],
  isInCatalog: () => false,
  saveToCatalog: vi.fn(),
  resolveOwnCategoryId: vi.fn(),
};

beforeEach(() => {
  useCatalog.mockReturnValue(baseCatalog);
});
```

Extend `baseLists` with the three new fields:

```js
  incomingListSends: [],
  acceptListSend: vi.fn(),
  declineListSend: vi.fn(),
```

Add this new `describe` block at the end of the file:

```jsx
describe("ListEditorPage incoming list sends", () => {
  function setup(listsOverrides = {}, catalogOverrides = {}) {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue({ ...baseLists, ...listsOverrides });
    useCatalog.mockReturnValue({ ...baseCatalog, ...catalogOverrides });
    useNavigate.mockReturnValue(vi.fn());
  }

  it("renders a pending invite and hides the section when there are none", () => {
    setup();
    renderPage();
    expect(screen.queryByText("Čakajúce pozvánky")).not.toBeInTheDocument();
  });

  it("shows a pending invite with its sender", () => {
    setup({
      incomingListSends: [
        { id: "send-1", listName: "Chalupa", fromNickname: "bob", items: [] },
      ],
    });
    renderPage();

    expect(screen.getByText("Čakajúce pozvánky")).toBeInTheDocument();
    expect(screen.getByText("Chalupa")).toBeInTheDocument();
    expect(screen.getByText("od bob")).toBeInTheDocument();
  });

  it("declines an invite by id", async () => {
    const declineListSend = vi.fn().mockResolvedValue();
    setup({
      incomingListSends: [
        { id: "send-1", listName: "Chalupa", fromNickname: "bob", items: [] },
      ],
      declineListSend,
    });
    renderPage();

    await userEvent.click(screen.getByRole("button", { name: "Odmietnuť" }));

    expect(declineListSend).toHaveBeenCalledWith("send-1");
  });

  it("accepts an invite: resolves each unique category once, skips catalog items already in the catalog, and computes a collision-safe slug", async () => {
    const resolveOwnCategoryId = vi.fn().mockResolvedValue("cat-mliecne");
    const saveToCatalog = vi.fn().mockResolvedValue("cat-mliecne");
    const acceptListSend = vi.fn().mockResolvedValue();
    setup(
      {
        lists: {
          list1: {
            listName: "Chalupa",
            ownerId: "user-1",
            listSlug: "chalupa",
          },
        },
        acceptListSend,
        incomingListSends: [
          {
            id: "send-1",
            listName: "Chalupa",
            fromNickname: "bob",
            items: [
              { text: "Mlieko", categoryName: "Mliečne" },
              { text: "Maslo", categoryName: "Mliečne" },
              { text: "Baterka", categoryName: null },
            ],
          },
        ],
      },
      { resolveOwnCategoryId, saveToCatalog, isInCatalog: () => false },
    );
    renderPage();

    await userEvent.click(screen.getByRole("button", { name: "Prijať" }));

    expect(resolveOwnCategoryId).toHaveBeenCalledTimes(1);
    expect(resolveOwnCategoryId).toHaveBeenCalledWith("Mliečne");
    expect(saveToCatalog).toHaveBeenCalledTimes(2);
    expect(saveToCatalog).toHaveBeenCalledWith("Mlieko", "Mliečne");
    expect(saveToCatalog).toHaveBeenCalledWith("Maslo", "Mliečne");
    expect(acceptListSend).toHaveBeenCalledWith(
      "send-1",
      [
        { text: "Mlieko", categoryId: "cat-mliecne" },
        { text: "Maslo", categoryId: "cat-mliecne" },
        { text: "Baterka", categoryId: null },
      ],
      "Chalupa",
      "chalupa-2",
    );
  });

  it("skips the catalog save for an item already in the recipient's catalog", async () => {
    const resolveOwnCategoryId = vi.fn().mockResolvedValue("cat-1");
    const saveToCatalog = vi.fn().mockResolvedValue("cat-1");
    const acceptListSend = vi.fn().mockResolvedValue();
    setup(
      {
        acceptListSend,
        incomingListSends: [
          {
            id: "send-1",
            listName: "Chalupa",
            fromNickname: "bob",
            items: [{ text: "Mlieko", categoryName: "Mliečne" }],
          },
        ],
      },
      { resolveOwnCategoryId, saveToCatalog, isInCatalog: () => true },
    );
    renderPage();

    await userEvent.click(screen.getByRole("button", { name: "Prijať" }));

    expect(saveToCatalog).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/pages/ListEditorPage.test.jsx`
Expected: FAIL — the pending-invites text/buttons aren't rendered yet.

- [ ] **Step 3: Wire the section and handlers into `ListEditorPage.jsx`**

Add imports:

```js
import IncomingListSends from "../components/lists/IncomingListSends";
import { useCatalog } from "../contexts/CatalogContext";
```

Add `incomingListSends, acceptListSend, declineListSend,` to the `useLists()` destructure.

Add a `useCatalog()` call right after the `useLists()` destructure:

```js
  const { resolveOwnCategoryId, isInCatalog, saveToCatalog } = useCatalog();
```

Add state, alongside the existing `useState` calls:

```js
  const [respondingSendId, setRespondingSendId] = useState(null);
```

Add the two handlers, right before `const error = listsError || localError;`:

```js
  const declineSendHandler = async (sendId) => {
    setRespondingSendId(sendId);
    try {
      await declineListSend(sendId);
    } catch (err) {
      setLocalError(err.message);
    } finally {
      setRespondingSendId(null);
    }
  };

  const acceptSendHandler = async (send) => {
    setRespondingSendId(send.id);
    try {
      const resolvedCategoryIds = new Map();
      const addedToCatalog = new Set();
      const resolvedItems = [];

      for (let i = 0; i < send.items.length; i += 1) {
        const item = send.items[i];
        let categoryId = null;
        if (item.categoryName) {
          if (resolvedCategoryIds.has(item.categoryName)) {
            categoryId = resolvedCategoryIds.get(item.categoryName);
          } else {
            // Sequential on purpose: resolveOwnCategoryId reads/creates
            // against Firestore, and this loop's local resolvedCategoryIds
            // cache only stays correct if each name is resolved before the
            // next lookup runs. React's `categories` state won't reflect a
            // just-created category until the next snapshot round-trip, so
            // parallel calls for the same name would each miss it and
            // create duplicate categories.
            // eslint-disable-next-line no-await-in-loop
            categoryId = await resolveOwnCategoryId(item.categoryName);
            resolvedCategoryIds.set(item.categoryName, categoryId);
          }
          const catalogKey = item.text.trim().toLowerCase();
          if (!isInCatalog(item.text) && !addedToCatalog.has(catalogKey)) {
            // eslint-disable-next-line no-await-in-loop
            await saveToCatalog(item.text, item.categoryName);
            addedToCatalog.add(catalogKey);
          }
        }
        resolvedItems.push({ text: item.text, categoryId });
      }

      const baseSlug = slugify(send.listName);
      let slug = baseSlug;
      let suffix = 2;
      while (hasSlugCollision(lists, user.uid, slug)) {
        slug = `${baseSlug}-${suffix}`;
        suffix += 1;
      }

      await acceptListSend(send.id, resolvedItems, send.listName, slug);
    } catch (err) {
      setLocalError(err.message);
    } finally {
      setRespondingSendId(null);
    }
  };
```

Add the section to the JSX, right after the `<ListModal .../>` block and before `<ListOfLists .../>`:

```jsx
      <IncomingListSends
        sends={incomingListSends}
        respondingId={respondingSendId}
        onAccept={acceptSendHandler}
        onDecline={declineSendHandler}
      />

```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/pages/ListEditorPage.test.jsx`
Expected: PASS, all tests including the new ones.

- [ ] **Step 5: Run lint**

Run: `npm run lint`
Expected: no new errors.

- [ ] **Step 6: Commit**

```bash
git add src/pages/ListEditorPage.jsx src/pages/ListEditorPage.test.jsx
git commit -m "feat: wire pending list-invite acceptance into ListEditorPage"
```

---

### Task 10: End-to-end coverage

**Files:**
- Create: `e2e/send-list.spec.js`

**Interfaces:**
- Consumes: `ALICE`, `BOB`, `login`, `openNav` from `./helpers.js` (existing); the mock-mode seed data in `src/services/mockStore.js` (alice's "Darčeky" list, owned solely by alice, one item "Sviečka" — Task 2 doesn't touch the seed).

- [ ] **Step 1: Write the e2e test**

Create `e2e/send-list.spec.js`:

```js
import { test, expect } from "@playwright/test";
import { ALICE, BOB, login, openNav } from "./helpers.js";

// Uses alice's seeded "Darčeky" list (owned solely by her, one uncategorized
// item) rather than "Nákup" (already shared with bob) so the test has an
// unambiguous single "Darčeky" list name to assert on both before and after
// the accept. Category-resolution and catalog-dedup logic on accept already
// has direct coverage in ListEditorPage.test.jsx; this test's job is just to
// prove the cross-page, cross-user wiring works end to end.
test.describe("send a list to another user", () => {
  test("alice sends Darčeky to bob, bob sees the pending invite and accepts it into an independent copy", async ({
    page,
  }) => {
    await login(page, ALICE);
    await page.click("text=Darčeky");
    await page.waitForSelector("text=Sviečka");

    await page.getByLabel("Poslať zoznam").click();
    await expect(
      page.getByRole("heading", { name: "Poslať zoznam" }),
    ).toBeVisible();
    await page.getByPlaceholder("e-mailová adresa").fill(BOB.email);
    await page.getByRole("button", { name: "Poslať" }).click();
    await expect(page.getByPlaceholder("e-mailová adresa")).toHaveValue("");
    await page.getByRole("button", { name: "Zatvoriť" }).first().click();

    await openNav(page);
    await page.getByRole("button", { name: /^alice/ }).click();
    await page.getByRole("link", { name: "Profil" }).click();
    await page.waitForURL("**/profile");
    await page.getByRole("button", { name: "Odhlásiť" }).click();
    await page.waitForURL("**/");
    await login(page, BOB);

    await expect(page.getByText("Čakajúce pozvánky")).toBeVisible();
    await expect(page.getByText("od alice")).toBeVisible();
    await page.getByRole("button", { name: "Prijať" }).click();

    await expect(page.getByText("Čakajúce pozvánky")).not.toBeVisible();

    await page.click("text=Darčeky");
    await page.waitForSelector("text=Sviečka");
  });
});
```

- [ ] **Step 2: Run the e2e test to verify it passes**

Run: `npx playwright test e2e/send-list.spec.js`
Expected: PASS. (`npx playwright test` starts `dev:mock` for you, per `playwright.config.js`.)

- [ ] **Step 3: Commit**

```bash
git add e2e/send-list.spec.js
git commit -m "test: e2e coverage for sending and accepting a list"
```

---

### Task 11: Version bump and final verification

**Files:**
- Modify: `package.json`

- [ ] **Step 1: Bump the version**

In `package.json`, change:

```json
  "version": "0.22.64",
```

to:

```json
  "version": "0.23.0",
```

(Minor bump — this is a feature addition, per this project's semver convention.)

- [ ] **Step 2: Run the full test suite**

Run: `npm test`
Expected: PASS, no failures anywhere (not just the files touched by this plan).

- [ ] **Step 3: Run lint**

Run: `npm run lint`
Expected: no errors.

- [ ] **Step 4: Run the production build**

Run: `npm run build`
Expected: succeeds.

- [ ] **Step 5: Run the rules test suite**

Run: `npm run test:rules`
Expected: PASS (needs a JDK on `PATH`; starts/stops the Firestore emulator automatically).

- [ ] **Step 6: Run the full e2e suite**

Run: `npm run test:e2e`
Expected: PASS, including the new `send-list.spec.js` alongside all existing scenarios (confirms nothing in this feature regressed existing flows, e.g. sharing, list creation, item search).

- [ ] **Step 7: Commit**

```bash
git add package.json
git commit -m "chore: bump version to 0.23.0"
```
