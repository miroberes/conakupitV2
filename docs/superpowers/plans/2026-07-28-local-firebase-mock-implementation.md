# Local Firebase Mock Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a `npm run dev:mock` mode that runs the entire app (Auth + Firestore) against an in-memory fake, so it's possible to develop and test every feature — including sharing and the item catalog — with no real Firebase project, no `.env` file, and no local Firebase background process at all.

**Architecture:** Introduce a `src/services/` boundary with one selector + real + mock module trio per context (`auth`, `lists`, `catalog`), all backed by a single shared in-memory fake database (`mockStore.js`). Each context keeps 100% of its existing business-rule composition (empty-list-before-delete check, name-uniqueness check, "user not found" on share) — it just calls the service selector instead of Firebase directly. `firebase.js` becomes a lazily-initialized singleton so real Firebase is never touched at all when `import.meta.env.MODE === "mock"`.

**Tech Stack:** Same as the rest of the app — React Context, Vite (`--mode mock` for the toggle), Vitest/RTL for tests. No new dependencies.

## Global Constraints

- `npm run dev` and `npm run build` must behave exactly as today — same env vars, same real Firebase project, zero risk of mock code paths ever running in production (`import.meta.env.MODE` is only `"mock"` under `vite --mode mock`).
- Mock mode requires no `.env` file at all — real Firebase initialization (`initializeApp`/`getAuth`/`initializeFirestore`) must never execute when in mock mode, not just go unused.
- All business-rule logic currently inside `AuthContext.jsx`/`ListsContext.jsx`/`CatalogContext.jsx` (validation, composition of multiple calls, error messages) stays in those files unchanged — only the primitive Firebase calls move into `*.real.js`.
- Mock error messages are plain and readable (Slovak, matching the app's existing UI language) — no attempt at exact Firebase SDK error-string parity.
- Seed data resets every time the mock store's module is freshly loaded (dev server restart or full page reload) — it is never persisted.
- Follow the existing codebase conventions: `import React from "react"` in component/context files, no `import React` in test files, no PropTypes on new code, Vitest + RTL test style matching `Button.test.jsx`/`CatalogContext.test.jsx`.
- `npm run lint`, `npm run build`, and `npm run test` must all pass at the end.

---

### Task 1: `firebase.js` lazy singleton

**Files:**

- Modify: `src/firebase.js`
- Test: `src/firebase.test.js` (new)

**Interfaces:**

- Produces: `getFirebaseAuth(): Auth` and `getFirebaseDb(): Firestore`, both lazily initializing on first call and returning the same cached instance thereafter. Replaces the previous `auth`/`db` named exports entirely — every later task's `*.real.js` file calls these two functions instead.

- [ ] **Step 1: Write the failing tests**

Create `src/firebase.test.js`:

```js
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("firebase/app", () => ({ initializeApp: vi.fn(() => ({})) }));
vi.mock("firebase/auth", () => ({ getAuth: vi.fn(() => ({})) }));
vi.mock("firebase/firestore", () => ({
  initializeFirestore: vi.fn(() => ({})),
  persistentLocalCache: vi.fn(() => ({})),
  persistentMultipleTabManager: vi.fn(() => ({})),
}));

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
});

describe("firebase.js lazy initialization", () => {
  it("does not initialize Firebase at import time", async () => {
    const { initializeApp } = await import("firebase/app");
    await import("./firebase");
    expect(initializeApp).not.toHaveBeenCalled();
  });

  it("initializes Firebase exactly once even when accessors are called multiple times", async () => {
    const { initializeApp } = await import("firebase/app");
    const { getAuth } = await import("firebase/auth");
    const { initializeFirestore } = await import("firebase/firestore");
    const { getFirebaseAuth, getFirebaseDb } = await import("./firebase");

    getFirebaseAuth();
    getFirebaseDb();
    getFirebaseAuth();

    expect(initializeApp).toHaveBeenCalledTimes(1);
    expect(getAuth).toHaveBeenCalledTimes(1);
    expect(initializeFirestore).toHaveBeenCalledTimes(1);
  });

  it("returns the same auth and db instances on repeated calls", async () => {
    const { getFirebaseAuth, getFirebaseDb } = await import("./firebase");

    const authA = getFirebaseAuth();
    const authB = getFirebaseAuth();
    const dbA = getFirebaseDb();
    const dbB = getFirebaseDb();

    expect(authA).toBe(authB);
    expect(dbA).toBe(dbB);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/firebase.test.js`
Expected: FAIL — `getFirebaseAuth`/`getFirebaseDb` are not exported yet (current `firebase.js` only exports `auth`/`db`).

- [ ] **Step 3: Rewrite `src/firebase.js`**

```js
import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from "firebase/firestore";

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

let cached = null;

function ensureFirebase() {
  if (!cached) {
    const app = initializeApp(firebaseConfig);
    cached = {
      auth: getAuth(app),
      db: initializeFirestore(app, {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      }),
    };
  }
  return cached;
}

export function getFirebaseAuth() {
  return ensureFirebase().auth;
}

export function getFirebaseDb() {
  return ensureFirebase().db;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/firebase.test.js`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add src/firebase.js src/firebase.test.js
git commit -m "Make firebase.js lazily initialize Firebase"
```

---

### Task 2: `mockStore.js` — shared in-memory fake database

**Files:**

- Create: `src/services/mockStore.js`
- Test: `src/services/mockStore.test.js`

**Interfaces:**

- Produces (used by Tasks 3-5's `*.mock.js` files):
  - Auth: `resetStore()`, `getCurrentUser()`, `subscribeToAuthState(onChange): unsubscribe`, `loginWithCredentials(email, password): {uid, email}` (throws on failure), `signupWithCredentials(email, password): {uid, email}` (throws if email taken), `logoutCurrentUser()`, `upsertUser(uid, email)`, `getUser(uid): {email} | null`, `findUserByEmail(email): {uid, email} | null`.
  - Lists/items: `subscribeToLists(uid, onNext): unsubscribe`, `createList(uid, ownerEmail, name)`, `updateListName(listId, name)`, `hasItems(listId): boolean`, `deleteList(listId)`, `subscribeToItems(listId, onNext): unsubscribe`, `createItem(listId, text)`, `updateItem(listId, itemId, fields)`, `deleteItem(listId, itemId)`, `shareList(listId, inviteeUid, inviteeEmail)`, `removeShare(listId, uid)`.
  - Catalog: `subscribeToCatalog(onNext): unsubscribe`, `saveToCatalog(text, category)`.
- All `subscribeTo*` functions invoke `onNext` immediately with the current filtered snapshot (matching `onSnapshot`'s "fires once immediately" behavior), and again on every subsequent mutation.

- [ ] **Step 1: Write the failing tests**

Create `src/services/mockStore.test.js`:

```js
import { beforeEach, describe, expect, it } from "vitest";
import * as store from "./mockStore";

beforeEach(() => {
  store.resetStore();
});

describe("mockStore seed data", () => {
  it("seeds two fake user accounts with findable credentials", () => {
    expect(store.findUserByEmail("alice@example.com")).toEqual({
      uid: expect.any(String),
      email: "alice@example.com",
    });
    expect(store.findUserByEmail("bob@example.com")).toEqual({
      uid: expect.any(String),
      email: "bob@example.com",
    });
  });

  it("returns null from findUserByEmail for an unknown email", () => {
    expect(store.findUserByEmail("nobody@example.com")).toBeNull();
  });

  it("seeds a shared list visible to both seeded users", () => {
    const alice = store.findUserByEmail("alice@example.com");
    const bob = store.findUserByEmail("bob@example.com");

    let aliceLists;
    store.subscribeToLists(alice.uid, (data) => {
      aliceLists = data;
    });
    let bobLists;
    store.subscribeToLists(bob.uid, (data) => {
      bobLists = data;
    });

    const sharedListId = Object.keys(aliceLists).find(
      (id) => aliceLists[id].listName === "Nákup",
    );
    expect(sharedListId).toBeDefined();
    expect(bobLists[sharedListId]).toBeDefined();
    expect(bobLists[sharedListId].listName).toBe("Nákup");
  });

  it("seeds a private list visible only to its owner", () => {
    const alice = store.findUserByEmail("alice@example.com");
    const bob = store.findUserByEmail("bob@example.com");

    let aliceLists;
    store.subscribeToLists(alice.uid, (data) => {
      aliceLists = data;
    });
    let bobLists;
    store.subscribeToLists(bob.uid, (data) => {
      bobLists = data;
    });

    const drogeriaId = Object.keys(bobLists).find(
      (id) => bobLists[id].listName === "Drogéria",
    );
    expect(drogeriaId).toBeDefined();
    expect(aliceLists[drogeriaId]).toBeUndefined();
  });

  it("seeds catalog items", () => {
    let catalogItems;
    store.subscribeToCatalog((data) => {
      catalogItems = data;
    });
    expect(catalogItems.length).toBeGreaterThan(0);
    expect(catalogItems.some((item) => item.text === "Mlieko")).toBe(true);
  });
});

describe("mockStore auth", () => {
  it("logs in with a seeded account's correct credentials", () => {
    const user = store.loginWithCredentials("alice@example.com", "Alice1234");
    expect(user.email).toBe("alice@example.com");
    expect(store.getCurrentUser()).toEqual(user);
  });

  it("rejects an incorrect password", () => {
    expect(() =>
      store.loginWithCredentials("alice@example.com", "wrong-password"),
    ).toThrow();
  });

  it("rejects an unknown email", () => {
    expect(() =>
      store.loginWithCredentials("nobody@example.com", "whatever"),
    ).toThrow();
  });

  it("signs up a brand new account and logs in as it", () => {
    const user = store.signupWithCredentials("carol@example.com", "Carol123");
    expect(user.email).toBe("carol@example.com");
    expect(store.getCurrentUser()).toEqual(user);
    expect(store.findUserByEmail("carol@example.com")).toEqual(user);
  });

  it("rejects signing up with an already-registered email", () => {
    expect(() =>
      store.signupWithCredentials("alice@example.com", "whatever1"),
    ).toThrow();
  });

  it("logs out, clearing the current user", () => {
    store.loginWithCredentials("alice@example.com", "Alice1234");
    store.logoutCurrentUser();
    expect(store.getCurrentUser()).toBeNull();
  });

  it("notifies subscribeToAuthState subscribers on login and logout", () => {
    const seen = [];
    store.subscribeToAuthState((user) => seen.push(user));
    store.loginWithCredentials("alice@example.com", "Alice1234");
    store.logoutCurrentUser();

    expect(seen).toHaveLength(3);
    expect(seen[0]).toBeNull();
    expect(seen[1]?.email).toBe("alice@example.com");
    expect(seen[2]).toBeNull();
  });
});

describe("mockStore lists and items", () => {
  it("creates a new list owned by the given user", () => {
    const alice = store.findUserByEmail("alice@example.com");
    let aliceLists;
    store.subscribeToLists(alice.uid, (data) => {
      aliceLists = data;
    });

    store.createList(alice.uid, alice.email, "Nový zoznam");

    const created = Object.values(aliceLists).find(
      (l) => l.listName === "Nový zoznam",
    );
    expect(created).toBeDefined();
    expect(created.members).toEqual([alice.uid]);
  });

  it("hasItems reflects whether a list currently has items", () => {
    const alice = store.findUserByEmail("alice@example.com");
    let aliceLists;
    store.subscribeToLists(alice.uid, (data) => {
      aliceLists = data;
    });
    const nakupId = Object.keys(aliceLists).find(
      (id) => aliceLists[id].listName === "Nákup",
    );
    expect(store.hasItems(nakupId)).toBe(true);

    store.createList(alice.uid, alice.email, "Prázdny zoznam");
    const emptyId = Object.keys(aliceLists).find(
      (id) => aliceLists[id].listName === "Prázdny zoznam",
    );
    expect(store.hasItems(emptyId)).toBe(false);
  });

  it("creates, updates, and deletes items on a list, in createdAt order", () => {
    const alice = store.findUserByEmail("alice@example.com");
    let aliceLists;
    store.subscribeToLists(alice.uid, (data) => {
      aliceLists = data;
    });
    store.createList(alice.uid, alice.email, "Testovací zoznam");
    const listId = Object.keys(aliceLists).find(
      (id) => aliceLists[id].listName === "Testovací zoznam",
    );

    let items;
    store.subscribeToItems(listId, (data) => {
      items = data;
    });

    store.createItem(listId, "Prvá položka");
    store.createItem(listId, "Druhá položka");

    const orderedTexts = Object.values(items).map((i) => i.listItemText);
    expect(orderedTexts).toEqual(["Prvá položka", "Druhá položka"]);

    const [firstItemId] = Object.keys(items);
    store.updateItem(listId, firstItemId, { listItemDone: true });
    expect(items[firstItemId].listItemDone).toBe(true);

    store.deleteItem(listId, firstItemId);
    expect(items[firstItemId]).toBeUndefined();
  });

  it("deletes a list", () => {
    const alice = store.findUserByEmail("alice@example.com");
    let aliceLists;
    store.subscribeToLists(alice.uid, (data) => {
      aliceLists = data;
    });
    store.createList(alice.uid, alice.email, "Na zmazanie");
    const listId = Object.keys(aliceLists).find(
      (id) => aliceLists[id].listName === "Na zmazanie",
    );

    store.deleteList(listId);
    expect(aliceLists[listId]).toBeUndefined();
  });

  it("shares a list with another user and can remove that share", () => {
    const alice = store.findUserByEmail("alice@example.com");
    const bob = store.findUserByEmail("bob@example.com");
    let aliceLists;
    store.subscribeToLists(alice.uid, (data) => {
      aliceLists = data;
    });
    store.createList(alice.uid, alice.email, "Zdieľaný zoznam");
    const listId = Object.keys(aliceLists).find(
      (id) => aliceLists[id].listName === "Zdieľaný zoznam",
    );

    let bobLists;
    store.subscribeToLists(bob.uid, (data) => {
      bobLists = data;
    });
    store.shareList(listId, bob.uid, bob.email);
    expect(bobLists[listId]).toBeDefined();
    expect(bobLists[listId].sharedWith[bob.uid]).toBe(bob.email);

    store.removeShare(listId, bob.uid);
    expect(bobLists[listId]).toBeUndefined();
  });
});

describe("mockStore catalog", () => {
  it("adds a new catalog item and notifies subscribers", () => {
    let catalogItems;
    store.subscribeToCatalog((data) => {
      catalogItems = data;
    });
    const before = catalogItems.length;

    store.saveToCatalog("Testovacia položka", "Testovacia kategória");

    expect(catalogItems.length).toBe(before + 1);
    expect(
      catalogItems.some((item) => item.text === "Testovacia položka"),
    ).toBe(true);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/services/mockStore.test.js`
Expected: FAIL — `./mockStore` doesn't exist yet.

- [ ] **Step 3: Create `src/services/mockStore.js`**

```js
let usersById;
let credentialsByEmail;
let listsById;
let itemsByListId;
let catalogItems;
let currentUser;
let idCounter;
let clock;
let listsTopic;
let itemsTopics;
let catalogTopic;
let authTopic;

function nextId() {
  idCounter += 1;
  return `mock-${idCounter}`;
}

function nextCreatedAt() {
  clock += 1;
  return clock;
}

function createTopic() {
  const subscribers = new Set();
  return {
    subscribe(callback) {
      subscribers.add(callback);
      callback();
      return () => subscribers.delete(callback);
    },
    publish() {
      subscribers.forEach((callback) => callback());
    },
  };
}

function getItemsTopic(listId) {
  if (!itemsTopics.has(listId)) {
    itemsTopics.set(listId, createTopic());
  }
  return itemsTopics.get(listId);
}

function seed() {
  const aliceUid = "mock-alice";
  const bobUid = "mock-bob";
  usersById.set(aliceUid, { email: "alice@example.com" });
  usersById.set(bobUid, { email: "bob@example.com" });
  credentialsByEmail.set("alice@example.com", {
    uid: aliceUid,
    password: "Alice1234",
  });
  credentialsByEmail.set("bob@example.com", {
    uid: bobUid,
    password: "Bob12345",
  });

  const nakupId = nextId();
  listsById.set(nakupId, {
    listName: "Nákup",
    ownerId: aliceUid,
    ownerEmail: "alice@example.com",
    members: [aliceUid, bobUid],
    sharedWith: { [bobUid]: "bob@example.com" },
    createdAt: nextCreatedAt(),
  });
  const nakupItems = new Map();
  nakupItems.set(nextId(), {
    listItemText: "Mlieko",
    listItemDone: true,
    createdAt: nextCreatedAt(),
  });
  nakupItems.set(nextId(), {
    listItemText: "Chlieb",
    listItemDone: false,
    createdAt: nextCreatedAt(),
  });
  nakupItems.set(nextId(), {
    listItemText: "Vajcia",
    listItemDone: false,
    createdAt: nextCreatedAt(),
  });
  itemsByListId.set(nakupId, nakupItems);

  const drogeriaId = nextId();
  listsById.set(drogeriaId, {
    listName: "Drogéria",
    ownerId: bobUid,
    ownerEmail: "bob@example.com",
    members: [bobUid],
    sharedWith: {},
    createdAt: nextCreatedAt(),
  });
  const drogeriaItems = new Map();
  drogeriaItems.set(nextId(), {
    listItemText: "Zubná pasta",
    listItemDone: false,
    createdAt: nextCreatedAt(),
  });
  drogeriaItems.set(nextId(), {
    listItemText: "Šampón",
    listItemDone: false,
    createdAt: nextCreatedAt(),
  });
  itemsByListId.set(drogeriaId, drogeriaItems);

  [
    ["Mlieko", "Mliečne"],
    ["Chlieb", "Pekáreň"],
    ["Maslo", "Mliečne"],
    ["Zubná pasta", "Drogéria"],
  ].forEach(([text, category]) => {
    catalogItems.set(nextId(), { text, category, createdAt: nextCreatedAt() });
  });
}

export function resetStore() {
  usersById = new Map();
  credentialsByEmail = new Map();
  listsById = new Map();
  itemsByListId = new Map();
  catalogItems = new Map();
  currentUser = null;
  idCounter = 0;
  clock = 0;
  listsTopic = createTopic();
  itemsTopics = new Map();
  catalogTopic = createTopic();
  authTopic = createTopic();

  seed();
}

resetStore();

// ---- Auth ----

export function getCurrentUser() {
  return currentUser;
}

export function subscribeToAuthState(onChange) {
  return authTopic.subscribe(() => onChange(currentUser));
}

export function loginWithCredentials(email, password) {
  const entry = credentialsByEmail.get(email);
  if (!entry || entry.password !== password) {
    throw new Error("Nesprávny e-mail alebo heslo.");
  }
  currentUser = { uid: entry.uid, email };
  authTopic.publish();
  return currentUser;
}

export function signupWithCredentials(email, password) {
  if (credentialsByEmail.has(email)) {
    throw new Error("Tento e-mail je už zaregistrovaný.");
  }
  const uid = nextId();
  credentialsByEmail.set(email, { uid, password });
  usersById.set(uid, { email });
  currentUser = { uid, email };
  authTopic.publish();
  return currentUser;
}

export function logoutCurrentUser() {
  currentUser = null;
  authTopic.publish();
}

export function upsertUser(uid, email) {
  usersById.set(uid, { email });
}

export function getUser(uid) {
  return usersById.get(uid) ?? null;
}

export function findUserByEmail(email) {
  const entry = credentialsByEmail.get(email);
  if (!entry) return null;
  return { uid: entry.uid, email };
}

// ---- Lists ----

export function subscribeToLists(uid, onNext) {
  return listsTopic.subscribe(() => {
    const data = {};
    listsById.forEach((listData, id) => {
      if (listData.members.includes(uid)) {
        data[id] = listData;
      }
    });
    onNext(data);
  });
}

export function createList(uid, ownerEmail, name) {
  const id = nextId();
  listsById.set(id, {
    listName: name,
    ownerId: uid,
    ownerEmail,
    members: [uid],
    sharedWith: {},
    createdAt: nextCreatedAt(),
  });
  itemsByListId.set(id, new Map());
  listsTopic.publish();
}

export function updateListName(listId, name) {
  listsById.set(listId, { ...listsById.get(listId), listName: name });
  listsTopic.publish();
}

export function hasItems(listId) {
  const items = itemsByListId.get(listId);
  return !!items && items.size > 0;
}

export function deleteList(listId) {
  listsById.delete(listId);
  itemsByListId.delete(listId);
  itemsTopics.delete(listId);
  listsTopic.publish();
}

export function shareList(listId, inviteeUid, inviteeEmail) {
  const list = listsById.get(listId);
  listsById.set(listId, {
    ...list,
    members: [...new Set([...list.members, inviteeUid])],
    sharedWith: { ...list.sharedWith, [inviteeUid]: inviteeEmail },
  });
  listsTopic.publish();
}

export function removeShare(listId, uid) {
  const list = listsById.get(listId);
  const sharedWith = { ...list.sharedWith };
  delete sharedWith[uid];
  listsById.set(listId, {
    ...list,
    members: list.members.filter((memberUid) => memberUid !== uid),
    sharedWith,
  });
  listsTopic.publish();
}

// ---- Items ----

export function subscribeToItems(listId, onNext) {
  return getItemsTopic(listId).subscribe(() => {
    const items = itemsByListId.get(listId) ?? new Map();
    const data = {};
    [...items.entries()]
      .sort((a, b) => a[1].createdAt - b[1].createdAt)
      .forEach(([id, item]) => {
        data[id] = item;
      });
    onNext(data);
  });
}

export function createItem(listId, text) {
  itemsByListId.get(listId).set(nextId(), {
    listItemText: text,
    listItemDone: false,
    createdAt: nextCreatedAt(),
  });
  getItemsTopic(listId).publish();
}

export function updateItem(listId, itemId, fields) {
  const items = itemsByListId.get(listId);
  items.set(itemId, { ...items.get(itemId), ...fields });
  getItemsTopic(listId).publish();
}

export function deleteItem(listId, itemId) {
  itemsByListId.get(listId).delete(itemId);
  getItemsTopic(listId).publish();
}

// ---- Catalog ----

export function subscribeToCatalog(onNext) {
  return catalogTopic.subscribe(() => {
    onNext([...catalogItems.entries()].map(([id, item]) => ({ id, ...item })));
  });
}

export function saveToCatalog(text, category) {
  catalogItems.set(nextId(), { text, category, createdAt: nextCreatedAt() });
  catalogTopic.publish();
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/services/mockStore.test.js`
Expected: PASS (16 tests).

- [ ] **Step 5: Commit**

```bash
git add src/services/mockStore.js src/services/mockStore.test.js
git commit -m "Add mockStore: shared in-memory fake database with seed data"
```

---

### Task 3: Auth service (`auth.js` / `auth.real.js` / `auth.mock.js`)

**Files:**

- Create: `src/services/auth.real.js`
- Create: `src/services/auth.mock.js`
- Create: `src/services/auth.js`

**Interfaces:**

- Consumes: `getFirebaseAuth`, `getFirebaseDb` (Task 1); `mockStore`'s auth functions (Task 2).
- Produces (used by Task 6): `subscribeToAuthState(onUserChanged): unsubscribe`, `login(email, password): Promise<{uid, email}>`, `signup(email, password): Promise<{uid, email}>`, `logout(): Promise<void>`, `resetPassword(email): Promise<void>`, `upsertUserProfile(uid, email): Promise<void>`.

No dedicated test file for this task — `auth.mock.js` is a thin pass-through over already-tested `mockStore` functions, and `auth.real.js` has no test-coverage precedent (mirrors `AuthContext.jsx`, which has none today). Both are verified via Task 6's full-suite/lint/build check and the manual smoke test in Task 9.

- [ ] **Step 1: Create `src/services/auth.real.js`**

```js
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
} from "firebase/auth";
import { doc, setDoc } from "firebase/firestore";
import { getFirebaseAuth, getFirebaseDb } from "../firebase";

export function subscribeToAuthState(onUserChanged) {
  return onAuthStateChanged(getFirebaseAuth(), (firebaseUser) => {
    onUserChanged(
      firebaseUser
        ? { uid: firebaseUser.uid, email: firebaseUser.email }
        : null,
    );
  });
}

export async function login(email, password) {
  const credential = await signInWithEmailAndPassword(
    getFirebaseAuth(),
    email,
    password,
  );
  return { uid: credential.user.uid, email: credential.user.email };
}

export async function signup(email, password) {
  const credential = await createUserWithEmailAndPassword(
    getFirebaseAuth(),
    email,
    password,
  );
  return { uid: credential.user.uid, email: credential.user.email };
}

export async function logout() {
  await signOut(getFirebaseAuth());
}

export async function resetPassword(email) {
  await sendPasswordResetEmail(getFirebaseAuth(), email);
}

export async function upsertUserProfile(uid, email) {
  await setDoc(doc(getFirebaseDb(), "users", uid), { email }, { merge: true });
}
```

- [ ] **Step 2: Create `src/services/auth.mock.js`**

```js
import {
  loginWithCredentials,
  logoutCurrentUser,
  signupWithCredentials,
  subscribeToAuthState as storeSubscribeToAuthState,
  upsertUser,
} from "./mockStore";

export function subscribeToAuthState(onUserChanged) {
  return storeSubscribeToAuthState(onUserChanged);
}

export async function login(email, password) {
  return loginWithCredentials(email, password);
}

export async function signup(email, password) {
  return signupWithCredentials(email, password);
}

export async function logout() {
  logoutCurrentUser();
}

export async function resetPassword() {
  // No-op: simulates a successful "password reset email sent" confirmation.
}

export async function upsertUserProfile(uid, email) {
  upsertUser(uid, email);
}
```

- [ ] **Step 3: Create `src/services/auth.js`**

```js
import * as real from "./auth.real";
import * as mock from "./auth.mock";

const impl = import.meta.env.MODE === "mock" ? mock : real;

export const {
  subscribeToAuthState,
  login,
  signup,
  logout,
  resetPassword,
  upsertUserProfile,
} = impl;
```

- [ ] **Step 4: Run the full test suite**

Run: `npm run test`
Expected: all existing tests still PASS (these are new files, nothing consumes them yet).

- [ ] **Step 5: Commit**

```bash
git add src/services/auth.real.js src/services/auth.mock.js src/services/auth.js
git commit -m "Add auth service (real + mock)"
```

---

### Task 4: Lists/items/sharing service (`lists.js` / `lists.real.js` / `lists.mock.js`)

**Files:**

- Create: `src/services/lists.real.js`
- Create: `src/services/lists.mock.js`
- Create: `src/services/lists.js`

**Interfaces:**

- Consumes: `getFirebaseDb` (Task 1); `mockStore`'s lists/items functions (Task 2).
- Produces (used by Task 7): `subscribeToLists(uid, onNext, onError): unsubscribe`, `subscribeToItems(listId, onNext, onError): unsubscribe`, `createList(uid, ownerEmail, name): Promise<void>`, `updateList(listId, name): Promise<void>`, `hasItems(listId): Promise<boolean>`, `deleteList(listId): Promise<void>`, `createItem(listId, text): Promise<void>`, `updateItem(listId, itemId, fields): Promise<void>`, `deleteItem(listId, itemId): Promise<void>`, `findUserByEmail(email): Promise<{uid, email} | null>`, `shareList(listId, inviteeUid, inviteeEmail): Promise<void>`, `removeShare(listId, uid): Promise<void>`.

No dedicated test file — same reasoning as Task 3 (thin wrapper over already-tested `mockStore`; `lists.real.js` mirrors `ListsContext.jsx`'s existing, currently-untested Firebase calls). Note: the real `ownerEmail` backfill-from-`users`-collection logic (for legacy lists created before `ownerEmail` was always stored) is preserved as-is in `lists.real.js` since it's real, already-deployed data; the mock doesn't need an equivalent because every mock-created list (seeded or via `createList`) always has `ownerEmail` set, so that lookup path can never be exercised there.

- [ ] **Step 1: Create `src/services/lists.real.js`**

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
} from "firebase/firestore";
import { getFirebaseDb } from "../firebase";

export function subscribeToLists(uid, onNext, onError) {
  const db = getFirebaseDb();
  const listsQuery = query(
    collection(db, "lists"),
    where("members", "array-contains", uid),
  );

  return onSnapshot(
    listsQuery,
    async (snapshot) => {
      const data = {};
      const ownerIdsToFetch = new Set();
      snapshot.forEach((d) => {
        const listData = d.data();
        data[d.id] = listData;
        if (listData.ownerId !== uid && !listData.ownerEmail) {
          ownerIdsToFetch.add(listData.ownerId);
        }
      });
      if (ownerIdsToFetch.size > 0) {
        await Promise.all(
          [...ownerIdsToFetch].map(async (ownerId) => {
            const userDoc = await getDoc(doc(db, "users", ownerId));
            if (userDoc.exists()) {
              Object.entries(data).forEach(([id, listData]) => {
                if (listData.ownerId === ownerId) {
                  data[id] = { ...listData, ownerEmail: userDoc.data().email };
                }
              });
            }
          }),
        );
      }
      onNext(data);
    },
    onError,
  );
}

export function subscribeToItems(listId, onNext, onError) {
  const db = getFirebaseDb();
  const itemsQuery = query(
    collection(db, "lists", listId, "items"),
    orderBy("createdAt"),
  );

  return onSnapshot(
    itemsQuery,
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

export async function createList(uid, ownerEmail, name) {
  const db = getFirebaseDb();
  await addDoc(collection(db, "lists"), {
    listName: name,
    ownerId: uid,
    ownerEmail,
    members: [uid],
    sharedWith: {},
    createdAt: serverTimestamp(),
  });
}

export async function updateList(listId, name) {
  await updateDoc(doc(getFirebaseDb(), "lists", listId), { listName: name });
}

export async function hasItems(listId) {
  const itemsSnap = await getDocs(
    collection(getFirebaseDb(), "lists", listId, "items"),
  );
  return !itemsSnap.empty;
}

export async function deleteList(listId) {
  await deleteDoc(doc(getFirebaseDb(), "lists", listId));
}

export async function createItem(listId, text) {
  await addDoc(collection(getFirebaseDb(), "lists", listId, "items"), {
    listItemText: text,
    listItemDone: false,
    createdAt: serverTimestamp(),
  });
}

export async function updateItem(listId, itemId, fields) {
  await updateDoc(
    doc(getFirebaseDb(), "lists", listId, "items", itemId),
    fields,
  );
}

export async function deleteItem(listId, itemId) {
  await deleteDoc(doc(getFirebaseDb(), "lists", listId, "items", itemId));
}

export async function findUserByEmail(email) {
  const usersQuery = query(
    collection(getFirebaseDb(), "users"),
    where("email", "==", email),
    limit(1),
  );
  const snapshot = await getDocs(usersQuery);
  if (snapshot.empty) return null;
  const userDoc = snapshot.docs[0];
  return { uid: userDoc.id, email: userDoc.data().email };
}

export async function shareList(listId, inviteeUid, inviteeEmail) {
  await updateDoc(doc(getFirebaseDb(), "lists", listId), {
    [`sharedWith.${inviteeUid}`]: inviteeEmail,
    members: arrayUnion(inviteeUid),
  });
}

export async function removeShare(listId, uid) {
  await updateDoc(doc(getFirebaseDb(), "lists", listId), {
    [`sharedWith.${uid}`]: deleteField(),
    members: arrayRemove(uid),
  });
}
```

- [ ] **Step 2: Create `src/services/lists.mock.js`**

```js
import * as store from "./mockStore";

export function subscribeToLists(uid, onNext) {
  return store.subscribeToLists(uid, onNext);
}

export function subscribeToItems(listId, onNext) {
  return store.subscribeToItems(listId, onNext);
}

export async function createList(uid, ownerEmail, name) {
  store.createList(uid, ownerEmail, name);
}

export async function updateList(listId, name) {
  store.updateListName(listId, name);
}

export async function hasItems(listId) {
  return store.hasItems(listId);
}

export async function deleteList(listId) {
  store.deleteList(listId);
}

export async function createItem(listId, text) {
  store.createItem(listId, text);
}

export async function updateItem(listId, itemId, fields) {
  store.updateItem(listId, itemId, fields);
}

export async function deleteItem(listId, itemId) {
  store.deleteItem(listId, itemId);
}

export async function findUserByEmail(email) {
  return store.findUserByEmail(email);
}

export async function shareList(listId, inviteeUid, inviteeEmail) {
  store.shareList(listId, inviteeUid, inviteeEmail);
}

export async function removeShare(listId, uid) {
  store.removeShare(listId, uid);
}
```

- [ ] **Step 3: Create `src/services/lists.js`**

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
  findUserByEmail,
  shareList,
  removeShare,
} = impl;
```

- [ ] **Step 4: Run the full test suite**

Run: `npm run test`
Expected: all existing tests still PASS.

- [ ] **Step 5: Commit**

```bash
git add src/services/lists.real.js src/services/lists.mock.js src/services/lists.js
git commit -m "Add lists/items/sharing service (real + mock)"
```

---

### Task 5: Catalog service (`catalog.js` / `catalog.real.js` / `catalog.mock.js`)

**Files:**

- Create: `src/services/catalog.real.js`
- Create: `src/services/catalog.mock.js`
- Create: `src/services/catalog.js`

**Interfaces:**

- Consumes: `getFirebaseDb` (Task 1); `mockStore`'s catalog functions (Task 2).
- Produces (used by Task 8): `subscribeToCatalog(onNext, onError): unsubscribe`, `saveToCatalog(text, category): Promise<void>`.

No dedicated test file — same reasoning as Tasks 3-4. `CatalogContext.test.jsx` (Task 8) is what verifies this boundary's contract, since `CatalogContext.jsx` is the only context with test coverage.

- [ ] **Step 1: Create `src/services/catalog.real.js`**

```js
import {
  addDoc,
  collection,
  onSnapshot,
  serverTimestamp,
} from "firebase/firestore";
import { getFirebaseDb } from "../firebase";

export function subscribeToCatalog(onNext, onError) {
  return onSnapshot(
    collection(getFirebaseDb(), "catalogItems"),
    (snapshot) => {
      onNext(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })));
    },
    onError,
  );
}

export async function saveToCatalog(text, category) {
  await addDoc(collection(getFirebaseDb(), "catalogItems"), {
    text: text.trim(),
    category: category.trim(),
    createdAt: serverTimestamp(),
  });
}
```

- [ ] **Step 2: Create `src/services/catalog.mock.js`**

```js
import * as store from "./mockStore";

export function subscribeToCatalog(onNext) {
  return store.subscribeToCatalog(onNext);
}

export async function saveToCatalog(text, category) {
  store.saveToCatalog(text.trim(), category.trim());
}
```

- [ ] **Step 3: Create `src/services/catalog.js`**

```js
import * as real from "./catalog.real";
import * as mock from "./catalog.mock";

const impl = import.meta.env.MODE === "mock" ? mock : real;

export const { subscribeToCatalog, saveToCatalog } = impl;
```

- [ ] **Step 4: Run the full test suite**

Run: `npm run test`
Expected: all existing tests still PASS.

- [ ] **Step 5: Commit**

```bash
git add src/services/catalog.real.js src/services/catalog.mock.js src/services/catalog.js
git commit -m "Add catalog service (real + mock)"
```

---

### Task 6: Refactor `AuthContext.jsx` to use the auth service

**Files:**

- Modify: `src/contexts/AuthContext.jsx`

**Interfaces:**

- Consumes: `subscribeToAuthState`, `login`, `signup`, `logout`, `resetPassword`, `upsertUserProfile` from `../services/auth` (Task 3).
- Produces: `useAuth()` — same shape as before (`user`, `loading`, `authError`, `passwordResetSent`, `login`, `signup`, `logout`, `resetPassword`, `clearAuthError`). No consumer of `useAuth()` needs to change.

No test file exists for `AuthContext.jsx` today, so there's no RED/GREEN cycle here — verified via the full suite + lint + build (Step 2) and the manual smoke test in Task 9.

- [ ] **Step 1: Rewrite `src/contexts/AuthContext.jsx`**

```jsx
import React, { createContext, useContext, useEffect, useState } from "react";
import {
  login as authLogin,
  logout as authLogout,
  resetPassword as authResetPassword,
  signup as authSignup,
  subscribeToAuthState,
  upsertUserProfile,
} from "../services/auth";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState(null);
  const [passwordResetSent, setPasswordResetSent] = useState(false);

  useEffect(() => {
    const unsubscribe = subscribeToAuthState((currentUser) => {
      setUser(currentUser);
      setLoading(false);
    });
    return unsubscribe;
  }, []);

  const login = async (email, password) => {
    setAuthError(null);
    try {
      const loggedInUser = await authLogin(email, password);
      await upsertUserProfile(loggedInUser.uid, loggedInUser.email);
    } catch (err) {
      setAuthError(err.message);
    }
  };

  const signup = async (email, password) => {
    setAuthError(null);
    try {
      const signedUpUser = await authSignup(email, password);
      await upsertUserProfile(signedUpUser.uid, signedUpUser.email);
    } catch (err) {
      setAuthError(err.message);
    }
  };

  const logout = async () => {
    await authLogout();
  };

  const resetPassword = async (email) => {
    setAuthError(null);
    setPasswordResetSent(false);
    try {
      await authResetPassword(email);
      setPasswordResetSent(true);
    } catch (err) {
      setAuthError(err.message);
    }
  };

  const clearAuthError = () => setAuthError(null);

  const value = {
    user,
    loading,
    authError,
    passwordResetSent,
    login,
    signup,
    logout,
    resetPassword,
    clearAuthError,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return context;
}
```

- [ ] **Step 2: Run the full test suite and lint**

Run: `npm run test && npm run lint`
Expected: all tests PASS, lint reports no new errors.

- [ ] **Step 3: Commit**

```bash
git add src/contexts/AuthContext.jsx
git commit -m "Route AuthContext through the auth service"
```

---

### Task 7: Refactor `ListsContext.jsx` to use the lists service

**Files:**

- Modify: `src/contexts/ListsContext.jsx`

**Interfaces:**

- Consumes: `subscribeToLists`, `subscribeToItems`, `createList`, `updateList`, `hasItems`, `deleteList`, `createItem`, `updateItem`, `deleteItem`, `findUserByEmail`, `shareList`, `removeShare` from `../services/lists` (Task 4).
- Produces: `useLists()` — same shape as before (unchanged: `lists`, `loadingLists`, `currentListId`, `currentListName`, `items`, `loadingItems`, `listsError`, `selectList`, `createList`, `updateList`, `deleteList`, `createItem`, `updateItem`, `deleteItem`, `shareList`, `removeShare`, `clearListsError`). No consumer of `useLists()` needs to change.

No test file exists for `ListsContext.jsx` today — same verification approach as Task 6.

- [ ] **Step 1: Rewrite `src/contexts/ListsContext.jsx`**

```jsx
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  createItem as serviceCreateItem,
  createList as serviceCreateList,
  deleteItem as serviceDeleteItem,
  deleteList as serviceDeleteList,
  findUserByEmail,
  hasItems,
  removeShare as serviceRemoveShare,
  shareList as serviceShareList,
  subscribeToItems,
  subscribeToLists,
  updateItem as serviceUpdateItem,
  updateList as serviceUpdateList,
} from "../services/lists";
import { useAuth } from "./AuthContext";

const ListsContext = createContext(null);

export function ListsProvider({ children }) {
  const { user } = useAuth();
  const [lists, setLists] = useState(null);
  const [loadingLists, setLoadingLists] = useState(false);
  const [currentListId, setCurrentListId] = useState(null);
  const [currentListName, setCurrentListName] = useState(null);
  const [items, setItems] = useState(null);
  const [loadingItems, setLoadingItems] = useState(false);
  const [listsError, setListsError] = useState(null);

  const itemsUnsubRef = useRef(null);

  useEffect(() => {
    if (!user) {
      setLists(null);
      setCurrentListId(null);
      setCurrentListName(null);
      setItems(null);
      return undefined;
    }

    setLoadingLists(true);
    const unsubscribe = subscribeToLists(
      user.uid,
      (data) => {
        setLists(data);
        setLoadingLists(false);
      },
      (err) => {
        setListsError(err.message);
        setLoadingLists(false);
      },
    );

    return () => unsubscribe();
  }, [user]);

  useEffect(() => {
    if (itemsUnsubRef.current) {
      itemsUnsubRef.current();
      itemsUnsubRef.current = null;
    }

    if (!currentListId || !user) {
      setItems(null);
      return undefined;
    }

    setLoadingItems(true);
    const unsubscribe = subscribeToItems(
      currentListId,
      (data) => {
        setItems(data);
        setLoadingItems(false);
      },
      (err) => {
        setListsError(err.message);
        setLoadingItems(false);
      },
    );

    itemsUnsubRef.current = unsubscribe;

    return () => {
      if (itemsUnsubRef.current) {
        itemsUnsubRef.current();
        itemsUnsubRef.current = null;
      }
    };
  }, [currentListId, user]);

  const selectList = useCallback((listId, listName) => {
    setCurrentListId(listId);
    setCurrentListName(listName);
    setListsError(null);
  }, []);

  const createList = async (name) => {
    if (!user) return;
    await serviceCreateList(user.uid, user.email, name);
  };

  const updateList = async (listId, name) => {
    await serviceUpdateList(listId, name);
    if (currentListId === listId) {
      setCurrentListName(name);
    }
  };

  const deleteList = async (listId) => {
    const listHasItems = await hasItems(listId);
    if (listHasItems) {
      const listName = lists?.[listId]?.listName || listId;
      setListsError(
        `Zoznam "${listName}" nie je prázdny. Pred zmazaním zoznamu vymažte položky.`,
      );
      return;
    }

    await serviceDeleteList(listId);

    if (currentListId === listId) {
      setCurrentListId(null);
      setCurrentListName(null);
      setItems(null);
    }
  };

  const createItem = async (text) => {
    if (!currentListId || !user) return;
    await serviceCreateItem(currentListId, text);
  };

  const updateItem = async (itemId, fields) => {
    await serviceUpdateItem(currentListId, itemId, fields);
  };

  const deleteItem = async (itemId) => {
    await serviceDeleteItem(currentListId, itemId);
  };

  const shareList = async (listId, email) => {
    const invitee = await findUserByEmail(email);
    if (!invitee) {
      setListsError("Používateľ s týmto e-mailom neexistuje.");
      return;
    }
    await serviceShareList(listId, invitee.uid, invitee.email);
  };

  const removeShare = async (listId, uid) => {
    await serviceRemoveShare(listId, uid);
  };

  const clearListsError = () => setListsError(null);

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
    createItem,
    updateItem,
    deleteItem,
    shareList,
    removeShare,
    clearListsError,
  };

  return (
    <ListsContext.Provider value={value}>{children}</ListsContext.Provider>
  );
}

export function useLists() {
  const context = useContext(ListsContext);
  if (!context) {
    throw new Error("useLists must be used within ListsProvider");
  }
  return context;
}
```

- [ ] **Step 2: Run the full test suite and lint**

Run: `npm run test && npm run lint`
Expected: all tests PASS, lint reports no new errors.

- [ ] **Step 3: Commit**

```bash
git add src/contexts/ListsContext.jsx
git commit -m "Route ListsContext through the lists service"
```

---

### Task 8: Refactor `CatalogContext.jsx` and its test to use the catalog service

**Files:**

- Modify: `src/contexts/CatalogContext.jsx`
- Modify: `src/contexts/CatalogContext.test.jsx`

**Interfaces:**

- Consumes: `subscribeToCatalog`, `saveToCatalog` from `../services/catalog` (Task 5).
- Produces: `useCatalog()` — unchanged shape (`catalogItems`, `loadingCatalog`, `categories`, `isInCatalog`, `saveToCatalog`, `catalogError`, `clearCatalogError`).

This task keeps the existing test file's behavior identical — it only changes what module is mocked, not what's asserted.

- [ ] **Step 1: Rewrite `src/contexts/CatalogContext.test.jsx`**

```jsx
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { saveToCatalog, subscribeToCatalog } from "../services/catalog";
import { CatalogProvider, useCatalog } from "./CatalogContext";

vi.mock("./AuthContext", () => ({
  useAuth: () => ({ user: { uid: "test-uid" } }),
}));
vi.mock("../services/catalog", () => ({
  subscribeToCatalog: vi.fn(),
  saveToCatalog: vi.fn(),
}));

let latestOnNext;

beforeEach(() => {
  latestOnNext = null;
  subscribeToCatalog.mockReset();
  subscribeToCatalog.mockImplementation((onNext) => {
    latestOnNext = onNext;
    return () => {};
  });
  saveToCatalog.mockReset();
});

function emitCatalog(items) {
  act(() => {
    latestOnNext(items);
  });
}

function IsInCatalogProbe({ text }) {
  const { isInCatalog } = useCatalog();
  return <span data-testid="result">{String(isInCatalog(text))}</span>;
}

function renderIsInCatalog(text) {
  render(
    <CatalogProvider>
      <IsInCatalogProbe text={text} />
    </CatalogProvider>,
  );
  emitCatalog([
    { id: "1", text: "Mlieko", category: "Mliečne" },
    { id: "2", text: "Chlieb", category: "Pekáreň" },
  ]);
}

describe("CatalogContext isInCatalog", () => {
  it("returns true for an exact match", () => {
    renderIsInCatalog("Mlieko");
    expect(screen.getByTestId("result")).toHaveTextContent("true");
  });

  it("returns true for a case-insensitive match", () => {
    renderIsInCatalog("mlieko");
    expect(screen.getByTestId("result")).toHaveTextContent("true");
  });

  it("returns true for a whitespace-trimmed match", () => {
    renderIsInCatalog("  Mlieko  ");
    expect(screen.getByTestId("result")).toHaveTextContent("true");
  });

  it("returns false when there is no match", () => {
    renderIsInCatalog("Maslo");
    expect(screen.getByTestId("result")).toHaveTextContent("false");
  });
});

function SaveProbe() {
  const { saveToCatalog: contextSaveToCatalog, catalogError } = useCatalog();
  const [result, setResult] = useState(null);
  return (
    <div>
      <button
        type="button"
        onClick={async () => {
          const success = await contextSaveToCatalog("Maslo", "Mliečne");
          setResult(success);
        }}
      >
        save
      </button>
      <span data-testid="result">{String(result)}</span>
      <span data-testid="error">{catalogError ?? ""}</span>
    </div>
  );
}

describe("CatalogContext saveToCatalog", () => {
  it("adds the item and returns true on success", async () => {
    saveToCatalog.mockResolvedValueOnce();
    render(
      <CatalogProvider>
        <SaveProbe />
      </CatalogProvider>,
    );

    await userEvent.click(screen.getByText("save"));

    expect(screen.getByTestId("result")).toHaveTextContent("true");
    expect(screen.getByTestId("error")).toHaveTextContent("");
  });

  it("returns false and surfaces the error message on failure", async () => {
    saveToCatalog.mockRejectedValueOnce(new Error("network down"));
    render(
      <CatalogProvider>
        <SaveProbe />
      </CatalogProvider>,
    );

    await userEvent.click(screen.getByText("save"));

    expect(screen.getByTestId("result")).toHaveTextContent("false");
    expect(screen.getByTestId("error")).toHaveTextContent("network down");
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/contexts/CatalogContext.test.jsx`
Expected: FAIL — `CatalogContext.jsx` still imports from `firebase/firestore`/`../firebase`, not `../services/catalog`, so the new mock target has no effect and the old one is gone.

- [ ] **Step 3: Rewrite `src/contexts/CatalogContext.jsx`**

```jsx
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  saveToCatalog as serviceSaveToCatalog,
  subscribeToCatalog,
} from "../services/catalog";
import { useAuth } from "./AuthContext";

const CatalogContext = createContext(null);

export function CatalogProvider({ children }) {
  const { user } = useAuth();
  const [catalogItems, setCatalogItems] = useState([]);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [catalogError, setCatalogError] = useState(null);

  useEffect(() => {
    if (!user) {
      setCatalogItems([]);
      setLoadingCatalog(false);
      return undefined;
    }

    setLoadingCatalog(true);
    const unsubscribe = subscribeToCatalog(
      (data) => {
        setCatalogItems(data);
        setLoadingCatalog(false);
      },
      (err) => {
        setCatalogError(err.message);
        setLoadingCatalog(false);
      },
    );

    return () => unsubscribe();
  }, [user]);

  const categories = useMemo(() => {
    const unique = new Set(catalogItems.map((item) => item.category));
    return [...unique].sort((a, b) => a.localeCompare(b));
  }, [catalogItems]);

  const isInCatalog = useCallback(
    (text) => {
      const normalized = text.trim().toLowerCase();
      return catalogItems.some(
        (item) => item.text.trim().toLowerCase() === normalized,
      );
    },
    [catalogItems],
  );

  const saveToCatalog = async (text, category) => {
    try {
      await serviceSaveToCatalog(text, category);
      setCatalogError(null);
      return true;
    } catch (err) {
      setCatalogError(err.message);
      return false;
    }
  };

  const clearCatalogError = () => setCatalogError(null);

  const value = {
    catalogItems,
    loadingCatalog,
    categories,
    isInCatalog,
    saveToCatalog,
    catalogError,
    clearCatalogError,
  };

  return (
    <CatalogContext.Provider value={value}>{children}</CatalogContext.Provider>
  );
}

export function useCatalog() {
  const context = useContext(CatalogContext);
  if (!context) {
    throw new Error("useCatalog must be used within CatalogProvider");
  }
  return context;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/contexts/CatalogContext.test.jsx`
Expected: PASS (6 tests).

- [ ] **Step 5: Run the full test suite and lint**

Run: `npm run test && npm run lint`
Expected: all tests PASS, lint reports no new errors.

- [ ] **Step 6: Commit**

```bash
git add src/contexts/CatalogContext.jsx src/contexts/CatalogContext.test.jsx
git commit -m "Route CatalogContext through the catalog service"
```

---

### Task 9: `dev:mock` script and end-to-end verification

**Files:**

- Modify: `package.json`

**Interfaces:**

- Produces: `npm run dev:mock`, the feature's user-facing entry point. No further tasks depend on this one.

- [ ] **Step 1: Add the script**

In `package.json`'s `"scripts"` block, add `"dev:mock"` right after `"dev"`:

```json
  "scripts": {
    "dev": "vite",
    "dev:mock": "vite --mode mock",
    "build": "vite build",
    "preview": "vite preview",
    "lint": "eslint ./src",
    "lint:fix": "eslint ./src --fix",
    "format": "prettier --write \"**/*.+(js|jsx|json|css|md)\"",
    "test": "vitest run"
  },
```

- [ ] **Step 2: Run the full test suite, lint, and build**

Run: `npm run test && npm run lint && npm run build`
Expected: all tests PASS, lint reports no new errors, build succeeds (this also confirms `import.meta.env.MODE` is `"production"` during `vite build`, never `"mock"`).

- [ ] **Step 3: Commit**

```bash
git add package.json
git commit -m "Add npm run dev:mock script"
```

- [ ] **Step 4: Manual smoke test — real mode still works**

Run: `npm run dev` (with the real `.env` present)
Expected: app loads and logs in against the real `conakupit-v2` project exactly as before this plan — confirms Tasks 1-8 didn't regress real-mode behavior.

- [ ] **Step 5: Manual smoke test — mock mode works with no `.env`**

Temporarily rename `.env` out of the way (e.g. `mv .env .env.bak`), then run: `npm run dev:mock`

Expected, using the browser at the printed local URL:

1. App loads with no errors about missing Firebase config.
2. Logging in as `alice@example.com` / `Alice1234` works; both "Nákup" (shared) and, after logging out and back in as `bob@example.com` / `Bob12345`, "Drogéria" (private) are visible with their seeded items.
3. Adding, marking done, and deleting items works and updates immediately.
4. The item-catalog save-prompt, "Vybrať z katalógu" browse modal, and autocomplete all work against the seeded catalog items.
5. Sharing/unsharing a list between the two seeded accounts works.
6. Browser devtools' Network tab shows no requests to any `firebaseio.com`/`googleapis.com`/`firestore.googleapis.com` host.

Restore `.env` afterward: `mv .env.bak .env`.
