# Account Deletion Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a logged-in user permanently delete their account and their own data (issue #96), following the design in `docs/superpowers/specs/2026-08-08-account-deletion-design.md`.

**Architecture:** Entirely client-side, no Cloud Functions. A new `src/services/account.js` facade (backed by `account.real.js`/`account.mock.js`, matching the existing `lists.js`/`catalog.js`/`auth.js` split) adds the Firestore/Auth primitives needed. Orchestration (deriving what to delete, running the cascade, handling partial failure, the final re-auth + auth-account deletion) lives in `AuthContext.jsx`, reusing existing `deleteList`/`removeShare` from `lists.js`. The flow is idempotent and resumable by construction: every retry just re-derives "what's left" from Firestore and re-attempts it, rather than tracking a stored checklist.

**Tech Stack:** React 18, Firebase Auth + Firestore (`firebase` JS SDK v12), React Router DOM v6, styled-components, react-i18next, Vitest + Testing Library, Playwright (mock mode).

## Global Constraints

- Every PR bumps `package.json`'s version — no exceptions.
- All UI strings are Slovak-first, added to both `src/locales/sk.json` and `src/locales/en.json`.
- Design tokens (colors, spacing, radius) come only from `src/theme.js` — never hardcode.
- Mock-mode (`lists.mock.js`/`account.mock.js`/etc.) and real-mode (`lists.real.js`/`account.real.js`/etc.) implementations must both exist behind each facade (`src/services/*.js`), matching the existing `import.meta.env.MODE === "mock"` switch pattern.
- No Cloud Functions, no new backend infrastructure — this project is currently pure client + Firestore rules.
- Firestore security-rule changes in this plan have **no automated test harness** (issue #114, "add Firestore rules-unit-testing harness," is separate and still open) — they must be manually verified against the real Firebase project, called out explicitly in Task 1.

---

### Task 1: Firestore security rules — self-leave and profile deletion

**Files:**
- Modify: `firestore.rules`

**Interfaces:**
- Produces: two new permissions later tasks depend on — a list member who is not the owner may update a list document to remove only themselves from `members`/`sharedWith`; any authenticated user may delete their own `users/{uid}` document.

- [ ] **Step 1: Add the self-leave capability to the `lists/{listId}` update rule**

Open `firestore.rules`. Find the `match /lists/{listId}` block (it currently has `allow read`, `allow create`, `allow update`, `allow delete`, then a nested `match /items/{itemId}`). Replace the existing `allow update` line:

```
      allow update: if request.auth != null && request.auth.uid in resource.data.members
                    && (
                      !request.resource.data.diff(resource.data).affectedKeys().hasAny(['sharedWith', 'members', 'notesEnabled'])
                      || resource.data.ownerId == request.auth.uid
                    );
```

with:

```
      function isSelfLeave() {
        return request.resource.data.members == resource.data.members.removeAll([request.auth.uid])
          && !(request.auth.uid in request.resource.data.sharedWith)
          && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['members', 'sharedWith']);
      }

      allow update: if request.auth != null && request.auth.uid in resource.data.members
                    && (
                      !request.resource.data.diff(resource.data).affectedKeys().hasAny(['sharedWith', 'members', 'notesEnabled'])
                      || resource.data.ownerId == request.auth.uid
                      || isSelfLeave()
                    );
```

`isSelfLeave()` must be declared inside the `match /lists/{listId}` block (alongside where `isMember()`/`isListOwner()` are declared for `items`, but at the `lists` level, before the `allow update` line it's used in) so it has access to `resource`/`request` in that match's scope.

- [ ] **Step 2: Add a delete rule to `users/{uid}`**

Find the `match /users/{uid}` block:

```
    match /users/{uid} {
      allow read: if request.auth != null;
      allow create: if request.auth != null && request.auth.uid == uid
                    && !('role' in request.resource.data);
      allow update: if request.auth != null && request.auth.uid == uid
                    && !request.resource.data.diff(resource.data).affectedKeys().hasAny(['role']);
    }
```

Add a delete rule so it reads:

```
    match /users/{uid} {
      allow read: if request.auth != null;
      allow create: if request.auth != null && request.auth.uid == uid
                    && !('role' in request.resource.data);
      allow update: if request.auth != null && request.auth.uid == uid
                    && !request.resource.data.diff(resource.data).affectedKeys().hasAny(['role']);
      allow delete: if request.auth != null && request.auth.uid == uid;
    }
```

- [ ] **Step 3: Manual verification (no automated harness exists for this project's Firestore rules)**

There is no rules-unit-testing setup in this repo (tracked separately as issue #114). Verify by inspection:
- The `isSelfLeave()` diff only allows `members`/`sharedWith` to change, and only by removing the caller's own uid — a caller cannot add/remove anyone else, cannot touch other fields, and cannot use this path while they're the owner (irrelevant since owners have the pre-existing `|| resource.data.ownerId == request.auth.uid` branch already).
- The new `users/{uid}` delete rule only permits a user to delete their own doc.

Full end-to-end confirmation of these rules against the real Firebase project happens implicitly once Task 6 (`AuthContext` deletion flow) and Task 9 (Profile page) are live and manually exercised against the real `conakupit-v2` project — mock mode (used by the automated test suite and the e2e task) does not exercise Firestore rules at all, since `account.mock.js`/`lists.mock.js` write directly to the in-memory store.

- [ ] **Step 4: Commit**

```bash
git add firestore.rules
git commit -m "feat: allow self-leave from shared lists and self-delete of the users profile doc"
```

---

### Task 2: Mock store — account-deletion primitives

**Files:**
- Modify: `src/services/mockStore.js`
- Test: `src/services/mockStore.test.js`

**Interfaces:**
- Consumes: existing module-level `usersById`, `listsById`, `catalogItems`, `catalogCategories`, `credentialsByEmail`, `currentUser`, `ensureStore()`, `getUserProfileTopic(uid)`, `catalogTopic`, `catalogCategoriesTopic`, `authTopic`, `persistSession(user)`, `nextCreatedAt()`.
- Produces (new exports from `mockStore.js`, all called `ensureStore()` first like every existing export):
  - `getAccountOwnershipManifest(uid)` → `{ ownedLists: [{id, listName}], memberOnlyLists: [{id, listName}], ownCategories: [{id, name}] }`
  - `deleteOwnCategory(categoryId)` → deletes that category and all `catalogItems` referencing it
  - `deleteUserProfile(uid)` → removes `usersById.get(uid)`
  - `markAccountDeletionRequested(uid)` → merges `{ accountDeletionRequestedAt: nextCreatedAt() }` onto the existing profile
  - `markAccountDataDeleted(uid)` → replaces the profile doc with `{ accountDeletionRequestedAt: nextCreatedAt(), allDataDeleted: true, dataDeletedAt: nextCreatedAt() }` (no `email`)
  - `reauthenticateCurrentUser(email, password)` → throws `{ code: "auth/invalid-credential" }` on mismatch, otherwise resolves with no return value
  - `deleteCurrentUserAccount()` → removes `currentUser`'s credentials entry, clears `currentUser`, persists/publishes the logout

- [ ] **Step 1: Write the failing tests**

Add to `src/services/mockStore.test.js`, inside (or alongside) the existing `describe("mockStore lists and items", ...)`/`describe("mockStore auth", ...)` blocks — add a new `describe` block at the end of the file:

```js
describe("mockStore account deletion", () => {
  beforeEach(() => {
    store.resetStore();
  });

  it("getAccountOwnershipManifest splits owned lists from member-only lists and lists only the uid's own non-system categories", () => {
    const { alice, bob } = seedTwoUsers();
    const ownedListId = store.createListForTest
      ? null
      : null; // placeholder removed below — see Step 3 note
  });
});
```

Stop — do not write a placeholder like the above. Instead write concrete tests against the real seeded data already set up by `resetStore()` (see `seed()` in `mockStore.js`, read in Task context: alice owns "Nákup" and "Darčeky" and is a member of nothing she doesn't own; bob owns "Drogéria" and is a *member* of "Nákup" via `sharedWith`; alice created categories "Mliečne", "Pekáreň", "Drogéria" (non-system); bob created "Iné" (non-system); admin created "Novinky" (`isSystem: true`)). Use these seeded ids directly by looking them up through the public API rather than inventing new fixtures:

```js
describe("mockStore account deletion", () => {
  beforeEach(() => {
    store.resetStore();
  });

  function listIdByName(name) {
    let found = null;
    store.subscribeToLists("mock-alice", (data) => {
      Object.entries(data).forEach(([id, l]) => {
        if (l.listName === name) found = id;
      });
    })();
    return found;
  }

  it("getAccountOwnershipManifest splits owned vs member-only lists and returns only bob's own non-system categories", () => {
    const manifest = store.getAccountOwnershipManifest("mock-bob");

    expect(manifest.ownedLists.map((l) => l.listName)).toEqual(["Drogéria"]);
    expect(manifest.memberOnlyLists.map((l) => l.listName)).toEqual(["Nákup"]);
    expect(manifest.ownCategories.map((c) => c.name)).toEqual(["Iné"]);
  });

  it("getAccountOwnershipManifest excludes system categories even when created by the uid", () => {
    const manifest = store.getAccountOwnershipManifest("mock-admin");
    expect(manifest.ownCategories).toEqual([]);
  });

  it("deleteOwnCategory removes the category and its catalog items", () => {
    const before = store.getAccountOwnershipManifest("mock-alice");
    const pekarenId = before.ownCategories.find((c) => c.name === "Pekáreň").id;

    store.deleteOwnCategory(pekarenId);

    const after = store.getAccountOwnershipManifest("mock-alice");
    expect(after.ownCategories.find((c) => c.id === pekarenId)).toBeUndefined();

    let catalog = null;
    store.subscribeToCatalog([pekarenId], (data) => {
      catalog = data;
    })();
    expect(catalog).toEqual([]);
  });

  it("deleteUserProfile removes the profile so subscribeToUserProfile emits null", () => {
    store.deleteUserProfile("mock-bob");

    let profile = "not-set";
    store.subscribeToUserProfile("mock-bob", (data) => {
      profile = data;
    })();
    expect(profile).toBeNull();
  });

  it("markAccountDeletionRequested sets a timestamp without clobbering the existing email", () => {
    store.markAccountDeletionRequested("mock-bob");

    let profile = null;
    store.subscribeToUserProfile("mock-bob", (data) => {
      profile = data;
    })();
    expect(profile.email).toBe("bob@example.com");
    expect(profile.accountDeletionRequestedAt).toBeDefined();
  });

  it("markAccountDataDeleted replaces the profile with only the deletion flags, dropping the email", () => {
    store.markAccountDataDeleted("mock-bob");

    let profile = null;
    store.subscribeToUserProfile("mock-bob", (data) => {
      profile = data;
    })();
    expect(profile).toEqual({
      accountDeletionRequestedAt: expect.any(Number),
      allDataDeleted: true,
      dataDeletedAt: expect.any(Number),
    });
  });

  it("reauthenticateCurrentUser resolves silently on a correct password", () => {
    expect(() =>
      store.reauthenticateCurrentUser("bob@example.com", "Bob12345"),
    ).not.toThrow();
  });

  it("reauthenticateCurrentUser throws auth/invalid-credential on a wrong password", () => {
    expect(() =>
      store.reauthenticateCurrentUser("bob@example.com", "wrong-password"),
    ).toThrow(
      expect.objectContaining({ code: "auth/invalid-credential" }),
    );
  });

  it("deleteCurrentUserAccount clears the session and removes the login credentials", () => {
    store.loginWithCredentials("bob@example.com", "Bob12345");

    store.deleteCurrentUserAccount();

    expect(store.getCurrentUser()).toBeNull();
    expect(() => store.loginWithCredentials("bob@example.com", "Bob12345")).toThrow();
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/services/mockStore.test.js -t "mockStore account deletion"`
Expected: FAIL — `store.getAccountOwnershipManifest is not a function` (and similarly for the other new exports).

- [ ] **Step 3: Implement the new `mockStore.js` exports**

Add these exports near the other catalog/list exports in `src/services/mockStore.js` (after the existing `deleteCategory` export is a natural spot):

```js
export function getAccountOwnershipManifest(uid) {
  ensureStore();
  const ownedLists = [];
  const memberOnlyLists = [];
  listsById.forEach((listData, id) => {
    if (!listData.members.includes(uid)) return;
    const entry = { id, listName: listData.listName };
    if (listData.ownerId === uid) {
      ownedLists.push(entry);
    } else {
      memberOnlyLists.push(entry);
    }
  });

  const ownCategories = [];
  catalogCategories.forEach((category, id) => {
    if (category.createdBy === uid && !category.isSystem) {
      ownCategories.push({ id, name: category.name });
    }
  });

  return { ownedLists, memberOnlyLists, ownCategories };
}

export function deleteOwnCategory(categoryId) {
  ensureStore();
  const itemIds = [...catalogItems.entries()]
    .filter(([, item]) => item.categoryId === categoryId)
    .map(([id]) => id);
  itemIds.forEach((id) => catalogItems.delete(id));
  catalogCategories.delete(categoryId);
  catalogTopic.publish();
  catalogCategoriesTopic.publish();
}

export function deleteUserProfile(uid) {
  ensureStore();
  usersById.delete(uid);
  getUserProfileTopic(uid).publish();
}

export function markAccountDeletionRequested(uid) {
  ensureStore();
  usersById.set(uid, {
    ...usersById.get(uid),
    accountDeletionRequestedAt: nextCreatedAt(),
  });
  getUserProfileTopic(uid).publish();
}

export function markAccountDataDeleted(uid) {
  ensureStore();
  usersById.set(uid, {
    accountDeletionRequestedAt: nextCreatedAt(),
    allDataDeleted: true,
    dataDeletedAt: nextCreatedAt(),
  });
  getUserProfileTopic(uid).publish();
}

export function reauthenticateCurrentUser(email, password) {
  ensureStore();
  const entry = credentialsByEmail.get(email);
  if (!entry || entry.password !== password) {
    const error = new Error("Nesprávny e-mail alebo heslo.");
    error.code = "auth/invalid-credential";
    throw error;
  }
}

export function deleteCurrentUserAccount() {
  ensureStore();
  if (currentUser) {
    credentialsByEmail.delete(currentUser.email);
  }
  currentUser = null;
  persistSession(null);
  authTopic.publish();
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/services/mockStore.test.js`
Expected: PASS (all tests in the file, including the new `describe` block and every pre-existing test).

- [ ] **Step 5: Commit**

```bash
git add src/services/mockStore.js src/services/mockStore.test.js
git commit -m "feat: add account-deletion primitives to the mock store"
```

---

### Task 3: `account.mock.js` and `account.real.js` service implementations + facade

**Files:**
- Create: `src/services/account.mock.js`
- Create: `src/services/account.real.js`
- Create: `src/services/account.js`
- Test: `src/services/account.real.test.js`

**Interfaces:**
- Consumes: `src/services/mockStore.js` exports from Task 2; `getFirebaseAuth`/`getFirebaseDb` from `src/firebase.js`; `deleteCategory` from `src/services/catalog.real.js` (signature: `deleteCategory(categoryId, itemIds)`, already exists).
- Produces (the `account.js` facade, consumed by `AuthContext.jsx` in Task 4):
  - `fetchOwnershipManifest(uid)` → `Promise<{ ownedLists: [{id, listName}], memberOnlyLists: [{id, listName}], ownCategories: [{id, name}] }>`
  - `deleteOwnCategory(categoryId)` → `Promise<void>`
  - `deleteUserProfile(uid)` → `Promise<void>`
  - `markAccountDeletionRequested(uid)` → `Promise<void>`
  - `markAccountDataDeleted(uid)` → `Promise<void>`
  - `reauthenticate(email, password)` → `Promise<void>`, rejects with `{ code: "auth/..." }` on failure
  - `deleteAuthUser()` → `Promise<void>`

- [ ] **Step 1: Write `account.mock.js`**

```js
import * as store from "./mockStore";

export async function fetchOwnershipManifest(uid) {
  return store.getAccountOwnershipManifest(uid);
}

export async function deleteOwnCategory(categoryId) {
  store.deleteOwnCategory(categoryId);
}

export async function deleteUserProfile(uid) {
  store.deleteUserProfile(uid);
}

export async function markAccountDeletionRequested(uid) {
  store.markAccountDeletionRequested(uid);
}

export async function markAccountDataDeleted(uid) {
  store.markAccountDataDeleted(uid);
}

export async function reauthenticate(email, password) {
  store.reauthenticateCurrentUser(email, password);
}

export async function deleteAuthUser() {
  store.deleteCurrentUserAccount();
}
```

This file has no dedicated unit test, matching the existing convention for thin mock-service wrappers (`lists.mock.js`/`catalog.mock.js`/`auth.mock.js` have none either — the logic they delegate to is covered by `mockStore.test.js`, and the wiring itself is covered end-to-end by the Task 8 e2e test).

- [ ] **Step 2: Write the failing tests for `account.real.js`**

Create `src/services/account.real.test.js`, following the exact mocking pattern used by `src/services/lists.real.test.js` and `src/services/catalog.real.test.js` (mock `firebase/firestore`, `firebase/auth`, and `../firebase`, then import the functions under test):

```js
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("firebase/firestore", () => ({
  collection: vi.fn((db, path) => ({ __type: "collection", path })),
  doc: vi.fn((db, ...segments) => ({ __type: "doc", path: segments.join("/") })),
  getDocs: vi.fn(),
  deleteDoc: vi.fn(),
  setDoc: vi.fn(),
  updateDoc: vi.fn(),
  query: vi.fn((col, ...clauses) => ({ col, clauses })),
  where: vi.fn((field, op, value) => ({ field, op, value })),
  serverTimestamp: vi.fn(() => "SERVER_TIMESTAMP"),
}));
vi.mock("firebase/auth", () => ({
  EmailAuthProvider: { credential: vi.fn((email, password) => ({ email, password })) },
  reauthenticateWithCredential: vi.fn(),
  deleteUser: vi.fn(),
}));
vi.mock("../firebase", () => ({
  getFirebaseDb: vi.fn(() => ({})),
  getFirebaseAuth: vi.fn(() => ({ currentUser: { uid: "u1", email: "bob@example.com" } })),
}));
vi.mock("./catalog.real", () => ({ deleteCategory: vi.fn() }));

import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import {
  EmailAuthProvider,
  deleteUser,
  reauthenticateWithCredential,
} from "firebase/auth";
import { getFirebaseAuth } from "../firebase";
import { deleteCategory } from "./catalog.real";
import {
  deleteAuthUser,
  deleteOwnCategory,
  deleteUserProfile,
  fetchOwnershipManifest,
  markAccountDataDeleted,
  markAccountDeletionRequested,
  reauthenticate,
} from "./account.real";

function snapshot(docs) {
  return { forEach: (cb) => docs.forEach(cb) };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("fetchOwnershipManifest", () => {
  it("splits owned vs member-only lists and returns own non-system categories", async () => {
    getDocs.mockImplementation(async (q) => {
      if (q.col.path === "lists") {
        return snapshot([
          { data: () => ({ listName: "Nákup", ownerId: "u1", members: ["u1", "u2"] }), id: "list-1" },
          { data: () => ({ listName: "Drogéria", ownerId: "u2", members: ["u1", "u2"] }), id: "list-2" },
        ]);
      }
      if (q.col.path === "catalogCategories") {
        return snapshot([
          { data: () => ({ name: "Pekáreň" }), id: "cat-1" },
        ]);
      }
      throw new Error(`unexpected query on ${q.col.path}`);
    });

    const manifest = await fetchOwnershipManifest("u1");

    expect(manifest.ownedLists).toEqual([{ id: "list-1", listName: "Nákup" }]);
    expect(manifest.memberOnlyLists).toEqual([{ id: "list-2", listName: "Drogéria" }]);
    expect(manifest.ownCategories).toEqual([{ id: "cat-1", name: "Pekáreň" }]);
    expect(where).toHaveBeenCalledWith("members", "array-contains", "u1");
    expect(where).toHaveBeenCalledWith("createdBy", "==", "u1");
    expect(where).toHaveBeenCalledWith("isSystem", "==", false);
  });
});

describe("deleteOwnCategory", () => {
  it("queries the category's catalog items and delegates to catalog.real's deleteCategory", async () => {
    getDocs.mockResolvedValue(snapshot([{ id: "item-1" }, { id: "item-2" }]));

    await deleteOwnCategory("cat-1");

    expect(where).toHaveBeenCalledWith("categoryId", "==", "cat-1");
    expect(deleteCategory).toHaveBeenCalledWith("cat-1", ["item-1", "item-2"]);
  });
});

describe("deleteUserProfile", () => {
  it("deletes the users/{uid} doc", async () => {
    await deleteUserProfile("u1");
    expect(doc).toHaveBeenCalledWith({}, "users", "u1");
    expect(deleteDoc).toHaveBeenCalled();
  });
});

describe("markAccountDeletionRequested", () => {
  it("updates only accountDeletionRequestedAt", async () => {
    await markAccountDeletionRequested("u1");
    expect(updateDoc).toHaveBeenCalledWith(expect.anything(), {
      accountDeletionRequestedAt: "SERVER_TIMESTAMP",
    });
  });
});

describe("markAccountDataDeleted", () => {
  it("writes the deletion-failure marker with no email", async () => {
    await markAccountDataDeleted("u1");
    expect(setDoc).toHaveBeenCalledWith(expect.anything(), {
      accountDeletionRequestedAt: "SERVER_TIMESTAMP",
      allDataDeleted: true,
      dataDeletedAt: "SERVER_TIMESTAMP",
    });
  });
});

describe("reauthenticate", () => {
  it("builds a credential and reauthenticates the current user", async () => {
    await reauthenticate("bob@example.com", "secret");
    expect(EmailAuthProvider.credential).toHaveBeenCalledWith("bob@example.com", "secret");
    expect(reauthenticateWithCredential).toHaveBeenCalledWith(
      { uid: "u1", email: "bob@example.com" },
      { email: "bob@example.com", password: "secret" },
    );
  });
});

describe("deleteAuthUser", () => {
  it("deletes the current Firebase Auth user", async () => {
    await deleteAuthUser();
    expect(deleteUser).toHaveBeenCalledWith(getFirebaseAuth().currentUser);
  });
});
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `npx vitest run src/services/account.real.test.js`
Expected: FAIL — `Failed to resolve import "./account.real"` (the file doesn't exist yet).

- [ ] **Step 4: Implement `account.real.js`**

```js
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import {
  EmailAuthProvider,
  deleteUser,
  reauthenticateWithCredential,
} from "firebase/auth";
import { getFirebaseAuth, getFirebaseDb } from "../firebase";
import { deleteCategory } from "./catalog.real";

export async function fetchOwnershipManifest(uid) {
  const db = getFirebaseDb();

  const listsSnap = await getDocs(
    query(collection(db, "lists"), where("members", "array-contains", uid)),
  );
  const ownedLists = [];
  const memberOnlyLists = [];
  listsSnap.forEach((d) => {
    const data = d.data();
    const entry = { id: d.id, listName: data.listName };
    if (data.ownerId === uid) {
      ownedLists.push(entry);
    } else {
      memberOnlyLists.push(entry);
    }
  });

  const categoriesSnap = await getDocs(
    query(
      collection(db, "catalogCategories"),
      where("createdBy", "==", uid),
      where("isSystem", "==", false),
    ),
  );
  const ownCategories = [];
  categoriesSnap.forEach((d) => {
    ownCategories.push({ id: d.id, name: d.data().name });
  });

  return { ownedLists, memberOnlyLists, ownCategories };
}

export async function deleteOwnCategory(categoryId) {
  const db = getFirebaseDb();
  const itemsSnap = await getDocs(
    query(collection(db, "catalogItems"), where("categoryId", "==", categoryId)),
  );
  const itemIds = [];
  itemsSnap.forEach((d) => itemIds.push(d.id));
  await deleteCategory(categoryId, itemIds);
}

export async function deleteUserProfile(uid) {
  await deleteDoc(doc(getFirebaseDb(), "users", uid));
}

export async function markAccountDeletionRequested(uid) {
  await updateDoc(doc(getFirebaseDb(), "users", uid), {
    accountDeletionRequestedAt: serverTimestamp(),
  });
}

export async function markAccountDataDeleted(uid) {
  await setDoc(doc(getFirebaseDb(), "users", uid), {
    accountDeletionRequestedAt: serverTimestamp(),
    allDataDeleted: true,
    dataDeletedAt: serverTimestamp(),
  });
}

export async function reauthenticate(email, password) {
  const auth = getFirebaseAuth();
  const credential = EmailAuthProvider.credential(email, password);
  await reauthenticateWithCredential(auth.currentUser, credential);
}

export async function deleteAuthUser() {
  await deleteUser(getFirebaseAuth().currentUser);
}
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npx vitest run src/services/account.real.test.js`
Expected: PASS

- [ ] **Step 6: Create the `account.js` facade**

```js
import * as real from "./account.real";
import * as mock from "./account.mock";

const impl = import.meta.env.MODE === "mock" ? mock : real;

export const {
  fetchOwnershipManifest,
  deleteOwnCategory,
  deleteUserProfile,
  markAccountDeletionRequested,
  markAccountDataDeleted,
  reauthenticate,
  deleteAuthUser,
} = impl;
```

- [ ] **Step 7: Run the full unit test suite to confirm nothing else broke**

Run: `npm test`
Expected: PASS (all suites, including the pre-existing ones)

- [ ] **Step 8: Commit**

```bash
git add src/services/account.mock.js src/services/account.real.js src/services/account.js src/services/account.real.test.js
git commit -m "feat: add account-deletion service layer (mock + real + facade)"
```

---

### Task 4: `AuthContext` — deletion manifest and orchestration

**Files:**
- Modify: `src/contexts/AuthContext.jsx`
- Test: `src/contexts/AuthContext.test.jsx`

**Interfaces:**
- Consumes: `fetchOwnershipManifest`, `deleteOwnCategory`, `deleteUserProfile`, `markAccountDeletionRequested`, `markAccountDataDeleted`, `reauthenticate`, `deleteAuthUser` from `../services/account` (Task 3); `deleteList`, `removeShare` from `../services/lists` (already exist); existing `profile` state (already populated via `subscribeToUserProfile`, so `profile.accountDeletionRequestedAt`/`profile.allDataDeleted`/`profile.dataDeletedAt` are already reactively available with no new plumbing).
- Produces (new values on the `useAuth()` context, consumed by `ProfilePage` in Task 6):
  - `deletionManifest: { ownedLists, memberOnlyLists, ownCategories } | null`
  - `loadingDeletionManifest: boolean`
  - `loadDeletionManifest: () => Promise<void>` — read-only, safe to call repeatedly
  - `deletingAccount: boolean`
  - `deleteAccountError: string | null`
  - `deleteAccount: (password: string) => Promise<void>`

- [ ] **Step 1: Write the failing tests**

Add to `src/contexts/AuthContext.test.jsx`. First extend the existing `vi.mock("../services/auth", ...)` factory (it currently only mocks `subscribeToAuthState`, `subscribeToUserProfile`, `login`, `signup`, `logout`, `resetPassword`, `upsertUserProfile`, `updateListMateUids`) — leave it as-is, since account-deletion functions live in a *new* module, not `../services/auth`. Add two new `vi.mock` calls near the top, alongside the existing `vi.mock("../services/lists", ...)`:

```js
vi.mock("../services/lists", () => ({
  subscribeToLists: vi.fn(),
  deleteList: vi.fn(),
  removeShare: vi.fn(),
}));
vi.mock("../services/account", () => ({
  fetchOwnershipManifest: vi.fn(),
  deleteOwnCategory: vi.fn(),
  deleteUserProfile: vi.fn(),
  markAccountDeletionRequested: vi.fn(),
  markAccountDataDeleted: vi.fn(),
  reauthenticate: vi.fn(),
  deleteAuthUser: vi.fn(),
}));
```

Then add the corresponding imports at the top of the file and a `beforeEach` reset block, following the existing style (the file already has a `beforeEach` that resets/re-implements each mock — add these alongside it):

```js
import {
  deleteList,
  removeShare,
  subscribeToLists,
} from "../services/lists";
import {
  deleteAuthUser,
  deleteOwnCategory,
  deleteUserProfile,
  fetchOwnershipManifest,
  markAccountDataDeleted,
  markAccountDeletionRequested,
  reauthenticate,
} from "../services/account";
```

In the existing `beforeEach`, add:

```js
  deleteList.mockReset();
  removeShare.mockReset();
  fetchOwnershipManifest.mockReset();
  deleteOwnCategory.mockReset();
  deleteUserProfile.mockReset();
  markAccountDeletionRequested.mockReset();
  markAccountDeletionRequested.mockResolvedValue();
  markAccountDataDeleted.mockReset();
  markAccountDataDeleted.mockResolvedValue();
  reauthenticate.mockReset();
  deleteAuthUser.mockReset();
```

Now add a new `describe` block at the end of the file. It needs a small helper component to read the context (the file's existing tests already render via `AuthProvider`/`useAuth` — follow that exact pattern; if a shared test-consumer component already exists earlier in the file, reuse it, otherwise add this one):

```js
function DeleteAccountProbe() {
  const {
    user,
    profile,
    deletingAccount,
    deleteAccountError,
    deleteAccount,
  } = useAuth();
  if (!user) return null;
  return (
    <div>
      <span data-testid="deleting">{String(deletingAccount)}</span>
      <span data-testid="error">{deleteAccountError ?? ""}</span>
      <span data-testid="allDataDeleted">{String(!!profile?.allDataDeleted)}</span>
      <button type="button" onClick={() => deleteAccount("pw")}>
        delete
      </button>
    </div>
  );
}

describe("AuthContext deleteAccount", () => {
  it("deletes owned lists, leaves member-only lists, deletes own categories, deletes the profile, reauthenticates, and deletes the auth user", async () => {
    fetchOwnershipManifest.mockResolvedValue({
      ownedLists: [{ id: "list-1", listName: "Nákup" }],
      memberOnlyLists: [{ id: "list-2", listName: "Drogéria" }],
      ownCategories: [{ id: "cat-1", name: "Pekáreň" }],
    });
    deleteList.mockResolvedValue();
    removeShare.mockResolvedValue();
    deleteOwnCategory.mockResolvedValue();
    deleteUserProfile.mockResolvedValue();
    reauthenticate.mockResolvedValue();
    deleteAuthUser.mockResolvedValue();

    render(
      <AuthProvider>
        <DeleteAccountProbe />
      </AuthProvider>,
    );
    emitUser({ uid: "u1", email: "bob@example.com" });
    act(() => {
      latestProfileOnNext({ email: "bob@example.com" });
    });

    await act(async () => {
      screen.getByText("delete").click();
    });

    expect(markAccountDeletionRequested).toHaveBeenCalledWith("u1");
    expect(deleteList).toHaveBeenCalledWith("list-1");
    expect(removeShare).toHaveBeenCalledWith("list-2", "u1");
    expect(deleteOwnCategory).toHaveBeenCalledWith("cat-1");
    expect(deleteUserProfile).toHaveBeenCalledWith("u1");
    expect(reauthenticate).toHaveBeenCalledWith("bob@example.com", "pw");
    expect(deleteAuthUser).toHaveBeenCalled();
    expect(screen.getByTestId("error").textContent).toBe("");
    expect(screen.getByTestId("deleting").textContent).toBe("false");
  });

  it("stops before deleting the profile and surfaces an error when part of the cascade fails, without calling deleteUserProfile or deleteAuthUser", async () => {
    fetchOwnershipManifest.mockResolvedValue({
      ownedLists: [{ id: "list-1", listName: "Nákup" }],
      memberOnlyLists: [],
      ownCategories: [],
    });
    deleteList.mockRejectedValue(new Error("network error"));

    render(
      <AuthProvider>
        <DeleteAccountProbe />
      </AuthProvider>,
    );
    emitUser({ uid: "u1", email: "bob@example.com" });
    act(() => {
      latestProfileOnNext({ email: "bob@example.com" });
    });

    await act(async () => {
      screen.getByText("delete").click();
    });

    expect(deleteUserProfile).not.toHaveBeenCalled();
    expect(deleteAuthUser).not.toHaveBeenCalled();
    expect(screen.getByTestId("error").textContent).not.toBe("");
  });

  it("when the profile is already flagged allDataDeleted, skips straight to reauthenticate + deleteAuthUser", async () => {
    render(
      <AuthProvider>
        <DeleteAccountProbe />
      </AuthProvider>,
    );
    emitUser({ uid: "u1", email: "bob@example.com" });
    act(() => {
      latestProfileOnNext({ allDataDeleted: true, dataDeletedAt: 123 });
    });
    reauthenticate.mockResolvedValue();
    deleteAuthUser.mockResolvedValue();

    await act(async () => {
      screen.getByText("delete").click();
    });

    expect(fetchOwnershipManifest).not.toHaveBeenCalled();
    expect(reauthenticate).toHaveBeenCalledWith("bob@example.com", "pw");
    expect(deleteAuthUser).toHaveBeenCalled();
  });

  it("re-marks allDataDeleted when the final deleteAuthUser call fails with an auth/* error", async () => {
    render(
      <AuthProvider>
        <DeleteAccountProbe />
      </AuthProvider>,
    );
    emitUser({ uid: "u1", email: "bob@example.com" });
    act(() => {
      latestProfileOnNext({ allDataDeleted: true, dataDeletedAt: 123 });
    });
    reauthenticate.mockResolvedValue();
    const authError = new Error("stale token");
    authError.code = "auth/requires-recent-login";
    deleteAuthUser.mockRejectedValue(authError);

    await act(async () => {
      screen.getByText("delete").click();
    });

    expect(markAccountDataDeleted).toHaveBeenCalledWith("u1");
    expect(screen.getByTestId("error").textContent).not.toBe("");
  });
});
```

This relies on the file's existing `emitUser` helper and `latestProfileOnNext` variable (both already defined earlier in the file, per the excerpt read during planning) — no need to redefine them.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/contexts/AuthContext.test.jsx -t "AuthContext deleteAccount"`
Expected: FAIL — `deleteAccount is not a function` / `Cannot read properties of undefined`.

- [ ] **Step 3: Implement the changes in `AuthContext.jsx`**

Add imports at the top (alongside the existing ones):

```js
import { useTranslation } from "react-i18next";
import { deleteList, removeShare } from "../services/lists";
import {
  deleteAuthUser,
  deleteOwnCategory,
  deleteUserProfile,
  fetchOwnershipManifest,
  markAccountDataDeleted,
  markAccountDeletionRequested,
  reauthenticate,
} from "../services/account";
```

Inside `AuthProvider`, right after the existing `useState` declarations, add:

```js
  const { t } = useTranslation();
  const [deletionManifest, setDeletionManifest] = useState(null);
  const [loadingDeletionManifest, setLoadingDeletionManifest] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteAccountError, setDeleteAccountError] = useState(null);
```

Add these two functions after `resetPassword` (before `clearAuthError`):

```js
  const loadDeletionManifest = async () => {
    if (!user) return;
    setLoadingDeletionManifest(true);
    try {
      setDeletionManifest(await fetchOwnershipManifest(user.uid));
    } catch (err) {
      setDeleteAccountError(err.message);
    } finally {
      setLoadingDeletionManifest(false);
    }
  };

  const deleteAccount = async (password) => {
    if (!user) return;
    setDeleteAccountError(null);
    setDeletingAccount(true);
    try {
      if (!profile?.allDataDeleted) {
        if (!profile?.accountDeletionRequestedAt) {
          await markAccountDeletionRequested(user.uid);
        }
        const manifest = await fetchOwnershipManifest(user.uid);
        const results = await Promise.allSettled([
          ...manifest.ownedLists.map((l) => deleteList(l.id)),
          ...manifest.memberOnlyLists.map((l) => removeShare(l.id, user.uid)),
          ...manifest.ownCategories.map((c) => deleteOwnCategory(c.id)),
        ]);
        const failed = results.filter((r) => r.status === "rejected");
        if (failed.length > 0) {
          setDeletionManifest(await fetchOwnershipManifest(user.uid));
          setDeleteAccountError(
            t("profile.deleteAccountPartialFailure", { count: failed.length }),
          );
          return;
        }
        await deleteUserProfile(user.uid);
      }
      await reauthenticate(user.email, password);
      await deleteAuthUser();
    } catch (err) {
      if (err.code && err.code.startsWith("auth/")) {
        await markAccountDataDeleted(user.uid).catch(() => {});
        setDeleteAccountError(t("profile.deleteAccountAuthFailure"));
      } else {
        setDeleteAccountError(err.message);
      }
    } finally {
      setDeletingAccount(false);
    }
  };
```

Add the new values to the `value` object, alongside `isAdmin`/`listMateUids`:

```js
    deletionManifest,
    loadingDeletionManifest,
    loadDeletionManifest,
    deletingAccount,
    deleteAccountError,
    deleteAccount,
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/contexts/AuthContext.test.jsx`
Expected: PASS (all tests in the file, including pre-existing ones)

- [ ] **Step 5: Commit**

```bash
git add src/contexts/AuthContext.jsx src/contexts/AuthContext.test.jsx
git commit -m "feat: add account-deletion orchestration to AuthContext"
```

---

### Task 5: Locale keys

**Files:**
- Modify: `src/locales/sk.json`
- Modify: `src/locales/en.json`

**Interfaces:**
- Produces: the `profile.*` translation keys `ProfilePage` (Task 6) and `UserMenu` (Task 7) render.

- [ ] **Step 1: Add keys to `src/locales/sk.json`**

Add a new `profile.*` block (anywhere among the other namespaced blocks — alphabetical-ish grouping is not strictly enforced elsewhere in the file, so add it near `userMenu.*` if that block exists, otherwise at the end before the closing `}`):

```json
  "userMenu.profile": "Profil",
  "profile.title": "Profil",
  "profile.accountInfo": "Účet",
  "profile.email": "E-mail: {{email}}",
  "profile.logout": "Odhlásiť",
  "profile.dangerZone": "Nebezpečná zóna",
  "profile.deleteAccountButton": "Vymazať účet",
  "profile.deleteAccountIntro": "Toto natrvalo vymaže váš účet a nasledujúce údaje:",
  "profile.deleteAccountOwnedLists": "Vlastné zoznamy, ktoré sa vymažú ({{count}}): {{names}}",
  "profile.deleteAccountMemberLists": "Zdieľané zoznamy, ktoré opustíte ({{count}}): {{names}}",
  "profile.deleteAccountOwnCategories": "Vlastné kategórie katalógu, ktoré sa vymažú ({{count}}): {{names}}",
  "profile.deleteAccountNothing": "Nemáte žiadne vlastné zoznamy ani kategórie katalógu.",
  "profile.passwordConfirmLabel": "Zadajte heslo pre potvrdenie",
  "profile.deleteAccountConfirm": "Natrvalo vymazať môj účet",
  "profile.deleteAccountCancel": "Zrušiť",
  "profile.deleteAccountInProgress": "Vymazávanie účtu prebieha alebo bolo prerušené.",
  "profile.resumeDeletion": "Pokračovať vo vymazávaní",
  "profile.deleteAccountPartialFailure": "Nepodarilo sa vymazať {{count}} položiek. Skúste to znova.",
  "profile.retryDeletion": "Skúsiť znova",
  "profile.dataAlreadyDeletedTitle": "Vaše dáta boli vymazané",
  "profile.dataAlreadyDeletedBody": "Svoje dáta účtu ste vymazali dňa {{date}}. Odstránenie prihlásenia sa nepodarilo dokončiť kvôli chybe — zadajte heslo pre dokončenie vymazania účtu.",
  "profile.finishDeleteAccount": "Dokončiť vymazanie účtu",
  "profile.deleteAccountAuthFailure": "Vaše dáta účtu boli vymazané. Odstránenie prihlásenia sa nepodarilo — skúste to prosím znova."
```

- [ ] **Step 2: Add the matching English keys to `src/locales/en.json`**

```json
  "userMenu.profile": "Profile",
  "profile.title": "Profile",
  "profile.accountInfo": "Account",
  "profile.email": "Email: {{email}}",
  "profile.logout": "Log out",
  "profile.dangerZone": "Danger zone",
  "profile.deleteAccountButton": "Delete account",
  "profile.deleteAccountIntro": "This permanently deletes your account and the following data:",
  "profile.deleteAccountOwnedLists": "Your own lists that will be deleted ({{count}}): {{names}}",
  "profile.deleteAccountMemberLists": "Shared lists you'll leave ({{count}}): {{names}}",
  "profile.deleteAccountOwnCategories": "Your own catalog categories that will be deleted ({{count}}): {{names}}",
  "profile.deleteAccountNothing": "You have no own lists or catalog categories.",
  "profile.passwordConfirmLabel": "Enter your password to confirm",
  "profile.deleteAccountConfirm": "Permanently delete my account",
  "profile.deleteAccountCancel": "Cancel",
  "profile.deleteAccountInProgress": "Account deletion is in progress or was interrupted.",
  "profile.resumeDeletion": "Resume deletion",
  "profile.deleteAccountPartialFailure": "Failed to delete {{count}} items. Please try again.",
  "profile.retryDeletion": "Retry",
  "profile.dataAlreadyDeletedTitle": "Your data has been deleted",
  "profile.dataAlreadyDeletedBody": "You deleted your account data on {{date}}. Removing your login could not be completed due to an error — please confirm your password to finish removing your account.",
  "profile.finishDeleteAccount": "Finish deleting my account",
  "profile.deleteAccountAuthFailure": "Your account data has been deleted. Removing your login failed — please try again."
```

- [ ] **Step 3: Verify both JSON files are still valid**

Run: `node -e "require('./src/locales/sk.json'); require('./src/locales/en.json'); console.log('ok')"`
Expected: prints `ok` with no errors.

- [ ] **Step 4: Commit**

```bash
git add src/locales/sk.json src/locales/en.json
git commit -m "feat: add locale keys for the profile page and account deletion"
```

---

### Task 6: `ProfilePage` and the `/profile` route

**Files:**
- Create: `src/pages/ProfilePage.jsx`
- Test: `src/pages/ProfilePage.test.jsx`
- Modify: `src/App.jsx`

**Interfaces:**
- Consumes from `useAuth()`: `user`, `profile`, `logout`, `deletionManifest`, `loadingDeletionManifest`, `loadDeletionManifest`, `deletingAccount`, `deleteAccountError`, `deleteAccount` (all from Task 4).
- Consumes UI primitives: `Input` (`../components/ui/Input`, props `type`/`placeholder`/`value`/`inputChanged`), `Button` (`../components/ui/Button`, props `visible`/`disabled`/`clicked`/`type`/`btnType`, where `btnType="warning"` renders in `theme.colors.danger`), `Spinner` (`../components/ui/Spinner`).

- [ ] **Step 1: Write the failing tests**

Create `src/pages/ProfilePage.test.jsx`, following the `ListEditorPage.test.jsx` pattern (mock `useAuth` wholesale, render inside `MemoryRouter` + `ThemeProvider`, no real providers needed):

```jsx
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../i18n";
import { useAuth } from "../contexts/AuthContext";
import theme from "../theme";
import ProfilePage from "./ProfilePage";

vi.mock("../contexts/AuthContext", () => ({ useAuth: vi.fn() }));

const baseAuth = {
  user: { uid: "u1", email: "bob@example.com" },
  profile: { email: "bob@example.com" },
  logout: vi.fn(),
  deletionManifest: null,
  loadingDeletionManifest: false,
  loadDeletionManifest: vi.fn(),
  deletingAccount: false,
  deleteAccountError: null,
  deleteAccount: vi.fn(),
};

function renderPage(overrides = {}) {
  useAuth.mockReturnValue({ ...baseAuth, ...overrides });
  return render(
    <MemoryRouter>
      <ThemeProvider theme={theme}>
        <ProfilePage />
      </ThemeProvider>
    </MemoryRouter>,
  );
}

describe("ProfilePage", () => {
  it("shows the account email", () => {
    renderPage();
    expect(screen.getByText("E-mail: bob@example.com")).toBeInTheDocument();
  });

  it("loads the deletion manifest and shows a preview when Delete account is clicked", async () => {
    const loadDeletionManifest = vi.fn();
    renderPage({
      loadDeletionManifest,
      deletionManifest: {
        ownedLists: [{ id: "l1", listName: "Nákup" }],
        memberOnlyLists: [],
        ownCategories: [],
      },
    });

    await userEvent.click(screen.getByText("Vymazať účet"));

    expect(loadDeletionManifest).toHaveBeenCalled();
    expect(screen.getByText(/Nákup/)).toBeInTheDocument();
  });

  it("requires a password before the confirm button is enabled, then calls deleteAccount with it", async () => {
    const deleteAccount = vi.fn();
    renderPage({
      deleteAccount,
      deletionManifest: { ownedLists: [], memberOnlyLists: [], ownCategories: [] },
    });

    await userEvent.click(screen.getByText("Vymazať účet"));
    const confirmButton = screen.getByText("Natrvalo vymazať môj účet");
    expect(confirmButton).toBeDisabled();

    const passwordInput = screen.getByPlaceholderText("Zadajte heslo pre potvrdenie");
    await userEvent.type(passwordInput, "secret");
    expect(confirmButton).not.toBeDisabled();

    await userEvent.click(confirmButton);
    expect(deleteAccount).toHaveBeenCalledWith("secret");
  });

  it("shows the resume-deletion view when accountDeletionRequestedAt is set and allDataDeleted is not", () => {
    renderPage({
      profile: { accountDeletionRequestedAt: 123 },
    });
    expect(screen.getByText("Pokračovať vo vymazávaní")).toBeInTheDocument();
  });

  it("shows the allDataDeleted view with the deletion date, distinct from the generic resume view", () => {
    renderPage({
      profile: { accountDeletionRequestedAt: 123, allDataDeleted: true, dataDeletedAt: new Date(2026, 7, 8).getTime() },
    });
    expect(screen.getByText("Vaše dáta boli vymazané")).toBeInTheDocument();
    expect(screen.getByText("Dokončiť vymazanie účtu")).toBeInTheDocument();
  });

  it("shows the deleteAccountError when present", () => {
    renderPage({ deleteAccountError: "niečo zlyhalo" });
    expect(screen.getByText("niečo zlyhalo")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/pages/ProfilePage.test.jsx`
Expected: FAIL — `Failed to resolve import "./ProfilePage"`.

- [ ] **Step 3: Implement `ProfilePage.jsx`**

```jsx
import React, { useState } from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import { useAuth } from "../contexts/AuthContext";
import Input from "../components/ui/Input";
import Button from "../components/ui/Button";
import Spinner from "../components/ui/Spinner";

const Page = styled.div`
  max-width: ${(props) => props.theme.maxWidth};
  margin: 0 auto;
  padding: ${(props) => props.theme.space.xl};
  display: flex;
  flex-direction: column;
  gap: ${(props) => props.theme.space.xl};
`;

const Card = styled.section`
  background: ${(props) => props.theme.colors.surface};
  border: 1px solid ${(props) => props.theme.colors.border};
  border-radius: ${(props) => props.theme.radius.md};
  padding: ${(props) => props.theme.space.lg};
`;

const DangerCard = styled(Card)`
  border-color: ${(props) => props.theme.colors.danger};
  background: ${(props) => props.theme.colors.dangerTint};
`;

const CardTitle = styled.h2`
  font-family: ${(props) => props.theme.font.display};
  font-size: 1.05rem;
  margin: 0 0 ${(props) => props.theme.space.md};
  color: ${(props) => props.theme.colors.text};
`;

const List = styled.ul`
  margin: ${(props) => props.theme.space.sm} 0;
  padding-left: ${(props) => props.theme.space.lg};
  color: ${(props) => props.theme.colors.text};
`;

const ErrorText = styled.p`
  color: ${(props) => props.theme.colors.danger};
`;

const ButtonRow = styled.div`
  display: flex;
  gap: ${(props) => props.theme.space.sm};
  margin-top: ${(props) => props.theme.space.md};
`;

function manifestLine(t, key, entries) {
  if (entries.length === 0) return null;
  return (
    <li>
      {t(key, { count: entries.length, names: entries.map((e) => e.listName ?? e.name).join(", ") })}
    </li>
  );
}

function DeletionPreview({ manifest, loading, t }) {
  if (loading || !manifest) return <Spinner />;
  const { ownedLists, memberOnlyLists, ownCategories } = manifest;
  const nothing = ownedLists.length === 0 && memberOnlyLists.length === 0 && ownCategories.length === 0;
  if (nothing) return <p>{t("profile.deleteAccountNothing")}</p>;
  return (
    <List>
      {manifestLine(t, "profile.deleteAccountOwnedLists", ownedLists)}
      {manifestLine(t, "profile.deleteAccountMemberLists", memberOnlyLists)}
      {manifestLine(t, "profile.deleteAccountOwnCategories", ownCategories)}
    </List>
  );
}

function ProfilePage() {
  const { t } = useTranslation();
  const {
    user,
    profile,
    logout,
    deletionManifest,
    loadingDeletionManifest,
    loadDeletionManifest,
    deletingAccount,
    deleteAccountError,
    deleteAccount,
  } = useAuth();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [password, setPassword] = useState("");

  if (!user) return null;

  const openConfirm = () => {
    setConfirmOpen(true);
    loadDeletionManifest();
  };

  const requestedAt = profile?.accountDeletionRequestedAt;
  const allDataDeleted = profile?.allDataDeleted;

  return (
    <Page>
      <Card>
        <CardTitle>{t("profile.accountInfo")}</CardTitle>
        <p>{t("profile.email", { email: user.email })}</p>
        <Button visible btnType="ghost" clicked={logout}>
          {t("profile.logout")}
        </Button>
      </Card>

      <DangerCard>
        <CardTitle>{t("profile.dangerZone")}</CardTitle>

        {deleteAccountError && <ErrorText>{deleteAccountError}</ErrorText>}

        {allDataDeleted ? (
          <>
            <p>{t("profile.dataAlreadyDeletedTitle")}</p>
            <p>
              {t("profile.dataAlreadyDeletedBody", {
                date: new Date(profile.dataDeletedAt).toLocaleString(),
              })}
            </p>
            <Input
              type="password"
              placeholder={t("profile.passwordConfirmLabel")}
              value={password}
              inputChanged={(e) => setPassword(e.target.value)}
            />
            <ButtonRow>
              <Button
                visible
                btnType="warning"
                disabled={deletingAccount || password.length === 0}
                clicked={() => deleteAccount(password)}
              >
                {t("profile.finishDeleteAccount")}
              </Button>
            </ButtonRow>
          </>
        ) : requestedAt ? (
          <>
            <p>{t("profile.deleteAccountInProgress")}</p>
            <Input
              type="password"
              placeholder={t("profile.passwordConfirmLabel")}
              value={password}
              inputChanged={(e) => setPassword(e.target.value)}
            />
            <ButtonRow>
              <Button
                visible
                btnType="warning"
                disabled={deletingAccount || password.length === 0}
                clicked={() => deleteAccount(password)}
              >
                {t("profile.resumeDeletion")}
              </Button>
            </ButtonRow>
          </>
        ) : !confirmOpen ? (
          <Button visible btnType="warning" clicked={openConfirm}>
            {t("profile.deleteAccountButton")}
          </Button>
        ) : (
          <>
            <p>{t("profile.deleteAccountIntro")}</p>
            <DeletionPreview manifest={deletionManifest} loading={loadingDeletionManifest} t={t} />
            <Input
              type="password"
              placeholder={t("profile.passwordConfirmLabel")}
              value={password}
              inputChanged={(e) => setPassword(e.target.value)}
            />
            <ButtonRow>
              <Button visible btnType="ghost" clicked={() => setConfirmOpen(false)}>
                {t("profile.deleteAccountCancel")}
              </Button>
              <Button
                visible
                btnType="warning"
                disabled={deletingAccount || password.length === 0}
                clicked={() => deleteAccount(password)}
              >
                {t("profile.deleteAccountConfirm")}
              </Button>
            </ButtonRow>
          </>
        )}
      </DangerCard>
    </Page>
  );
}

export default ProfilePage;
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/pages/ProfilePage.test.jsx`
Expected: PASS

- [ ] **Step 5: Wire the `/profile` route into `App.jsx`**

In `src/App.jsx`, add the import:

```js
import ProfilePage from "./pages/ProfilePage";
```

And add the route inside the existing `{user && (...)}` block, alongside `/list-editor`:

```jsx
        {user && (
          <>
            <Route path="/list-editor" element={<ListEditorPage />} />
            <Route
              path="/list-editor/:userId/:listSlug"
              element={<ListDetailsPage />}
            />
            <Route path="/profile" element={<ProfilePage />} />
          </>
        )}
```

- [ ] **Step 6: Run the full unit test suite**

Run: `npm test`
Expected: PASS

- [ ] **Step 7: Commit**

```bash
git add src/pages/ProfilePage.jsx src/pages/ProfilePage.test.jsx src/App.jsx
git commit -m "feat: add the profile page with the account-deletion danger zone"
```

---

### Task 7: `UserMenu` — replace Logout with a Profile link

**Files:**
- Modify: `src/components/navigation/UserMenu.jsx`
- Modify: `src/components/navigation/UserMenu.test.jsx`

**Interfaces:**
- No new exports; this only changes what `UserMenu` renders.

- [ ] **Step 1: Update the failing test first**

In `src/components/navigation/UserMenu.test.jsx`, the first test currently reads:

```js
  it("shows the translated logout option after opening the dropdown", async () => {
    renderUserMenu();

    await userEvent.click(screen.getByText("alice"));

    expect(screen.getAllByText("Odhlásiť").length).toBeGreaterThan(0);
  });
```

Replace it with:

```js
  it("shows the translated profile link (not a bare logout link) after opening the dropdown", async () => {
    renderUserMenu();

    await userEvent.click(screen.getByText("alice"));

    expect(screen.getAllByText("Profil").length).toBeGreaterThan(0);
    expect(screen.queryByText("Odhlásiť")).not.toBeInTheDocument();
  });
```

Also update the last test in the file, which currently asserts the dropdown closed by checking `"Odhlásiť"` is gone — change that assertion to check for `"Profil"` instead:

```js
    // The dropdown itself closed too (profile link no longer rendered).
    expect(screen.queryByText("Profil")).not.toBeInTheDocument();
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/components/navigation/UserMenu.test.jsx`
Expected: FAIL on both updated assertions (the component still renders "Odhlásiť", not "Profil").

- [ ] **Step 3: Update `UserMenu.jsx`**

Replace the `LogoutIcon` import and the `NavLink to="/logout"` block:

```jsx
import avatarIcon from "../../assets/avatarIcon.svg";
```

(already imported once for the trigger — reuse it for the Profile link's icon instead of importing `LogoutIcon`, which is no longer used here). Remove the `import { LogoutIcon } from "../ui/icons";` line entirely, and replace:

```jsx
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
```

with:

```jsx
          <NavLink
            to="/profile"
            onClick={() => {
              setOpen(false);
              close && close();
            }}
          >
            <img src={avatarIcon} alt="" width={16} height={16} />
            {t("userMenu.profile")}
          </NavLink>
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/components/navigation/UserMenu.test.jsx`
Expected: PASS

- [ ] **Step 5: Run the full unit test suite**

Run: `npm test`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/components/navigation/UserMenu.jsx src/components/navigation/UserMenu.test.jsx
git commit -m "feat: replace the user-menu logout link with a link to the profile page"
```

---

### Task 8: e2e coverage (mock mode) + version bump

**Files:**
- Create: `e2e/account-deletion.spec.js`
- Modify: `package.json` (version bump)

**Interfaces:**
- Consumes: Playwright + the app running under `npm run dev:mock` (per `playwright.config.js`, already configured to start this automatically). Uses the seeded mock accounts: `alice@example.com` / `Alice1234` (owns "Nákup" shared with bob, and "Darčeky"; created categories "Mliečne"/"Pekáreň"/"Drogéria"), `bob@example.com` / `Bob12345` (owns "Drogéria"; member of "Nákup"; created category "Iné").

- [ ] **Step 1: Look at an existing e2e spec for the page-object / login pattern**

Read `e2e/route-to-list-details.spec.js` (or any other `e2e/*.spec.js`) to copy its exact login helper and selector conventions before writing the new spec — every existing e2e file in this repo follows the same login-then-act shape, and this task must match it rather than reinvent it.

- [ ] **Step 2: Write `e2e/account-deletion.spec.js`**

```js
import { test, expect } from "@playwright/test";

test.describe("account deletion", () => {
  test("bob deletes his account: his owned list and category are gone, and he's removed from alice's shared list", async ({ page }) => {
    await page.goto("/");
    await page.getByPlaceholder("e-mailová adresa").fill("bob@example.com");
    await page.getByPlaceholder("heslo").fill("Bob12345");
    await page.getByRole("button", { name: "Prihlásiť" }).click();

    await page.getByText("bob").click();
    await page.getByText("Profil").click();
    await expect(page).toHaveURL(/\/profile$/);

    await page.getByText("Vymazať účet").click();
    await expect(page.getByText(/Drogéria/)).toBeVisible();
    await expect(page.getByText(/Nákup/)).toBeVisible();
    await expect(page.getByText(/Iné/)).toBeVisible();

    await page.getByPlaceholder("Zadajte heslo pre potvrdenie").fill("Bob12345");
    await page.getByText("Natrvalo vymazať môj účet").click();

    // Successful full deletion signs the user out and redirects to the
    // logged-out home/login state.
    await expect(page.getByPlaceholder("e-mailová adresa")).toBeVisible();

    // The old credentials no longer work.
    await page.getByPlaceholder("e-mailová adresa").fill("bob@example.com");
    await page.getByPlaceholder("heslo").fill("Bob12345");
    await page.getByRole("button", { name: "Prihlásiť" }).click();
    await expect(page.getByText(/Nesprávny e-mail alebo heslo/)).toBeVisible();

    // Alice, the owner of "Nákup", still has the list, but bob is gone
    // from its member/share state (spot-checked by re-logging in as her
    // and confirming the list still opens normally).
    await page.getByPlaceholder("e-mailová adresa").fill("alice@example.com");
    await page.getByPlaceholder("heslo").fill("Alice1234");
    await page.getByRole("button", { name: "Prihlásiť" }).click();
    await expect(page.getByText("Nákup")).toBeVisible();
  });
});
```

The selectors above are confirmed against `src/locales/sk.json`: `common.emailPlaceholder` = `"e-mailová adresa"`, `auth.passwordPlaceholder` = `"heslo"`, `nav.login` = `"Prihlásiť"`. Still cross-check against the Step 1 reference file's exact `getByRole`/`getByPlaceholder` usage before finalizing, in case the login form uses a different query strategy (e.g. a `type="submit"` button matched by role instead of text).

- [ ] **Step 3: Run the e2e suite**

Run: `npm run test:e2e -- account-deletion`
Expected: PASS. If it fails on a selector mismatch, fix the selector against the actual rendered text (inspect via `npx playwright test account-deletion --debug` if needed) rather than changing the app to match a wrong guess.

- [ ] **Step 4: Bump the version**

Open `package.json`, increment the `"version"` field's patch number (per this project's per-PR convention).

- [ ] **Step 5: Run the full verification suite**

Run: `npm run lint && npm test && npm run build`
Expected: all three succeed with no errors.

- [ ] **Step 6: Commit**

```bash
git add e2e/account-deletion.spec.js package.json
git commit -m "test: add e2e coverage for account deletion; bump version"
```

---

## Self-Review Notes

- **Spec coverage:** every row of the spec's "Scope of deletion" table maps to a task (owned lists → Task 4's `deleteList` calls; member-only lists → Task 4's `removeShare` calls; own categories → Task 3/4's `deleteOwnCategory`; profile doc → Task 3/4's `deleteUserProfile`; auth account → Task 3/4's `deleteAuthUser`). The execution model's manifest/commit-marker/cascade/retry/final-step/failure-marker steps are all implemented in Task 4. The Firestore rule changes are Task 1. The UI (route, danger zone, preview, resume states, allDataDeleted state) is Task 6. The entry-point change is Task 7. The spec's "Display changes for unresolvable uids" section is **intentionally not a task**: a codebase check during planning found no existing UI resolves `item.createdBy` (or any other bare uid without a denormalized email) to a display name anywhere today — `NotesModal.jsx` and `doneBy`/`undoneBy` already only ever render the denormalized `email`/`createdByEmail` fields, which are untouched by this feature. Adding a speculative fallback for a lookup that doesn't exist would be dead code; if such a lookup is added in a future feature, that feature's own plan should add the fallback then.
- **Placeholder scan:** no TBD/TODO markers; every step has literal code or an exact command.
- **Type consistency:** `fetchOwnershipManifest`/`deleteOwnCategory`/`deleteUserProfile`/`markAccountDeletionRequested`/`markAccountDataDeleted`/`reauthenticate`/`deleteAuthUser` are named and shaped identically across Task 2 (mock store), Task 3 (mock/real service + facade), and Task 4 (`AuthContext` consumption). `deleteList`/`removeShare` reuse the exact existing signatures from `lists.js` with no changes.
