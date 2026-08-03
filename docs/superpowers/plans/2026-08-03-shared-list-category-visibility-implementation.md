# Shared-list Category Visibility Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a non-owner member of a shared list see the *live* category name the owner assigned to an item on that list (instead of it always rendering as "Nezaradené"), without reopening the cross-user catalog-item leak PR #93 just closed.

**Architecture:** Each user self-computes and writes their own `listMateUids` (the union of `members` across every list they currently belong to) to their own `users/{uid}` profile doc — the only write permission Firestore's rules allow. `catalogCategories`'s read rule gains a clause checking the *category creator's* `listMateUids` for the reader's uid. Client category queries extend from "own + system" to "own + system + listmates", chunked the same way the existing `catalogItems` query already is for the same rules-evaluation-budget reason. `groupListItemsByCategory` needs no changes — it already does a direct live lookup.

**Tech Stack:** React 18 (Context API), Firestore (`firebase` JS SDK v9 modular), Vitest + React Testing Library, Playwright (against `npm run dev:mock`).

## Global Constraints

- Every PR bumps `package.json`'s version (currently `0.18.0` → `0.19.0` for this change) — include the bump in this PR, not a follow-up.
- Every feature needs tests — no skipping because a touched file had no prior direct test coverage; cover it at whichever existing layer already tests that kind of file (see each task).
- `catalogItems` visibility is **out of scope** and must not change — chip suggestions and "already in catalog" checks stay owner/system-only.
- No Cloud Functions — this project has none today and this change must not introduce one.
- No cross-user Firestore writes — a user may only ever write their own `users/{uid}` doc; the existing rule already enforces this and must not be relaxed.
- Chunk any new `where(..., "in", [...])` query touching `catalogCategories`/`catalogItems` at 10 items per chunk, matching the existing precedent in `catalog.real.js`'s `subscribeToCatalog` (comment there explains why: the rules-evaluation `get()` budget, not the `in` operator's own 30-value cap).
- No migration — `listMateUids` is absent until each user's client runs post-deploy once; absent is treated as "no listmates" (falls back to today's owner/system-only visibility).
- Full spec: `docs/superpowers/specs/2026-08-03-shared-list-category-visibility-design.md` — read it before starting if anything below is unclear on the *why*.

---

### Task 1: Firestore security rule — listmate read access on `catalogCategories`

**Files:**
- Modify: `firestore.rules`

**Interfaces:**
- Produces: `catalogCategories/{categoryId}` documents become readable to any uid listed in the creator's own `users/{creatorUid}.listMateUids` array, in addition to the existing owner/system access.

There is no rules-testing framework in this repo (no `@firebase/rules-unit-testing` setup, no emulator test suite) — this task is verified indirectly by every later task's mock-parity tests and the final e2e test, which encode the same authorization semantics against the mock store's mirrored logic. Optionally verify manually against the real deployed project after this PR merges (not required to complete this task).

- [ ] **Step 1: Add the listmate clause to the `catalogCategories` read rule**

In `firestore.rules`, replace the `catalogCategories` match block:

```
    match /catalogCategories/{categoryId} {
      allow read: if request.auth != null &&
        (resource.data.createdBy == request.auth.uid || resource.data.isSystem == true);
      allow create: if request.auth != null
                    && request.resource.data.createdBy == request.auth.uid
                    && (request.resource.data.isSystem == false || isAdmin());
      allow update, delete: if request.auth != null
                    && (isAdmin() || (
                      resource.data.createdBy == request.auth.uid
                      && resource.data.isSystem == false
                    ));
    }
```

with:

```
    match /catalogCategories/{categoryId} {
      function isListmateOf(otherUid) {
        return request.auth.uid in
          get(/databases/$(database)/documents/users/$(otherUid)).data.get('listMateUids', []);
      }

      allow read: if request.auth != null &&
        (resource.data.createdBy == request.auth.uid
         || resource.data.isSystem == true
         || isListmateOf(resource.data.createdBy));
      allow create: if request.auth != null
                    && request.resource.data.createdBy == request.auth.uid
                    && (request.resource.data.isSystem == false || isAdmin());
      allow update, delete: if request.auth != null
                    && (isAdmin() || (
                      resource.data.createdBy == request.auth.uid
                      && resource.data.isSystem == false
                    ));
    }
```

- [ ] **Step 2: Commit**

```bash
git add firestore.rules
git commit -m "feat: allow reading a category if the reader is one of its creator's listmates"
```

---

### Task 2: Auth service — `updateListMateUids`

**Files:**
- Modify: `src/services/auth.js`
- Modify: `src/services/auth.real.js`
- Modify: `src/services/auth.mock.js`

**Interfaces:**
- Produces: `updateListMateUids(uid, listMateUids)` — async, writes `{ listMateUids }` (merged) to `users/{uid}` in the real implementation; no-op in the mock (the mock derives listmates on the fly in Task 5 instead of reading a stored field).

This mirrors the existing `upsertUserProfile` — a thin service wrapper with no dedicated unit test file of its own (same as `upsertUserProfile`, `subscribeToUserProfile`); it's covered by `AuthContext.test.jsx` in Task 3, which mocks this module and asserts the calls made to it.

- [ ] **Step 1: Add the real implementation**

In `src/services/auth.real.js`, add after `upsertUserProfile`:

```js
export async function updateListMateUids(uid, listMateUids) {
  await setDoc(
    doc(getFirebaseDb(), "users", uid),
    { listMateUids },
    { merge: true },
  );
}
```

(`doc`, `setDoc`, `getFirebaseDb` are already imported at the top of this file.)

- [ ] **Step 2: Add the mock implementation**

In `src/services/auth.mock.js`, add after `upsertUserProfile`:

```js
export async function updateListMateUids() {
  // No-op: the mock derives listmates on the fly from listsById in
  // mockStore.subscribeToCategories (see Task 5), so there is nothing to
  // persist here.
}
```

- [ ] **Step 3: Export it from the barrel**

In `src/services/auth.js`, change:

```js
export const {
  subscribeToAuthState,
  login,
  signup,
  logout,
  resetPassword,
  upsertUserProfile,
  subscribeToUserProfile,
} = impl;
```

to:

```js
export const {
  subscribeToAuthState,
  login,
  signup,
  logout,
  resetPassword,
  upsertUserProfile,
  subscribeToUserProfile,
  updateListMateUids,
} = impl;
```

- [ ] **Step 4: Commit**

```bash
git add src/services/auth.js src/services/auth.real.js src/services/auth.mock.js
git commit -m "feat: add updateListMateUids service function"
```

---

### Task 3: AuthContext — compute, expose, and persist `listMateUids`

**Files:**
- Modify: `src/contexts/AuthContext.jsx`
- Modify: `src/contexts/AuthContext.test.jsx`

**Interfaces:**
- Consumes: `subscribeToLists(uid, onNext, onError)` from `../services/lists` (existing, already used by `ListsContext`) — `onNext` is called with an object keyed by listId, each value having a `members: string[]` array. `updateListMateUids(uid, listMateUids)` from `../services/auth` (Task 2).
- Produces: `useAuth()` now also returns `listMateUids: string[]` (the current user's own computed list of uids they share at least one list with, excluding themselves).

- [ ] **Step 1: Write the failing tests**

In `src/contexts/AuthContext.test.jsx`, add `subscribeToLists` and `updateListMateUids` to the mocked modules and set up their default behavior:

```js
import { act, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  subscribeToAuthState,
  subscribeToUserProfile,
  updateListMateUids,
} from "../services/auth";
import { subscribeToLists } from "../services/lists";
import { AuthProvider, useAuth } from "./AuthContext";

vi.mock("../services/auth", () => ({
  subscribeToAuthState: vi.fn(),
  subscribeToUserProfile: vi.fn(),
  login: vi.fn(),
  signup: vi.fn(),
  logout: vi.fn(),
  resetPassword: vi.fn(),
  upsertUserProfile: vi.fn(),
  updateListMateUids: vi.fn(),
}));
vi.mock("../services/lists", () => ({
  subscribeToLists: vi.fn(),
}));

let latestAuthOnNext;
let latestProfileOnNext;
let latestListsOnNext;

beforeEach(() => {
  latestAuthOnNext = null;
  latestProfileOnNext = null;
  latestListsOnNext = null;

  subscribeToAuthState.mockReset();
  subscribeToAuthState.mockImplementation((onNext) => {
    latestAuthOnNext = onNext;
    return () => {};
  });

  subscribeToUserProfile.mockReset();
  subscribeToUserProfile.mockImplementation((uid, onNext) => {
    latestProfileOnNext = onNext;
    return () => {};
  });

  updateListMateUids.mockReset();

  subscribeToLists.mockReset();
  subscribeToLists.mockImplementation((uid, onNext) => {
    latestListsOnNext = onNext;
    return () => {};
  });
});
```

(This replaces the existing top-of-file imports/mock/beforeEach — keep `emitUser`, `emitProfile`, `Probe`, `renderProbe`, and the existing `describe("AuthContext role/catalog permission flags", ...)` block exactly as they are below this.)

Add a new probe and describe block at the end of the file:

```js
function ListMateProbe() {
  const { listMateUids } = useAuth();
  return <span data-testid="listMateUids">{listMateUids.join(",")}</span>;
}

describe("AuthContext listMateUids", () => {
  it("derives listMateUids from the user's list memberships and persists them", () => {
    render(
      <AuthProvider>
        <ListMateProbe />
      </AuthProvider>,
    );
    emitUser({ uid: "user-1", email: "alice@example.com" });
    act(() => {
      latestListsOnNext({
        "list-1": { members: ["user-1", "user-2", "user-3"] },
      });
    });

    expect(screen.getByTestId("listMateUids")).toHaveTextContent(
      "user-2,user-3",
    );
    expect(updateListMateUids).toHaveBeenCalledWith("user-1", [
      "user-2",
      "user-3",
    ]);
  });

  it("does not call updateListMateUids again when the derived set is unchanged", () => {
    render(
      <AuthProvider>
        <ListMateProbe />
      </AuthProvider>,
    );
    emitUser({ uid: "user-1", email: "alice@example.com" });
    act(() => {
      latestListsOnNext({ "list-1": { members: ["user-1", "user-2"] } });
    });
    updateListMateUids.mockClear();

    act(() => {
      latestListsOnNext({ "list-1": { members: ["user-1", "user-2"] } });
    });

    expect(updateListMateUids).not.toHaveBeenCalled();
  });

  it("clears listMateUids on logout", () => {
    render(
      <AuthProvider>
        <ListMateProbe />
      </AuthProvider>,
    );
    emitUser({ uid: "user-1", email: "alice@example.com" });
    act(() => {
      latestListsOnNext({ "list-1": { members: ["user-1", "user-2"] } });
    });
    expect(screen.getByTestId("listMateUids")).toHaveTextContent("user-2");

    emitUser(null);

    expect(screen.getByTestId("listMateUids")).toHaveTextContent("");
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/contexts/AuthContext.test.jsx`
Expected: FAIL — `listMateUids` is undefined on the context value (`useAuth()` doesn't return it yet), so `listMateUids.join` throws.

- [ ] **Step 3: Implement `listMateUids` in `AuthContext.jsx`**

Replace the full contents of `src/contexts/AuthContext.jsx` with:

```jsx
import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  login as authLogin,
  logout as authLogout,
  resetPassword as authResetPassword,
  signup as authSignup,
  subscribeToAuthState,
  subscribeToUserProfile,
  updateListMateUids,
  upsertUserProfile,
} from "../services/auth";
import { subscribeToLists } from "../services/lists";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState(null);
  const [passwordResetSent, setPasswordResetSent] = useState(false);
  const [profile, setProfile] = useState(null);
  const [listMateUids, setListMateUids] = useState([]);
  const listMateUidsRef = useRef([]);

  useEffect(() => {
    const unsubscribe = subscribeToAuthState((currentUser) => {
      setUser(currentUser);
      setLoading(false);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!user) {
      setProfile(null);
      return undefined;
    }
    const unsubscribe = subscribeToUserProfile(user.uid, setProfile);
    return unsubscribe;
  }, [user]);

  useEffect(() => {
    if (!user) {
      setListMateUids([]);
      listMateUidsRef.current = [];
      return undefined;
    }
    const unsubscribe = subscribeToLists(
      user.uid,
      (lists) => {
        const mateUids = [
          ...new Set(Object.values(lists).flatMap((l) => l.members)),
        ].filter((uid) => uid !== user.uid);
        const prev = listMateUidsRef.current;
        const changed =
          prev.length !== mateUids.length ||
          !prev.every((uid) => mateUids.includes(uid));
        if (changed) {
          listMateUidsRef.current = mateUids;
          setListMateUids(mateUids);
          updateListMateUids(user.uid, mateUids);
        }
      },
      (err) => console.error("Failed to sync list memberships:", err),
    );
    return unsubscribe;
  }, [user]);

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

  const isAdmin = profile?.role === "admin";

  const value = {
    user,
    loading,
    authError,
    passwordResetSent,
    isAdmin,
    listMateUids,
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

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/contexts/AuthContext.test.jsx`
Expected: PASS (all tests including the pre-existing `isAdmin` ones).

- [ ] **Step 5: Commit**

```bash
git add src/contexts/AuthContext.jsx src/contexts/AuthContext.test.jsx
git commit -m "feat: compute and persist listMateUids from the user's list memberships"
```

---

### Task 4: Real catalog service — listmate-aware `subscribeToCategories`

**Files:**
- Modify: `src/services/catalog.real.js`

**Interfaces:**
- Consumes: nothing new (still just `firebase/firestore` and `getFirebaseDb`).
- Produces: `subscribeToCategories(uid, listMateUids, onNext, onError)` — signature gains a second parameter, `listMateUids: string[]`, inserted before `onNext`. Merges three sources: own, system, and listmates' (chunked by 10, same pattern as `subscribeToCatalog` above it in this file).

No dedicated test file exists for `catalog.real.js` (same as today) — covered indirectly by `CatalogContext.test.jsx` (Task 6, which mocks this module) and the final e2e test (Task 7) exercising the equivalent mock implementation (Task 5).

- [ ] **Step 1: Replace `subscribeToCategories` in `src/services/catalog.real.js`**

Replace:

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
    [...ownDocs, ...systemDocs].forEach((d) => byId.set(d.id, d));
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

with:

```js
export function subscribeToCategories(uid, listMateUids, onNext, onError) {
  const db = getFirebaseDb();
  const col = collection(db, "catalogCategories");
  const ownQuery = query(col, where("createdBy", "==", uid));
  const systemQuery = query(col, where("isSystem", "==", true));

  const mateChunks = [];
  for (let i = 0; i < listMateUids.length; i += 10) {
    mateChunks.push(listMateUids.slice(i, i + 10));
  }

  let ownDocs = null;
  let systemDocs = null;
  const mateDocs = mateChunks.map(() => null);
  const emit = () => {
    if (ownDocs === null || systemDocs === null) return;
    if (mateDocs.some((docs) => docs === null)) return;
    const byId = new Map();
    [...ownDocs, ...systemDocs, ...mateDocs.flat()].forEach((d) =>
      byId.set(d.id, d),
    );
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
  const unsubMates = mateChunks.map((chunk, i) =>
    onSnapshot(
      query(col, where("createdBy", "in", chunk)),
      (snapshot) => {
        mateDocs[i] = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
        emit();
      },
      onError,
    ),
  );

  return () => {
    unsubOwn();
    unsubSystem();
    unsubMates.forEach((unsub) => unsub());
  };
}
```

- [ ] **Step 2: Commit**

```bash
git add src/services/catalog.real.js
git commit -m "feat: extend subscribeToCategories to include listmates' categories"
```

---

### Task 5: Mock store — listmate-aware `subscribeToCategories`

**Files:**
- Modify: `src/services/mockStore.js`
- Modify: `src/services/catalog.mock.js`
- Modify: `src/services/mockStore.test.js`

**Interfaces:**
- Produces: `mockStore.subscribeToCategories(uid, onNext)` (unchanged signature) now also includes categories created by any of `uid`'s current listmates, derived on the fly from `listsById` (no stored field needed in the mock — see the design doc's "Mock parity" section for why). Also now re-emits when list membership changes, not just when categories change. `catalog.mock.js`'s `subscribeToCategories(uid, listMateUids, onNext)` gains the same `listMateUids` parameter as the real implementation for interface parity, but ignores it.

- [ ] **Step 1: Write the failing tests**

In `src/services/mockStore.test.js`, replace the existing test:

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
```

with:

```js
  it("scopes categories to the requesting user's own, system, and listmates' categories", () => {
    const alice = store.findUserByEmail("alice@example.com");
    let aliceCategories;
    store.subscribeToCategories(alice.uid, (data) => {
      aliceCategories = data;
    });

    expect(aliceCategories.some((c) => c.name === "Mliečne")).toBe(true); // alice's own
    expect(aliceCategories.some((c) => c.name === "Novinky")).toBe(true); // isSystem
    // bob's own, non-system — but alice and bob are listmates via the
    // seeded "Nákup" list, so this is now visible to her
    expect(aliceCategories.some((c) => c.name === "Iné")).toBe(true);
  });

  it("excludes another user's private categories when they share no list", () => {
    let categories;
    store.subscribeToCategories("some-uid", (data) => {
      categories = data;
    });

    expect(categories.some((c) => c.name === "Mliečne")).toBe(false); // alice's own
    expect(categories.some((c) => c.name === "Iné")).toBe(false); // bob's own
    expect(categories.some((c) => c.name === "Novinky")).toBe(true); // isSystem
  });
```

In the `describe("mockStore lists and items", ...)` block, add a new test after `"shares a list with another user and can remove that share"`:

```js
  it("makes a shared user's private categories visible once they share a list, and hides them again once removed", () => {
    const alice = store.findUserByEmail("alice@example.com");
    const categoryId = store.createCategory("Súkromné", alice.uid, false);

    let carolCategories;
    store.subscribeToCategories("carol-uid", (data) => {
      carolCategories = data;
    });
    expect(carolCategories.some((c) => c.id === categoryId)).toBe(false);

    let aliceLists;
    store.subscribeToLists(alice.uid, (data) => {
      aliceLists = data;
    });
    store.createList(alice.uid, alice.email, "Nový súkromný zoznam");
    const listId = Object.keys(aliceLists).find(
      (id) => aliceLists[id].listName === "Nový súkromný zoznam",
    );
    store.shareList(listId, "carol-uid", "carol@example.com");

    expect(carolCategories.some((c) => c.id === categoryId)).toBe(true);

    store.removeShare(listId, "carol-uid");

    expect(carolCategories.some((c) => c.id === categoryId)).toBe(false);
  });
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/services/mockStore.test.js`
Expected: FAIL — the "Iné" visibility assertion is currently `false` for alice/listmates, and the new share/unshare test finds `carolCategories` never includes the new category.

- [ ] **Step 3: Implement the listmate-aware filter in `mockStore.js`**

In `src/services/mockStore.js`, add a helper above `subscribeToCatalog` (near the "---- Catalog ----" section):

```js
function getListMateUids(uid) {
  const mates = new Set();
  listsById.forEach((listData) => {
    if (listData.members.includes(uid)) {
      listData.members.forEach((memberUid) => {
        if (memberUid !== uid) mates.add(memberUid);
      });
    }
  });
  return mates;
}
```

Replace:

```js
export function subscribeToCategories(uid, onNext) {
  ensureStore();
  return catalogCategoriesTopic.subscribe(() => {
    onNext(
      [...catalogCategories.entries()]
        .filter(
          ([, category]) => category.createdBy === uid || category.isSystem,
        )
        .map(([id, category]) => ({ id, ...category })),
    );
  });
}
```

with:

```js
export function subscribeToCategories(uid, onNext) {
  ensureStore();
  const emit = () => {
    const mateUids = getListMateUids(uid);
    onNext(
      [...catalogCategories.entries()]
        .filter(
          ([, category]) =>
            category.createdBy === uid ||
            category.isSystem ||
            mateUids.has(category.createdBy),
        )
        .map(([id, category]) => ({ id, ...category })),
    );
  };
  const unsubCategories = catalogCategoriesTopic.subscribe(emit);
  const unsubLists = listsTopic.subscribe(emit);
  return () => {
    unsubCategories();
    unsubLists();
  };
}
```

- [ ] **Step 4: Update the mock catalog service wrapper for interface parity**

In `src/services/catalog.mock.js`, replace:

```js
export function subscribeToCategories(uid, onNext) {
  return store.subscribeToCategories(uid, onNext);
}
```

with:

```js
export function subscribeToCategories(uid, listMateUids, onNext) {
  return store.subscribeToCategories(uid, onNext);
}
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npx vitest run src/services/mockStore.test.js`
Expected: PASS (all tests including pre-existing ones).

- [ ] **Step 6: Commit**

```bash
git add src/services/mockStore.js src/services/mockStore.test.js src/services/catalog.mock.js
git commit -m "feat: derive listmate visibility on the fly in the mock catalog store"
```

---

### Task 6: CatalogContext — wire `listMateUids` through

**Files:**
- Modify: `src/contexts/CatalogContext.jsx`
- Modify: `src/contexts/CatalogContext.test.jsx`

**Interfaces:**
- Consumes: `listMateUids` from `useAuth()` (Task 3). `subscribeToCategories(uid, listMateUids, onNext, onError)` (Tasks 4/5's new signature).
- Produces: no change to `CatalogContext`'s exposed value shape — `categories` now transparently includes listmates' categories.

- [ ] **Step 1: Write the failing test**

In `src/contexts/CatalogContext.test.jsx`, update the `beforeEach`'s mock implementation:

```js
  subscribeToCategories.mockReset();
  subscribeToCategories.mockImplementation((uid, listMateUids, onNext) => {
    latestCategoriesOnNext = onNext;
    return () => {};
  });
```

(replaces the current `(uid, onNext) => {...}` two-arg form.)

Add a new describe block at the end of the file:

```js
describe("CatalogContext listMateUids wiring", () => {
  it("passes listMateUids from useAuth through to subscribeToCategories", () => {
    useAuth.mockReturnValue({
      user: { uid: "test-uid" },
      isAdmin: false,
      listMateUids: ["mate-1", "mate-2"],
    });
    render(
      <CatalogProvider>
        <div />
      </CatalogProvider>,
    );

    expect(subscribeToCategories).toHaveBeenCalledWith(
      "test-uid",
      ["mate-1", "mate-2"],
      expect.any(Function),
      expect.any(Function),
    );
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/contexts/CatalogContext.test.jsx`
Expected: FAIL on the new test (subscribeToCategories called with `(uid, onNext, onError)`, missing the `listMateUids` argument) — other tests should still pass since the mock implementation's positional rename doesn't change their behavior.

- [ ] **Step 3: Wire `listMateUids` into `CatalogContext.jsx`**

Change:

```js
  const { user, isAdmin } = useAuth();
```

to:

```js
  const { user, isAdmin, listMateUids } = useAuth();
```

Change the categories-subscription effect from:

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

to:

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
      listMateUids,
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
  }, [user, listMateUids]);
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/contexts/CatalogContext.test.jsx`
Expected: PASS (all tests).

- [ ] **Step 5: Run the full unit test suite**

Run: `npm test`
Expected: PASS — confirms nothing else in the suite broke.

- [ ] **Step 6: Commit**

```bash
git add src/contexts/CatalogContext.jsx src/contexts/CatalogContext.test.jsx
git commit -m "feat: pass listMateUids from AuthContext into the categories subscription"
```

---

### Task 7: Seed data + e2e regression coverage, version bump

**Files:**
- Modify: `src/services/mockStore.js` (seed data only)
- Modify: `e2e/list-category-grouping.spec.js`
- Modify: `package.json` (version bump)

**Interfaces:**
- Consumes: everything from Tasks 1–6.
- Produces: nothing new consumed elsewhere — this is the end-to-end verification task.

Note on scope: this task adds only what's actually testable via Playwright given how `dev:mock` works. Each browser context/tab in Playwright gets its own independent in-memory copy of the mock store (confirmed during this feature's investigation — logging out and back in, or opening a second `browser.newContext()`, does not share state with the original session). That means a "live" cross-session scenario (Alice renames a category, Bob's already-open tab updates without a reload) cannot be exercised through Playwright against this mock architecture — it's already correctly covered at the unit level by Task 5's `mockStore.test.js` tests, which exercise the same reactive topic-based code path directly within one JS context. Don't attempt to force a two-context Playwright test for that scenario.

- [ ] **Step 1: Give the seeded "Chlieb" item a `categoryId`**

In `src/services/mockStore.js`, the seed data currently creates the "Nákup" list's items without any `categoryId` (categorization used to be derived by text-matching before PR #93; the list items were never updated to carry the field). This also makes an existing test's comment factually true again (`list-category-grouping.spec.js`'s reassignment test already claims "Chlieb is seeded under alice's Pekáreň category," which isn't true today).

Change:

```js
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
```

to:

```js
  const nakupItems = new Map();
  nakupItems.set(nextId(), {
    listItemText: "Mlieko",
    listItemDone: true,
    createdAt: nextCreatedAt(),
  });
  const chliebId = nextId();
  nakupItems.set(chliebId, {
    listItemText: "Chlieb",
    listItemDone: false,
    createdAt: nextCreatedAt(),
  });
```

A few lines further down, the seed creates `pekarenId` (Alice's "Pekáreň" category). Change:

```js
  const pekarenId = nextId();
  catalogCategories.set(pekarenId, {
    name: "Pekáreň",
    createdBy: aliceUid,
    isSystem: false,
    createdAt: nextCreatedAt(),
  });
```

to:

```js
  const pekarenId = nextId();
  catalogCategories.set(pekarenId, {
    name: "Pekáreň",
    createdBy: aliceUid,
    isSystem: false,
    createdAt: nextCreatedAt(),
  });
  nakupItems.set(chliebId, {
    ...nakupItems.get(chliebId),
    categoryId: pekarenId,
  });
```

- [ ] **Step 2: Run the unit suite to confirm the seed change doesn't break anything**

Run: `npm test`
Expected: PASS. (Verified during design that no unit test asserts "Chlieb" is uncategorized or references its `categoryId`; the seed's `catalogItems` entry for "Chlieb" — used by `catalog-picker-counts.spec.js`'s count assertions — is a separate collection, unaffected by this change.)

- [ ] **Step 3: Add the e2e regression test**

In `e2e/list-category-grouping.spec.js`, add a new test inside the existing `test.describe("list view category grouping and reassignment", ...)` block, after the `"a non-owner shared-list member does not see the reassign-category control"` test:

```js
  test("a non-owner shared-list member sees the owner's assigned category, not Nezaradené", async ({
    page,
  }) => {
    await login(page, BOB);
    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    await expect(
      page.locator("text=Pekáreň").locator("xpath=..").getByText("Chlieb"),
    ).toBeVisible();
  });
```

- [ ] **Step 4: Run the e2e suite**

Run: `npm run test:e2e -- list-category-grouping`
Expected: PASS, including the new test and all pre-existing tests in this file.

- [ ] **Step 5: Bump the version**

In `package.json`, change `"version": "0.18.0"` to `"version": "0.19.0"`.

- [ ] **Step 6: Run the full unit + lint check**

Run: `npm test && npm run lint`
Expected: both PASS.

- [ ] **Step 7: Commit**

```bash
git add src/services/mockStore.js e2e/list-category-grouping.spec.js package.json
git commit -m "test: add e2e coverage for shared-list category visibility, seed a categorized item, bump version to 0.19.0"
```

---

## Self-Review Notes

- **Spec coverage:** core mechanism (Task 1, 3, 4/5), CatalogContext wiring (Task 6), mock parity (Task 5), scaling/chunking caveat (Task 4), UX walkthrough's "renames reflect live" claim (Task 5's mockStore-level test — see Task 7's note on why this can't also be an e2e test), migration/no-op (Task 3/2's absent-field handling) are all covered.
- **`catalogItems` untouched:** confirmed no task modifies `catalogItems`'s rule, service, or mock filtering — chip suggestions stay owner/system-only per the spec's explicit decision.
- **Type/signature consistency check:** `subscribeToCategories` now takes `(uid, listMateUids, onNext, onError)` consistently across `catalog.real.js` (Task 4), `catalog.mock.js` (Task 5), and its only caller `CatalogContext.jsx` (Task 6). `updateListMateUids(uid, listMateUids)` consistent across `auth.real.js`, `auth.mock.js`, `auth.js` barrel (Task 2), and its caller `AuthContext.jsx` (Task 3).
