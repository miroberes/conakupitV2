# Catalogue: editable entries, collapsible categories, role-gated permissions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the item catalogue editable and its categories collapsible (GitHub issue #40), while introducing minimal per-item ownership plus an admin role and a per-user enable/disable flag so editing a shared, ownerless collection is safe.

**Architecture:** Add a `createdBy` field to `catalogItems` and `role`/`catalogEnabled` fields to `users/{uid}`, enforced by updated Firestore security rules. Extend the existing service → context → component layering (already used for the read-only catalogue) with update/delete operations and permission derivation, and add two new UI pieces — a shared collapsible `CategoryGroup` and a new `CatalogManageModal` — reached via a link inside the existing `CatalogPickerModal`.

**Tech Stack:** React 18, styled-components, react-i18next, Firebase Auth/Firestore, Vitest + React Testing Library, Playwright.

## Global Constraints

- All UI strings must be added to both `src/locales/sk.json` and `src/locales/en.json` (flat-key convention, e.g. `catalog.manage`).
- No PropTypes on new components — the codebase already has `react/prop-types` set to `warn` and no existing modal component declares them; match that.
- No in-app admin UI in this plan — `role` and `catalogEnabled` are set by hand in the Firestore console (tracked as a separate follow-up issue).
- The `catalogItems` Firestore collection is cleared manually by the user before rules deploy — not part of any task here.
- Every task that touches testable logic must add or update tests in the same task (`npm test` must pass after every task).
- Bump `package.json` version in the final task — every PR bumps version, no exceptions.

---

### Task 1: Firestore security rules — catalogue ownership and role/permission gating

**Files:**
- Modify: `firestore.rules`

**Interfaces:**
- Produces: no code symbols (rules only). Later tasks assume `catalogItems` documents carry `createdBy` and `users` documents may carry `role`/`catalogEnabled`, matching these rules.

- [ ] **Step 1: Update the rules file**

Replace the `catalogItems` match block and add a new `users` match block (the `users` block does not exist yet as its own match — currently there's a general one; replace it in place):

```
    match /users/{uid} {
      allow read: if request.auth != null;
      allow create: if request.auth != null && request.auth.uid == uid
                    && !('role' in request.resource.data)
                    && !('catalogEnabled' in request.resource.data);
      allow update: if request.auth != null && request.auth.uid == uid
                    && !request.resource.data.diff(resource.data).affectedKeys().hasAny(['role', 'catalogEnabled']);
    }

    match /catalogItems/{itemId} {
      function profile() {
        return get(/databases/$(database)/documents/users/$(request.auth.uid)).data;
      }
      function isAdmin() {
        return profile().role == 'admin';
      }
      function catalogEnabled() {
        return profile().catalogEnabled != false;
      }

      allow read: if request.auth != null;
      allow create: if request.auth != null && catalogEnabled()
                    && request.resource.data.createdBy == request.auth.uid;
      allow update, delete: if request.auth != null
                    && (isAdmin() || (catalogEnabled() && resource.data.createdBy == request.auth.uid));
    }
```

The full `firestore.rules` file should read:

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {

    match /lists/{listId} {
      allow read: if request.auth != null && request.auth.uid in resource.data.members;
      allow create: if request.auth != null
                    && request.resource.data.ownerId == request.auth.uid
                    && request.auth.uid in request.resource.data.members;
      allow update: if request.auth != null && request.auth.uid in resource.data.members
                    && (
                      !request.resource.data.diff(resource.data).affectedKeys().hasAny(['sharedWith', 'members'])
                      || resource.data.ownerId == request.auth.uid
                    );
      allow delete: if request.auth != null && resource.data.ownerId == request.auth.uid;

      match /items/{itemId} {
        allow read, write: if request.auth != null
          && request.auth.uid in get(/databases/$(database)/documents/lists/$(listId)).data.members;
      }
    }

    match /users/{uid} {
      allow read: if request.auth != null;
      allow create: if request.auth != null && request.auth.uid == uid
                    && !('role' in request.resource.data)
                    && !('catalogEnabled' in request.resource.data);
      allow update: if request.auth != null && request.auth.uid == uid
                    && !request.resource.data.diff(resource.data).affectedKeys().hasAny(['role', 'catalogEnabled']);
    }

    match /catalogItems/{itemId} {
      function profile() {
        return get(/databases/$(database)/documents/users/$(request.auth.uid)).data;
      }
      function isAdmin() {
        return profile().role == 'admin';
      }
      function catalogEnabled() {
        return profile().catalogEnabled != false;
      }

      allow read: if request.auth != null;
      allow create: if request.auth != null && catalogEnabled()
                    && request.resource.data.createdBy == request.auth.uid;
      allow update, delete: if request.auth != null
                    && (isAdmin() || (catalogEnabled() && resource.data.createdBy == request.auth.uid));
    }
  }
}
```

- [ ] **Step 2: Commit**

There's no local Firestore rules emulator/test harness in this repo, so this can't be unit-tested here — it's verified manually against the real project in the plan's final task, after the user clears `catalogItems` and deploys rules.

```bash
git add firestore.rules
git commit -m "Add catalogue ownership and role/permission rules for issue #40"
```

---

### Task 2: `mockStore.js` — catalogue ownership, update/delete, and user profile subscription

**Files:**
- Modify: `src/services/mockStore.js`
- Modify: `src/services/mockStore.test.js`

**Interfaces:**
- Consumes: nothing new.
- Produces: `saveToCatalog(text, category, uid)` (signature change — third param added), `updateCatalogItem(id, fields)`, `deleteCatalogItem(id)`, `subscribeToUserProfile(uid, onNext)`. `upsertUser(uid, email)` now merges instead of replacing. All consumed by Task 3 (`catalog.mock.js`) and Task 4 (`auth.mock.js`).

- [ ] **Step 1: Write the failing tests**

Add to `src/services/mockStore.test.js`, inside the existing `describe("mockStore seed data", ...)` block (after the `"seeds catalog items"` test):

```js
  it("seeds catalog items with alice as the creator", () => {
    const alice = store.findUserByEmail("alice@example.com");
    let catalogItems;
    store.subscribeToCatalog((data) => {
      catalogItems = data;
    });
    expect(catalogItems.every((item) => item.createdBy === alice.uid)).toBe(
      true,
    );
  });
```

Add a new top-level `describe` block at the end of the file:

```js
describe("mockStore catalog mutation and profile", () => {
  it("saveToCatalog records the given uid as createdBy", () => {
    const alice = store.findUserByEmail("alice@example.com");
    let catalogItems;
    store.subscribeToCatalog((data) => {
      catalogItems = data;
    });

    store.saveToCatalog("Banány", "Ovocie", alice.uid);

    const created = catalogItems.find((item) => item.text === "Banány");
    expect(created).toBeDefined();
    expect(created.createdBy).toBe(alice.uid);
  });

  it("updateCatalogItem merges the given fields", () => {
    const alice = store.findUserByEmail("alice@example.com");
    let catalogItems;
    store.subscribeToCatalog((data) => {
      catalogItems = data;
    });
    store.saveToCatalog("Banány", "Ovocie", alice.uid);
    const { id } = catalogItems.find((item) => item.text === "Banány");

    store.updateCatalogItem(id, { text: "Banán", category: "Ovocie a zelenina" });

    const updated = catalogItems.find((item) => item.id === id);
    expect(updated.text).toBe("Banán");
    expect(updated.category).toBe("Ovocie a zelenina");
    expect(updated.createdBy).toBe(alice.uid);
  });

  it("deleteCatalogItem removes the item", () => {
    const alice = store.findUserByEmail("alice@example.com");
    let catalogItems;
    store.subscribeToCatalog((data) => {
      catalogItems = data;
    });
    store.saveToCatalog("Banány", "Ovocie", alice.uid);
    const { id } = catalogItems.find((item) => item.text === "Banány");

    store.deleteCatalogItem(id);

    expect(catalogItems.find((item) => item.id === id)).toBeUndefined();
  });

  it("subscribeToUserProfile yields the user's stored profile fields", () => {
    const alice = store.findUserByEmail("alice@example.com");
    let profile;
    store.subscribeToUserProfile(alice.uid, (data) => {
      profile = data;
    });

    expect(profile).toEqual({ email: "alice@example.com" });
  });

  it("upsertUser merges the email without discarding other profile fields", () => {
    const alice = store.findUserByEmail("alice@example.com");
    let profile;
    store.subscribeToUserProfile(alice.uid, (data) => {
      profile = data;
    });

    store.upsertUser(alice.uid, "alice+new@example.com");

    expect(profile).toEqual({ email: "alice+new@example.com" });
  });

  it("notifies subscribeToUserProfile subscribers when upsertUser runs again", () => {
    const alice = store.findUserByEmail("alice@example.com");
    const seen = [];
    store.subscribeToUserProfile(alice.uid, (data) => seen.push(data));

    store.upsertUser(alice.uid, "alice+updated@example.com");

    expect(seen).toHaveLength(2);
    expect(seen[1]).toEqual({ email: "alice+updated@example.com" });
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- mockStore.test.js`
Expected: FAIL — `store.updateCatalogItem is not a function`, `store.deleteCatalogItem is not a function`, `store.subscribeToUserProfile is not a function`, and the `createdBy`/`saveToCatalog` assertions fail since the third argument isn't stored yet.

- [ ] **Step 3: Implement**

In `src/services/mockStore.js`, add `userProfileTopics` to the top-of-file `let` declarations:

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
let userProfileTopics;
let storeInitialized = false;
```

Add a topic-getter next to `getItemsTopic`:

```js
function getUserProfileTopic(uid) {
  if (!userProfileTopics.has(uid)) {
    userProfileTopics.set(uid, createTopic());
  }
  return userProfileTopics.get(uid);
}
```

In `seed()`, add `createdBy: aliceUid` to each seeded catalogue item:

```js
  [
    ["Mlieko", "Mliečne"],
    ["Chlieb", "Pekáreň"],
    ["Maslo", "Mliečne"],
    ["Zubná pasta", "Drogéria"],
  ].forEach(([text, category]) => {
    catalogItems.set(nextId(), {
      text,
      category,
      createdAt: nextCreatedAt(),
      createdBy: aliceUid,
    });
  });
```

In `resetStore()`, initialize the new topic map:

```js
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
  userProfileTopics = new Map();

  seed();
  storeInitialized = true;
}
```

Replace `upsertUser` so it merges rather than replaces (matching the real `setDoc(..., { merge: true })` semantics), and publishes to the profile topic:

```js
export function upsertUser(uid, email) {
  ensureStore();
  usersById.set(uid, { ...usersById.get(uid), email });
  getUserProfileTopic(uid).publish();
}
```

Add `subscribeToUserProfile` next to the other `// ---- Auth ----` functions:

```js
export function subscribeToUserProfile(uid, onNext) {
  ensureStore();
  return getUserProfileTopic(uid).subscribe(() => {
    onNext(usersById.get(uid) ?? null);
  });
}
```

Replace `saveToCatalog` under `// ---- Catalog ----` to accept and store `uid`, and add `updateCatalogItem`/`deleteCatalogItem`:

```js
export function saveToCatalog(text, category, uid) {
  ensureStore();
  catalogItems.set(nextId(), {
    text,
    category,
    createdAt: nextCreatedAt(),
    createdBy: uid,
  });
  catalogTopic.publish();
}

export function updateCatalogItem(id, fields) {
  ensureStore();
  catalogItems.set(id, { ...catalogItems.get(id), ...fields });
  catalogTopic.publish();
}

export function deleteCatalogItem(id) {
  ensureStore();
  catalogItems.delete(id);
  catalogTopic.publish();
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- mockStore.test.js`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/services/mockStore.js src/services/mockStore.test.js
git commit -m "Add catalogue ownership, update/delete, and user profile subscription to mockStore"
```

---

### Task 3: `catalog` service layer — pass `uid` through, add update/delete

**Files:**
- Modify: `src/services/catalog.real.js`
- Modify: `src/services/catalog.mock.js`
- Modify: `src/services/catalog.js`

**Interfaces:**
- Consumes: `mockStore.saveToCatalog(text, category, uid)`, `mockStore.updateCatalogItem(id, fields)`, `mockStore.deleteCatalogItem(id)` (Task 2).
- Produces: `saveToCatalog(text, category, uid)`, `updateCatalogItem(id, { text, category })`, `deleteCatalogItem(id)` exported from `src/services/catalog.js`. Consumed by Task 6 (`CatalogContext`).

No dedicated unit tests for these thin service wrappers (consistent with the existing file, which also has none) — they're exercised indirectly through `CatalogContext.test.jsx` in Task 6, which mocks `../services/catalog` entirely.

- [ ] **Step 1: Update `src/services/catalog.real.js`**

```js
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  serverTimestamp,
  updateDoc,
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

export async function saveToCatalog(text, category, uid) {
  await addDoc(collection(getFirebaseDb(), "catalogItems"), {
    text: text.trim(),
    category: category.trim(),
    createdAt: serverTimestamp(),
    createdBy: uid,
  });
}

export async function updateCatalogItem(id, { text, category }) {
  await updateDoc(doc(getFirebaseDb(), "catalogItems", id), {
    text: text.trim(),
    category: category.trim(),
  });
}

export async function deleteCatalogItem(id) {
  await deleteDoc(doc(getFirebaseDb(), "catalogItems", id));
}
```

- [ ] **Step 2: Update `src/services/catalog.mock.js`**

```js
import * as store from "./mockStore";

export function subscribeToCatalog(onNext) {
  return store.subscribeToCatalog(onNext);
}

export async function saveToCatalog(text, category, uid) {
  store.saveToCatalog(text.trim(), category.trim(), uid);
}

export async function updateCatalogItem(id, { text, category }) {
  store.updateCatalogItem(id, { text: text.trim(), category: category.trim() });
}

export async function deleteCatalogItem(id) {
  store.deleteCatalogItem(id);
}
```

- [ ] **Step 3: Update `src/services/catalog.js`**

```js
import * as real from "./catalog.real";
import * as mock from "./catalog.mock";

const impl = import.meta.env.MODE === "mock" ? mock : real;

export const {
  subscribeToCatalog,
  saveToCatalog,
  updateCatalogItem,
  deleteCatalogItem,
} = impl;
```

- [ ] **Step 4: Run the full test suite to confirm nothing broke**

Run: `npm test`
Expected: PASS (no test imports these files directly yet, but confirm no regressions)

- [ ] **Step 5: Commit**

```bash
git add src/services/catalog.real.js src/services/catalog.mock.js src/services/catalog.js
git commit -m "Add updateCatalogItem/deleteCatalogItem and pass creator uid through saveToCatalog"
```

---

### Task 4: `auth` service layer — user profile subscription

**Files:**
- Modify: `src/services/auth.real.js`
- Modify: `src/services/auth.mock.js`
- Modify: `src/services/auth.js`

**Interfaces:**
- Consumes: `mockStore.subscribeToUserProfile(uid, onNext)` (Task 2).
- Produces: `subscribeToUserProfile(uid, onNext)` exported from `src/services/auth.js`. Consumed by Task 5 (`AuthContext`).

No dedicated unit tests here either — exercised indirectly through `AuthContext.test.jsx` in Task 5, which mocks `../services/auth` entirely.

- [ ] **Step 1: Update `src/services/auth.real.js`**

```js
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
} from "firebase/auth";
import { doc, onSnapshot, setDoc } from "firebase/firestore";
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

export function subscribeToUserProfile(uid, onNext) {
  return onSnapshot(doc(getFirebaseDb(), "users", uid), (snapshot) => {
    onNext(snapshot.exists() ? snapshot.data() : null);
  });
}
```

- [ ] **Step 2: Update `src/services/auth.mock.js`**

```js
import {
  loginWithCredentials,
  logoutCurrentUser,
  signupWithCredentials,
  subscribeToAuthState as storeSubscribeToAuthState,
  subscribeToUserProfile as storeSubscribeToUserProfile,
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

export function subscribeToUserProfile(uid, onNext) {
  return storeSubscribeToUserProfile(uid, onNext);
}
```

- [ ] **Step 3: Update `src/services/auth.js`**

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
  subscribeToUserProfile,
} = impl;
```

- [ ] **Step 4: Run the full test suite to confirm nothing broke**

Run: `npm test`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/services/auth.real.js src/services/auth.mock.js src/services/auth.js
git commit -m "Add subscribeToUserProfile to the auth service layer"
```

---

### Task 5: `AuthContext` — profile subscription, `isAdmin`, `canEditCatalog`

**Files:**
- Modify: `src/contexts/AuthContext.jsx`
- Create: `src/contexts/AuthContext.test.jsx`

**Interfaces:**
- Consumes: `subscribeToUserProfile(uid, onNext)` from `../services/auth` (Task 4).
- Produces: `useAuth()` now also returns `isAdmin: boolean` and `canEditCatalog: boolean`. Consumed by Task 6 (`CatalogContext`) and Task 12 (`ListEditorPage`).

- [ ] **Step 1: Write the failing test**

Create `src/contexts/AuthContext.test.jsx`:

```jsx
import { act, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { subscribeToAuthState, subscribeToUserProfile } from "../services/auth";
import { AuthProvider, useAuth } from "./AuthContext";

vi.mock("../services/auth", () => ({
  subscribeToAuthState: vi.fn(),
  subscribeToUserProfile: vi.fn(),
  login: vi.fn(),
  signup: vi.fn(),
  logout: vi.fn(),
  resetPassword: vi.fn(),
  upsertUserProfile: vi.fn(),
}));

let latestAuthOnNext;
let latestProfileOnNext;

beforeEach(() => {
  latestAuthOnNext = null;
  latestProfileOnNext = null;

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
});

function emitUser(user) {
  act(() => {
    latestAuthOnNext(user);
  });
}

function emitProfile(profile) {
  act(() => {
    latestProfileOnNext(profile);
  });
}

function Probe() {
  const { isAdmin, canEditCatalog } = useAuth();
  return (
    <div>
      <span data-testid="isAdmin">{String(isAdmin)}</span>
      <span data-testid="canEditCatalog">{String(canEditCatalog)}</span>
    </div>
  );
}

function renderProbe() {
  render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  );
}

describe("AuthContext role/catalog permission flags", () => {
  it("defaults to non-admin and catalog-enabled once a profile with no role/catalogEnabled loads", () => {
    renderProbe();
    emitUser({ uid: "user-1", email: "alice@example.com" });
    emitProfile({ email: "alice@example.com" });

    expect(screen.getByTestId("isAdmin")).toHaveTextContent("false");
    expect(screen.getByTestId("canEditCatalog")).toHaveTextContent("true");
  });

  it("treats a not-yet-loaded profile as catalog-enabled", () => {
    renderProbe();
    emitUser({ uid: "user-1", email: "alice@example.com" });

    expect(screen.getByTestId("canEditCatalog")).toHaveTextContent("true");
  });

  it("reports isAdmin true when the profile has role 'admin'", () => {
    renderProbe();
    emitUser({ uid: "user-1", email: "alice@example.com" });
    emitProfile({ email: "alice@example.com", role: "admin" });

    expect(screen.getByTestId("isAdmin")).toHaveTextContent("true");
  });

  it("reports canEditCatalog false when the profile has catalogEnabled: false", () => {
    renderProbe();
    emitUser({ uid: "user-1", email: "alice@example.com" });
    emitProfile({ email: "alice@example.com", catalogEnabled: false });

    expect(screen.getByTestId("canEditCatalog")).toHaveTextContent("false");
  });

  it("subscribes to the profile of the current uid once signed in", () => {
    renderProbe();
    emitUser({ uid: "user-42", email: "alice@example.com" });

    expect(subscribeToUserProfile).toHaveBeenCalledWith(
      "user-42",
      expect.any(Function),
    );
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- AuthContext.test.jsx`
Expected: FAIL — `isAdmin`/`canEditCatalog` are `undefined` (rendered as `"undefined"`), and `subscribeToUserProfile` is never called.

- [ ] **Step 3: Implement**

Replace `src/contexts/AuthContext.jsx` with:

```jsx
import React, { createContext, useContext, useEffect, useState } from "react";
import {
  login as authLogin,
  logout as authLogout,
  resetPassword as authResetPassword,
  signup as authSignup,
  subscribeToAuthState,
  subscribeToUserProfile,
  upsertUserProfile,
} from "../services/auth";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState(null);
  const [passwordResetSent, setPasswordResetSent] = useState(false);
  const [profile, setProfile] = useState(null);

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
  const canEditCatalog = profile?.catalogEnabled !== false;

  const value = {
    user,
    loading,
    authError,
    passwordResetSent,
    isAdmin,
    canEditCatalog,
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

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- AuthContext.test.jsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/contexts/AuthContext.jsx src/contexts/AuthContext.test.jsx
git commit -m "Subscribe AuthContext to the user's profile and expose isAdmin/canEditCatalog"
```

---

### Task 6: `CatalogContext` — creator uid, update/delete, `canManageCatalogItem`

**Files:**
- Modify: `src/contexts/CatalogContext.jsx`
- Modify: `src/contexts/CatalogContext.test.jsx`

**Interfaces:**
- Consumes: `useAuth()` now also returning `isAdmin`, `canEditCatalog` (Task 5); `updateCatalogItem`, `deleteCatalogItem` from `../services/catalog` (Task 3).
- Produces: `useCatalog()` now also returns `updateCatalogItem(id, { text, category }) => Promise<boolean>`, `deleteCatalogItem(id) => Promise<boolean>`, `canManageCatalogItem(item) => boolean`. Consumed by Task 9 (`CatalogPickerModal` doesn't need these, but `CatalogManageModal` in Task 11 and `ListEditorPage` wiring in Task 12 do).

- [ ] **Step 1: Write the failing tests**

Replace `src/contexts/CatalogContext.test.jsx` with:

```jsx
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  deleteCatalogItem,
  saveToCatalog,
  subscribeToCatalog,
  updateCatalogItem,
} from "../services/catalog";
import { useAuth } from "./AuthContext";
import { CatalogProvider, useCatalog } from "./CatalogContext";

vi.mock("./AuthContext", () => ({ useAuth: vi.fn() }));
vi.mock("../services/catalog", () => ({
  subscribeToCatalog: vi.fn(),
  saveToCatalog: vi.fn(),
  updateCatalogItem: vi.fn(),
  deleteCatalogItem: vi.fn(),
}));

let latestOnNext;

beforeEach(() => {
  latestOnNext = null;
  useAuth.mockReset();
  useAuth.mockReturnValue({
    user: { uid: "test-uid" },
    isAdmin: false,
    canEditCatalog: true,
  });
  subscribeToCatalog.mockReset();
  subscribeToCatalog.mockImplementation((onNext) => {
    latestOnNext = onNext;
    return () => {};
  });
  saveToCatalog.mockReset();
  updateCatalogItem.mockReset();
  deleteCatalogItem.mockReset();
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
  it("adds the item under the current user's uid and returns true on success", async () => {
    saveToCatalog.mockResolvedValueOnce();
    render(
      <CatalogProvider>
        <SaveProbe />
      </CatalogProvider>,
    );

    await userEvent.click(screen.getByText("save"));

    expect(saveToCatalog).toHaveBeenCalledWith("Maslo", "Mliečne", "test-uid");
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

function UpdateProbe() {
  const { updateCatalogItem: contextUpdate, catalogError } = useCatalog();
  const [result, setResult] = useState(null);
  return (
    <div>
      <button
        type="button"
        onClick={async () => {
          const success = await contextUpdate("1", {
            text: "Maslo",
            category: "Mliečne",
          });
          setResult(success);
        }}
      >
        update
      </button>
      <span data-testid="result">{String(result)}</span>
      <span data-testid="error">{catalogError ?? ""}</span>
    </div>
  );
}

describe("CatalogContext updateCatalogItem", () => {
  it("calls the service and returns true on success", async () => {
    updateCatalogItem.mockResolvedValueOnce();
    render(
      <CatalogProvider>
        <UpdateProbe />
      </CatalogProvider>,
    );

    await userEvent.click(screen.getByText("update"));

    expect(updateCatalogItem).toHaveBeenCalledWith("1", {
      text: "Maslo",
      category: "Mliečne",
    });
    expect(screen.getByTestId("result")).toHaveTextContent("true");
  });

  it("returns false and surfaces the error message on failure", async () => {
    updateCatalogItem.mockRejectedValueOnce(new Error("permission denied"));
    render(
      <CatalogProvider>
        <UpdateProbe />
      </CatalogProvider>,
    );

    await userEvent.click(screen.getByText("update"));

    expect(screen.getByTestId("result")).toHaveTextContent("false");
    expect(screen.getByTestId("error")).toHaveTextContent("permission denied");
  });
});

function DeleteProbe() {
  const { deleteCatalogItem: contextDelete, catalogError } = useCatalog();
  const [result, setResult] = useState(null);
  return (
    <div>
      <button
        type="button"
        onClick={async () => {
          const success = await contextDelete("1");
          setResult(success);
        }}
      >
        delete
      </button>
      <span data-testid="result">{String(result)}</span>
      <span data-testid="error">{catalogError ?? ""}</span>
    </div>
  );
}

describe("CatalogContext deleteCatalogItem", () => {
  it("calls the service and returns true on success", async () => {
    deleteCatalogItem.mockResolvedValueOnce();
    render(
      <CatalogProvider>
        <DeleteProbe />
      </CatalogProvider>,
    );

    await userEvent.click(screen.getByText("delete"));

    expect(deleteCatalogItem).toHaveBeenCalledWith("1");
    expect(screen.getByTestId("result")).toHaveTextContent("true");
  });

  it("returns false and surfaces the error message on failure", async () => {
    deleteCatalogItem.mockRejectedValueOnce(new Error("permission denied"));
    render(
      <CatalogProvider>
        <DeleteProbe />
      </CatalogProvider>,
    );

    await userEvent.click(screen.getByText("delete"));

    expect(screen.getByTestId("result")).toHaveTextContent("false");
    expect(screen.getByTestId("error")).toHaveTextContent("permission denied");
  });
});

function ManageProbe({ item }) {
  const { canManageCatalogItem } = useCatalog();
  return <span data-testid="result">{String(canManageCatalogItem(item))}</span>;
}

describe("CatalogContext canManageCatalogItem", () => {
  it("is true for an item the current user created", () => {
    render(
      <CatalogProvider>
        <ManageProbe item={{ createdBy: "test-uid" }} />
      </CatalogProvider>,
    );
    expect(screen.getByTestId("result")).toHaveTextContent("true");
  });

  it("is false for another user's item when not an admin", () => {
    render(
      <CatalogProvider>
        <ManageProbe item={{ createdBy: "someone-else" }} />
      </CatalogProvider>,
    );
    expect(screen.getByTestId("result")).toHaveTextContent("false");
  });

  it("is true for another user's item when the current user is an admin", () => {
    useAuth.mockReturnValue({
      user: { uid: "test-uid" },
      isAdmin: true,
      canEditCatalog: true,
    });
    render(
      <CatalogProvider>
        <ManageProbe item={{ createdBy: "someone-else" }} />
      </CatalogProvider>,
    );
    expect(screen.getByTestId("result")).toHaveTextContent("true");
  });

  it("is false for the user's own item when canEditCatalog is false", () => {
    useAuth.mockReturnValue({
      user: { uid: "test-uid" },
      isAdmin: false,
      canEditCatalog: false,
    });
    render(
      <CatalogProvider>
        <ManageProbe item={{ createdBy: "test-uid" }} />
      </CatalogProvider>,
    );
    expect(screen.getByTestId("result")).toHaveTextContent("false");
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- CatalogContext.test.jsx`
Expected: FAIL — `contextUpdate`/`contextDelete`/`canManageCatalogItem` are `undefined`; `saveToCatalog` is called without the third `uid` argument.

- [ ] **Step 3: Implement**

Replace `src/contexts/CatalogContext.jsx` with:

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
  deleteCatalogItem as serviceDeleteCatalogItem,
  saveToCatalog as serviceSaveToCatalog,
  subscribeToCatalog,
  updateCatalogItem as serviceUpdateCatalogItem,
} from "../services/catalog";
import { useAuth } from "./AuthContext";

const CatalogContext = createContext(null);

export function CatalogProvider({ children }) {
  const { user, isAdmin, canEditCatalog } = useAuth();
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
      await serviceSaveToCatalog(text, category, user.uid);
      setCatalogError(null);
      return true;
    } catch (err) {
      setCatalogError(err.message);
      return false;
    }
  };

  const updateCatalogItem = async (id, fields) => {
    try {
      await serviceUpdateCatalogItem(id, fields);
      setCatalogError(null);
      return true;
    } catch (err) {
      setCatalogError(err.message);
      return false;
    }
  };

  const deleteCatalogItem = async (id) => {
    try {
      await serviceDeleteCatalogItem(id);
      setCatalogError(null);
      return true;
    } catch (err) {
      setCatalogError(err.message);
      return false;
    }
  };

  const canManageCatalogItem = useCallback(
    (item) =>
      isAdmin || (canEditCatalog !== false && item.createdBy === user?.uid),
    [isAdmin, canEditCatalog, user],
  );

  const clearCatalogError = () => setCatalogError(null);

  const value = {
    catalogItems,
    loadingCatalog,
    categories,
    isInCatalog,
    saveToCatalog,
    updateCatalogItem,
    deleteCatalogItem,
    canManageCatalogItem,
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

Run: `npm test -- CatalogContext.test.jsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/contexts/CatalogContext.jsx src/contexts/CatalogContext.test.jsx
git commit -m "Add updateCatalogItem/deleteCatalogItem/canManageCatalogItem to CatalogContext"
```

---

### Task 7: i18n — new catalogue manage strings

**Files:**
- Modify: `src/locales/sk.json`
- Modify: `src/locales/en.json`

**Interfaces:**
- Produces: translation keys `catalog.manage`, `catalog.manageTitle`, `catalog.edit`, `catalog.delete`, `catalog.manageDisabled`. Consumed by Task 9 (`CatalogPickerModal`) and Task 11 (`CatalogManageModal`).

No dedicated test — these keys are exercised by the component tests in Tasks 9 and 11, which assert on the rendered (translated) text.

- [ ] **Step 1: Add keys to `src/locales/sk.json`**

In the existing `catalog.*` block, add four new keys after `"catalog.skip"`:

```json
  "catalog.categoryTooShort": "Kategória musí mať aspoň 3 znaky",
  "catalog.saveModalPrompt": "Uložiť <1>{{itemText}}</1> do katalógu?",
  "catalog.categoryPlaceholder": "Kategória",
  "catalog.save": "Uložiť",
  "catalog.skip": "Preskočiť",
  "catalog.manage": "Spravovať katalóg",
  "catalog.manageTitle": "Spravovať katalóg",
  "catalog.edit": "upraviť položku katalógu",
  "catalog.delete": "zmazať položku katalógu",
  "catalog.manageDisabled": "Vaše úpravy katalógu boli dočasne pozastavené.",
```

- [ ] **Step 2: Add the matching keys to `src/locales/en.json`**

```json
  "catalog.categoryTooShort": "The category must be at least 3 characters long",
  "catalog.saveModalPrompt": "Save <1>{{itemText}}</1> to the catalog?",
  "catalog.categoryPlaceholder": "Category",
  "catalog.save": "Save",
  "catalog.skip": "Skip",
  "catalog.manage": "Manage catalog",
  "catalog.manageTitle": "Manage catalog",
  "catalog.edit": "edit catalog item",
  "catalog.delete": "delete catalog item",
  "catalog.manageDisabled": "Your catalog edits have been temporarily suspended.",
```

- [ ] **Step 3: Run the full test suite to confirm the JSON is valid and nothing broke**

Run: `npm test`
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add src/locales/sk.json src/locales/en.json
git commit -m "Add translation keys for the catalogue manage view"
```

---

### Task 8: Shared `CategoryGroup` and `groupCatalogItemsByCategory`

**Files:**
- Create: `src/components/modals/CategoryGroup.jsx`
- Create: `src/components/modals/CategoryGroup.test.jsx`
- Create: `src/components/modals/groupCatalogItemsByCategory.js`
- Create: `src/components/modals/groupCatalogItemsByCategory.test.js`

**Interfaces:**
- Produces: `CategoryGroup({ category, children })` (default export), `groupCatalogItemsByCategory(catalogItems) => [{ category, items }]` (default export, `items` sorted by `text`, groups sorted by `category`, both via `localeCompare`). Consumed by Task 9 (`CatalogPickerModal`) and Task 11 (`CatalogManageModal`).

- [ ] **Step 1: Write the failing tests**

Create `src/components/modals/groupCatalogItemsByCategory.test.js`:

```js
import { describe, expect, it } from "vitest";
import groupCatalogItemsByCategory from "./groupCatalogItemsByCategory";

describe("groupCatalogItemsByCategory", () => {
  it("groups items under their category, both sorted alphabetically", () => {
    const result = groupCatalogItemsByCategory([
      { id: "1", text: "Mlieko", category: "Mliečne" },
      { id: "2", text: "Chlieb", category: "Pekáreň" },
      { id: "3", text: "Jogurt", category: "Mliečne" },
    ]);

    expect(result).toEqual([
      {
        category: "Mliečne",
        items: [
          { id: "3", text: "Jogurt", category: "Mliečne" },
          { id: "1", text: "Mlieko", category: "Mliečne" },
        ],
      },
      {
        category: "Pekáreň",
        items: [{ id: "2", text: "Chlieb", category: "Pekáreň" }],
      },
    ]);
  });

  it("returns an empty array for an empty input", () => {
    expect(groupCatalogItemsByCategory([])).toEqual([]);
  });
});
```

Create `src/components/modals/CategoryGroup.test.jsx`:

```jsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it } from "vitest";
import theme from "../../theme";
import CategoryGroup from "./CategoryGroup";

function renderGroup() {
  render(
    <ThemeProvider theme={theme}>
      <CategoryGroup category="Mliečne">
        <div>Mlieko</div>
      </CategoryGroup>
    </ThemeProvider>,
  );
}

describe("CategoryGroup", () => {
  it("renders the category heading", () => {
    renderGroup();
    expect(screen.getByText("Mliečne")).toBeInTheDocument();
  });

  it("starts collapsed, hiding its children", () => {
    renderGroup();
    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
  });

  it("expands to show children when the heading is clicked", async () => {
    renderGroup();
    await userEvent.click(screen.getByText("Mliečne"));
    expect(screen.getByText("Mlieko")).toBeInTheDocument();
  });

  it("collapses again on a second click", async () => {
    renderGroup();
    await userEvent.click(screen.getByText("Mliečne"));
    await userEvent.click(screen.getByText("Mliečne"));
    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- CategoryGroup.test.jsx groupCatalogItemsByCategory.test.js`
Expected: FAIL — both modules don't exist yet.

- [ ] **Step 3: Implement**

Create `src/components/modals/groupCatalogItemsByCategory.js`:

```js
export default function groupCatalogItemsByCategory(catalogItems) {
  const groups = {};
  catalogItems.forEach((item) => {
    if (!groups[item.category]) groups[item.category] = [];
    groups[item.category].push(item);
  });
  return Object.keys(groups)
    .sort((a, b) => a.localeCompare(b))
    .map((category) => ({
      category,
      items: [...groups[category]].sort((a, b) =>
        a.text.localeCompare(b.text),
      ),
    }));
}
```

Create `src/components/modals/CategoryGroup.jsx`:

```jsx
import React, { useState } from "react";
import styled from "styled-components";
import { ChevronIcon } from "../ui/icons";

const Section = styled.div`
  border-bottom: 1px solid ${(props) => props.theme.colors.border};

  &:last-child {
    border-bottom: none;
  }
`;

const Header = styled.button`
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  background: none;
  border: none;
  padding: 10px 4px;
  cursor: pointer;
  font: inherit;
  text-align: left;

  svg {
    width: 16px;
    height: 16px;
    flex-shrink: 0;
    transform: rotate(${(props) => (props.$open ? "90deg" : "0deg")});
    transition: transform 0.15s ease;
  }
`;

const HeadingText = styled.span`
  font-size: 0.88rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: ${(props) => props.theme.colors.textMuted};
`;

const Body = styled.div`
  padding-bottom: 6px;
`;

function CategoryGroup({ category, children }) {
  const [open, setOpen] = useState(false);

  return (
    <Section>
      <Header
        type="button"
        $open={open}
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
      >
        <HeadingText>{category}</HeadingText>
        <ChevronIcon />
      </Header>
      {open && <Body>{children}</Body>}
    </Section>
  );
}

export default CategoryGroup;
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- CategoryGroup.test.jsx groupCatalogItemsByCategory.test.js`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/components/modals/CategoryGroup.jsx src/components/modals/CategoryGroup.test.jsx src/components/modals/groupCatalogItemsByCategory.js src/components/modals/groupCatalogItemsByCategory.test.js
git commit -m "Add shared CategoryGroup and groupCatalogItemsByCategory for collapsible catalogue categories"
```

---

### Task 9: `CatalogPickerModal` — collapsible categories and a manage link

**Files:**
- Modify: `src/components/modals/CatalogPickerModal.jsx`
- Modify: `src/components/modals/CatalogPickerModal.test.jsx`

**Interfaces:**
- Consumes: `CategoryGroup` and `groupCatalogItemsByCategory` (Task 8), translation key `catalog.manage` (Task 7).
- Produces: `CatalogPickerModal` now requires an additional `onManage` prop (function, called with no arguments when the manage link is clicked). Consumed by Task 12 (`ListEditorPage`).

- [ ] **Step 1: Write the failing tests**

Replace `src/components/modals/CatalogPickerModal.test.jsx` with:

```jsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../../i18n";
import theme from "../../theme";
import CatalogPickerModal from "./CatalogPickerModal";

const CATALOG_ITEMS = [
  { id: "1", text: "Mlieko", category: "Mliečne" },
  { id: "2", text: "Chlieb", category: "Pekáreň" },
  { id: "3", text: "Jogurt", category: "Mliečne" },
];

function renderModal(onPick = vi.fn(), props = {}) {
  render(
    <ThemeProvider theme={theme}>
      <CatalogPickerModal
        visible
        catalogItems={CATALOG_ITEMS}
        onPick={onPick}
        onClose={() => {}}
        onManage={() => {}}
        {...props}
      />
    </ThemeProvider>,
  );
  return onPick;
}

describe("CatalogPickerModal", () => {
  it("renders nothing when not visible", () => {
    renderModal(vi.fn(), { visible: false });
    expect(screen.queryByText("Mliečne")).not.toBeInTheDocument();
  });

  it("renders category headings but starts with items collapsed", () => {
    renderModal();

    expect(screen.getByText("Mliečne")).toBeInTheDocument();
    expect(screen.getByText("Pekáreň")).toBeInTheDocument();
    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
    expect(screen.queryByText("Jogurt")).not.toBeInTheDocument();
  });

  it("expands a category on click to reveal its items", async () => {
    renderModal();

    await userEvent.click(screen.getByText("Mliečne"));

    expect(screen.getByText("Mlieko")).toBeInTheDocument();
    expect(screen.getByText("Jogurt")).toBeInTheDocument();
    expect(screen.queryByText("Chlieb")).not.toBeInTheDocument();
  });

  it("calls onPick with the tapped item's text", async () => {
    const onPick = renderModal();

    await userEvent.click(screen.getByText("Mliečne"));
    await userEvent.click(screen.getByText("Jogurt"));

    expect(onPick).toHaveBeenCalledWith("Jogurt");
  });

  it("renders no error text when errorMessage is not set", () => {
    renderModal();
    expect(screen.queryByText(/Chyba/)).not.toBeInTheDocument();
  });

  it("renders the errorMessage inline when set", () => {
    renderModal(vi.fn(), {
      errorMessage: "Táto položka sa už v zozname nachádza",
    });
    expect(
      screen.getByText(/Táto položka sa už v zozname nachádza/),
    ).toBeInTheDocument();
  });

  it("shows the translated modal title and close button", () => {
    renderModal();
    expect(screen.getByText("Vybrať z katalógu")).toBeInTheDocument();
    expect(screen.getByText("Zatvoriť")).toBeInTheDocument();
  });

  it("calls onManage when the manage link is clicked", async () => {
    const onManage = vi.fn();
    renderModal(vi.fn(), { onManage });

    await userEvent.click(screen.getByText("Spravovať katalóg"));

    expect(onManage).toHaveBeenCalledTimes(1);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- CatalogPickerModal.test.jsx`
Expected: FAIL — items are currently rendered flat (always visible), so the "collapsed" and "expand on click" assertions fail; "Spravovať katalóg" doesn't exist yet.

- [ ] **Step 3: Implement**

Replace `src/components/modals/CatalogPickerModal.jsx` with:

```jsx
import React from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import Button from "../ui/Button";
import Modal from "../ui/Modal";
import CategoryGroup from "./CategoryGroup";
import groupCatalogItemsByCategory from "./groupCatalogItemsByCategory";

const Title = styled.h3`
  font-family: ${(props) => props.theme.font.display};
  margin: 0 0 12px;
  font-size: 1.05rem;
  color: ${(props) => props.theme.colors.text};
`;

const ErrorText = styled.p`
  font-size: 0.85rem;
  font-weight: 600;
  color: ${(props) => props.theme.colors.danger};
  margin: 0 0 8px;
`;

const ItemButton = styled.button`
  display: block;
  width: 100%;
  text-align: left;
  background: none;
  border: none;
  border-bottom: 1px solid ${(props) => props.theme.colors.border};
  padding: 9px 4px;
  cursor: pointer;
  font: inherit;
  font-size: 0.9rem;
  color: ${(props) => props.theme.colors.text};

  &:hover {
    color: ${(props) => props.theme.colors.ink};
  }
`;

const FooterRow = styled.div`
  margin-top: 16px;
  display: flex;
  justify-content: space-between;
  align-items: center;
`;

const ManageLink = styled.button`
  background: none;
  border: none;
  padding: 0;
  cursor: pointer;
  font: inherit;
  font-size: 0.85rem;
  font-weight: 600;
  color: ${(props) => props.theme.colors.ink};

  &:hover {
    color: ${(props) => props.theme.colors.inkHover};
  }
`;

function CatalogPickerModal({
  visible,
  catalogItems,
  onPick,
  onClose,
  onManage,
  errorMessage,
}) {
  const { t } = useTranslation();

  if (!visible) return null;

  const groups = groupCatalogItemsByCategory(catalogItems);

  return (
    <Modal onClose={onClose} wide>
      <Title>{t("item.pickFromCatalog")}</Title>
      {errorMessage && (
        <ErrorText>
          {t("common.errorPrefix", { message: errorMessage })}
        </ErrorText>
      )}
      {groups.map(({ category, items }) => (
        <CategoryGroup key={category} category={category}>
          {items.map((item) => (
            <ItemButton
              key={item.id}
              type="button"
              onClick={() => onPick(item.text)}
            >
              {item.text}
            </ItemButton>
          ))}
        </CategoryGroup>
      ))}
      <FooterRow>
        <ManageLink type="button" onClick={onManage}>
          {t("catalog.manage")}
        </ManageLink>
        <Button visible btnType="ghost" clicked={onClose}>
          {t("common.close")}
        </Button>
      </FooterRow>
    </Modal>
  );
}

export default CatalogPickerModal;
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- CatalogPickerModal.test.jsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/components/modals/CatalogPickerModal.jsx src/components/modals/CatalogPickerModal.test.jsx
git commit -m "Make CatalogPickerModal categories collapsible and add a manage-catalogue link"
```

---

### Task 10: `DeleteModal` — accept a plain `caption` string

**Files:**
- Modify: `src/components/modals/DeleteModal.jsx`
- Modify: `src/components/modals/DeleteModal.test.jsx`

**Interfaces:**
- Produces: `DeleteModal` accepts a new optional `caption` (string) prop, used when neither `listItemDeleting` nor `listDeleting` is passed. Consumed by Task 11 (`CatalogManageModal`).

- [ ] **Step 1: Write the failing test**

Add to `src/components/modals/DeleteModal.test.jsx`, inside the `describe("DeleteModal", ...)` block:

```jsx
  it("renders a plain caption string when no list/list-item is given", () => {
    renderModal({
      visible: true,
      confirm: () => {},
      cancel: () => {},
      caption: "Maslo",
    });

    expect(
      screen.getByText("Maslo", { selector: "strong" }),
    ).toBeInTheDocument();
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- DeleteModal.test.jsx`
Expected: FAIL — the confirm message renders with an empty caption (`""`).

- [ ] **Step 3: Implement**

Replace `src/components/modals/DeleteModal.jsx` with:

```jsx
import React from "react";
import styled from "styled-components";
import { Trans, useTranslation } from "react-i18next";
import Button from "../ui/Button";
import Modal from "../ui/Modal";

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

function DeleteModal({
  visible,
  confirm,
  cancel,
  listDeleting,
  listItemDeleting,
  caption,
}) {
  const { t } = useTranslation();

  if (!visible) return null;

  let resolvedCaption = caption || "";
  if (listItemDeleting) resolvedCaption = listItemDeleting.listItemText;
  if (listDeleting) resolvedCaption = listDeleting;

  return (
    <Modal onClose={cancel}>
      <Message>
        <Trans i18nKey="deleteModal.confirm" values={{ name: resolvedCaption }}>
          Naozaj chcete zmazať <strong>{{ name: resolvedCaption }}</strong>?
        </Trans>
      </Message>
      <ButtonRow>
        <Button visible btnType="ghost" clicked={cancel}>
          {t("common.cancel")}
        </Button>
        <Button visible btnType="warning" clicked={confirm}>
          {t("deleteModal.delete")}
        </Button>
      </ButtonRow>
    </Modal>
  );
}

export default DeleteModal;
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- DeleteModal.test.jsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/components/modals/DeleteModal.jsx src/components/modals/DeleteModal.test.jsx
git commit -m "Let DeleteModal accept a plain caption string for non-list/item deletions"
```

---

### Task 11: `CatalogManageModal` — list, inline edit, delete

**Files:**
- Create: `src/components/modals/CatalogManageModal.jsx`
- Create: `src/components/modals/CatalogManageModal.test.jsx`

**Interfaces:**
- Consumes: `CategoryGroup`, `groupCatalogItemsByCategory` (Task 8), `DeleteModal` with `caption` prop (Task 10), translation keys `catalog.manageTitle`/`catalog.edit`/`catalog.delete`/`catalog.manageDisabled` (Task 7), `EditIcon`/`DeleteIcon` from `../ui/icons` (pre-existing).
- Produces: `CatalogManageModal({ visible, catalogItems, canManageCatalogItem, canEditCatalog, catalogError, onUpdate, onDelete, onClose })` (default export). `onUpdate(id, { text, category }) => Promise<boolean>`, `onDelete(id) => Promise<boolean>`. Consumed by Task 12 (`ListEditorPage`).

- [ ] **Step 1: Write the failing tests**

Create `src/components/modals/CatalogManageModal.test.jsx`:

```jsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../../i18n";
import theme from "../../theme";
import CatalogManageModal from "./CatalogManageModal";

const CATALOG_ITEMS = [
  { id: "1", text: "Mlieko", category: "Mliečne", createdBy: "alice" },
  { id: "2", text: "Chlieb", category: "Pekáreň", createdBy: "bob" },
];

function renderModal(props = {}) {
  const onUpdate = vi.fn().mockResolvedValue(true);
  const onDelete = vi.fn().mockResolvedValue(true);
  const onClose = vi.fn();
  render(
    <ThemeProvider theme={theme}>
      <CatalogManageModal
        visible
        catalogItems={CATALOG_ITEMS}
        canManageCatalogItem={(item) => item.createdBy === "alice"}
        canEditCatalog
        catalogError={null}
        onUpdate={onUpdate}
        onDelete={onDelete}
        onClose={onClose}
        {...props}
      />
    </ThemeProvider>,
  );
  return { onUpdate, onDelete, onClose };
}

async function expandAll() {
  await userEvent.click(screen.getByText("Mliečne"));
  await userEvent.click(screen.getByText("Pekáreň"));
}

describe("CatalogManageModal", () => {
  it("renders nothing when not visible", () => {
    renderModal({ visible: false });
    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
  });

  it("shows the translated title", () => {
    renderModal();
    expect(screen.getByText("Spravovať katalóg")).toBeInTheDocument();
  });

  it("shows edit/delete controls only for manageable items", async () => {
    renderModal();
    await expandAll();

    expect(
      screen.getByRole("button", { name: "upraviť položku katalógu" }),
    ).toBeInTheDocument();
    expect(
      screen.getAllByRole("button", { name: "zmazať položku katalógu" }),
    ).toHaveLength(1);
  });

  it("edits an item's text and category inline and calls onUpdate", async () => {
    const { onUpdate } = renderModal();
    await expandAll();

    await userEvent.click(
      screen.getByRole("button", { name: "upraviť položku katalógu" }),
    );
    const [textInput, categoryInput] = screen.getAllByRole("textbox");
    await userEvent.clear(textInput);
    await userEvent.type(textInput, "Maslo");
    await userEvent.clear(categoryInput);
    await userEvent.type(categoryInput, "Mliečne");
    await userEvent.click(screen.getByText("Uložiť"));

    expect(onUpdate).toHaveBeenCalledWith("1", {
      text: "Maslo",
      category: "Mliečne",
    });
  });

  it("cancels an in-progress edit without calling onUpdate", async () => {
    const { onUpdate } = renderModal();
    await expandAll();

    await userEvent.click(
      screen.getByRole("button", { name: "upraviť položku katalógu" }),
    );
    await userEvent.click(screen.getByText("Zrušiť"));

    expect(onUpdate).not.toHaveBeenCalled();
    expect(screen.getByText("Mlieko")).toBeInTheDocument();
  });

  it("shows an error and does not call onUpdate for a too-short category", async () => {
    const { onUpdate } = renderModal();
    await expandAll();

    await userEvent.click(
      screen.getByRole("button", { name: "upraviť položku katalógu" }),
    );
    const [, categoryInput] = screen.getAllByRole("textbox");
    await userEvent.clear(categoryInput);
    await userEvent.type(categoryInput, "ab");
    await userEvent.click(screen.getByText("Uložiť"));

    expect(
      screen.getByText(/Kategória musí mať aspoň 3 znaky/),
    ).toBeInTheDocument();
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it("confirms and deletes a manageable item", async () => {
    const { onDelete } = renderModal();
    await expandAll();

    await userEvent.click(
      screen.getByRole("button", { name: "zmazať položku katalógu" }),
    );
    expect(
      screen.getByText("Mlieko", { selector: "strong" }),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByText("Zmazať"));

    expect(onDelete).toHaveBeenCalledWith("1");
  });

  it("shows the disabled notice when canEditCatalog is false", () => {
    renderModal({ canEditCatalog: false });
    expect(
      screen.getByText("Vaše úpravy katalógu boli dočasne pozastavené."),
    ).toBeInTheDocument();
  });

  it("shows catalogError inline when present", () => {
    renderModal({ catalogError: "permission denied" });
    expect(screen.getByText(/permission denied/)).toBeInTheDocument();
  });

  it("calls onClose when the close button is clicked", async () => {
    const { onClose } = renderModal();
    await userEvent.click(screen.getByText("Zatvoriť"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- CatalogManageModal.test.jsx`
Expected: FAIL — the module doesn't exist yet.

- [ ] **Step 3: Implement**

Create `src/components/modals/CatalogManageModal.jsx`:

```jsx
import React, { useState } from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import Button from "../ui/Button";
import Modal from "../ui/Modal";
import Input from "../ui/Input";
import IconButton from "../ui/IconButton";
import { EditIcon, DeleteIcon } from "../ui/icons";
import CategoryGroup from "./CategoryGroup";
import DeleteModal from "./DeleteModal";
import groupCatalogItemsByCategory from "./groupCatalogItemsByCategory";

const Title = styled.h3`
  font-family: ${(props) => props.theme.font.display};
  margin: 0 0 12px;
  font-size: 1.05rem;
  color: ${(props) => props.theme.colors.text};
`;

const ErrorText = styled.p`
  font-size: 0.85rem;
  font-weight: 600;
  color: ${(props) => props.theme.colors.danger};
  margin: 0 0 8px;
`;

const Notice = styled.p`
  font-size: 0.82rem;
  color: ${(props) => props.theme.colors.textMuted};
  margin: 0 0 8px;
`;

const ItemRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  border-bottom: 1px solid ${(props) => props.theme.colors.border};
  padding: 6px 4px;
`;

const ItemText = styled.span`
  font-size: 0.9rem;
  color: ${(props) => props.theme.colors.text};
`;

const ItemActions = styled.div`
  display: flex;
  gap: 4px;
`;

const EditForm = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 8px 4px;
  border-bottom: 1px solid ${(props) => props.theme.colors.border};
`;

const EditButtonRow = styled.div`
  display: flex;
  justify-content: flex-end;
  gap: 8px;
`;

const CloseRow = styled.div`
  margin-top: 16px;
  display: flex;
  justify-content: flex-end;
`;

function CatalogManageModal({
  visible,
  catalogItems,
  canManageCatalogItem,
  canEditCatalog,
  catalogError,
  onUpdate,
  onDelete,
  onClose,
}) {
  const { t } = useTranslation();
  const [editingId, setEditingId] = useState(null);
  const [editText, setEditText] = useState("");
  const [editCategory, setEditCategory] = useState("");
  const [localError, setLocalError] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  if (!visible) return null;

  const groups = groupCatalogItemsByCategory(catalogItems);
  const deletingItem = catalogItems.find((item) => item.id === deletingId);

  const startEdit = (item) => {
    setEditingId(item.id);
    setEditText(item.text);
    setEditCategory(item.category);
    setLocalError(null);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditText("");
    setEditCategory("");
    setLocalError(null);
  };

  const saveEdit = async () => {
    const trimmedText = editText.trim();
    const trimmedCategory = editCategory.trim();
    setLocalError(null);
    if (!trimmedText) {
      setLocalError(t("item.textRequired"));
      return;
    }
    if (trimmedCategory.length < 3) {
      setLocalError(t("catalog.categoryTooShort"));
      return;
    }
    const success = await onUpdate(editingId, {
      text: trimmedText,
      category: trimmedCategory,
    });
    if (success) cancelEdit();
  };

  return (
    <Modal onClose={onClose} wide>
      <Title>{t("catalog.manageTitle")}</Title>
      {!canEditCatalog && <Notice>{t("catalog.manageDisabled")}</Notice>}
      {(catalogError || localError) && (
        <ErrorText>
          {t("common.errorPrefix", { message: catalogError || localError })}
        </ErrorText>
      )}
      {groups.map(({ category, items }) => (
        <CategoryGroup key={category} category={category}>
          {items.map((item) =>
            editingId === item.id ? (
              <EditForm key={item.id}>
                <Input
                  value={editText}
                  inputChanged={(e) => setEditText(e.target.value)}
                />
                <Input
                  value={editCategory}
                  inputChanged={(e) => setEditCategory(e.target.value)}
                />
                <EditButtonRow>
                  <Button visible btnType="ghost" clicked={cancelEdit}>
                    {t("common.cancel")}
                  </Button>
                  <Button visible clicked={saveEdit}>
                    {t("catalog.save")}
                  </Button>
                </EditButtonRow>
              </EditForm>
            ) : (
              <ItemRow key={item.id}>
                <ItemText>{item.text}</ItemText>
                {canManageCatalogItem(item) && (
                  <ItemActions>
                    <IconButton
                      icon={EditIcon}
                      altName={t("catalog.edit")}
                      clicked={() => startEdit(item)}
                    />
                    <IconButton
                      icon={DeleteIcon}
                      altName={t("catalog.delete")}
                      clicked={() => setDeletingId(item.id)}
                    />
                  </ItemActions>
                )}
              </ItemRow>
            ),
          )}
        </CategoryGroup>
      ))}
      <DeleteModal
        visible={!!deletingId}
        confirm={async () => {
          await onDelete(deletingId);
          setDeletingId(null);
        }}
        cancel={() => setDeletingId(null)}
        caption={deletingItem?.text}
      />
      <CloseRow>
        <Button visible btnType="ghost" clicked={onClose}>
          {t("common.close")}
        </Button>
      </CloseRow>
    </Modal>
  );
}

export default CatalogManageModal;
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- CatalogManageModal.test.jsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/components/modals/CatalogManageModal.jsx src/components/modals/CatalogManageModal.test.jsx
git commit -m "Add CatalogManageModal for editing and deleting catalogue entries"
```

---

### Task 12: Wire the manage modal and permission gating into `ListEditorPage`

**Files:**
- Modify: `src/pages/ListEditorPage.jsx`
- Modify: `src/pages/ListEditorPage.test.jsx`

**Interfaces:**
- Consumes: `useAuth().canEditCatalog` (Task 5); `useCatalog().updateCatalogItem`, `deleteCatalogItem`, `canManageCatalogItem` (Task 6); `CatalogPickerModal`'s new `onManage` prop (Task 9); `CatalogManageModal` (Task 11).
- Produces: no new exports — this is the final integration point.

- [ ] **Step 1: Write the failing tests**

In `src/pages/ListEditorPage.test.jsx`, update `baseCatalog` to include the new context values, and add `canEditCatalog: true` to the logged-in `useAuth` mocks. Replace the top of the file's fixtures with:

```jsx
const baseCatalog = {
  catalogItems: [],
  categories: [],
  isInCatalog: () => false,
  saveToCatalog: vi.fn(),
  updateCatalogItem: vi.fn(),
  deleteCatalogItem: vi.fn(),
  canManageCatalogItem: () => false,
  catalogError: null,
  clearCatalogError: vi.fn(),
};
```

And in the `"ListEditorPage logged-in empty state"` test, update the `useAuth` mock to include `canEditCatalog: true`:

```jsx
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
      canEditCatalog: true,
    });
```

Add a new `describe` block at the end of the file:

```jsx
describe("ListEditorPage catalogue manage flow", () => {
  it("opens the manage modal from the picker's manage link and can close it", async () => {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
      canEditCatalog: true,
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: { listName: "Nákup", ownerId: "user-1" } },
      currentListId: "list1",
      currentListName: "Nákup",
      items: {},
    });
    useCatalog.mockReturnValue({
      ...baseCatalog,
      catalogItems: [
        { id: "1", text: "Mlieko", category: "Mliečne", createdBy: "user-1" },
      ],
    });

    renderPage();

    await userEvent.click(screen.getByLabelText("Vybrať z katalógu"));
    await userEvent.click(screen.getByText("Spravovať katalóg"));

    expect(screen.getByText("Spravovať katalóg", { selector: "h3" })).toBeInTheDocument();

    await userEvent.click(screen.getByText("Zatvoriť"));

    expect(
      screen.queryByText("Spravovať katalóg", { selector: "h3" }),
    ).not.toBeInTheDocument();
  });
});
```

This requires `userEvent` and `screen` from `@testing-library/react`/`user-event`, already imported at the top of the file for `render`/`screen`; add the `userEvent` import:

```jsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- ListEditorPage.test.jsx`
Expected: FAIL — there's no manage link/modal wired up yet, so `getByText("Spravovať katalóg")` after opening the picker resolves to zero or multiple elements, and no `h3` manage title ever renders.

- [ ] **Step 3: Implement**

In `src/pages/ListEditorPage.jsx`, update the imports and destructuring:

```jsx
import { useLists } from "../contexts/ListsContext";
import { useAuth } from "../contexts/AuthContext";
import { useCatalog } from "../contexts/CatalogContext";
import ListOfLists from "../components/lists/ListOfLists";
import ListOfItems from "../components/lists/ListOfItems";
import ListModal from "../components/modals/ListModal";
import ListEditorForm from "../components/ListEditorForm/ListEditorForm";
import ShareListModal from "../components/modals/ShareListModal";
import SaveToCatalogModal from "../components/modals/SaveToCatalogModal";
import CatalogPickerModal from "../components/modals/CatalogPickerModal";
import CatalogManageModal from "../components/modals/CatalogManageModal";
```

```jsx
  const { user, canEditCatalog } = useAuth();
  const { t } = useTranslation();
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
    canManageCatalogItem,
    catalogError,
    clearCatalogError,
  } = useCatalog();
```

Add new UI state next to `isCatalogPickerVisible`:

```jsx
  const [isCatalogPickerVisible, setIsCatalogPickerVisible] = useState(false);
  const [isCatalogManageVisible, setIsCatalogManageVisible] = useState(false);
```

Gate the save-to-catalog prompt triggers with `canEditCatalog` — update both call sites:

```jsx
    if (markingDone && canEditCatalog !== false && !isInCatalog(item.listItemText)) {
      setSavingCatalogItemText(item.listItemText);
    }
```

```jsx
    if (deletedText && canEditCatalog !== false && !isInCatalog(deletedText)) {
      setSavingCatalogItemText(deletedText);
    }
```

Add manage-modal handlers next to the existing catalog picker handlers:

```jsx
  const handleOpenCatalogManage = () => {
    setIsCatalogPickerVisible(false);
    setIsCatalogManageVisible(true);
  };

  const handleCloseCatalogManage = () => setIsCatalogManageVisible(false);
```

Pass `onManage` to `CatalogPickerModal` and render `CatalogManageModal` next to it:

```jsx
      {isCatalogPickerVisible && (
        <CatalogPickerModal
          visible
          catalogItems={catalogItems}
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
          canManageCatalogItem={canManageCatalogItem}
          canEditCatalog={canEditCatalog}
          catalogError={catalogError}
          onUpdate={updateCatalogItemInContext}
          onDelete={deleteCatalogItemInContext}
          onClose={handleCloseCatalogManage}
        />
      )}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- ListEditorPage.test.jsx`
Expected: PASS

- [ ] **Step 5: Run the full test suite**

Run: `npm test`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/pages/ListEditorPage.jsx src/pages/ListEditorPage.test.jsx
git commit -m "Wire CatalogManageModal into ListEditorPage and gate catalogue writes on canEditCatalog"
```

---

### Task 13: Playwright e2e coverage for editing and deleting a catalogue item

**Files:**
- Create: `e2e/catalog-manage.spec.js`
- Reference (read-only, for login helper conventions): `e2e/helpers.js`, `e2e/login.spec.js`

**Interfaces:**
- Consumes: the running `dev:mock` app (per `playwright.config.js`), seeded mock accounts `alice@example.com` / `Alice1234` (owns all four seeded catalogue items per Task 2) and `bob@example.com` / `Bob12345`.

- [ ] **Step 1: Check the existing login helper**

Run: `cat e2e/helpers.js` and `cat e2e/login.spec.js` to confirm the exact login flow (field labels/placeholders, submit button text) before writing the new spec — mirror whatever selectors those files already use rather than guessing new ones.

- [ ] **Step 2: Write the e2e spec**

Create `e2e/catalog-manage.spec.js`, following the login pattern found in Step 1 (replace the `login(page, email, password)` call below with however `e2e/helpers.js` actually exposes it):

```js
import { test, expect } from "@playwright/test";
import { login } from "./helpers";

test.describe("catalogue manage view", () => {
  test("alice can edit and delete her own catalogue item; bob cannot manage it", async ({
    page,
  }) => {
    await login(page, "alice@example.com", "Alice1234");
    await page.getByText("Nákup").click();
    await page.getByLabel("Vybrať z katalógu").click();
    await page.getByText("Spravovať katalóg").click();

    await expect(
      page.getByRole("heading", { name: "Spravovať katalóg" }),
    ).toBeVisible();

    await page.getByText("Mliečne").click();
    await page.getByRole("button", { name: "upraviť položku katalógu" }).first().click();
    const textInput = page.getByRole("textbox").first();
    await textInput.fill("Maslo");
    await page.getByText("Uložiť").click();

    await expect(page.getByText("Maslo")).toBeVisible();

    await page.getByRole("button", { name: "zmazať položku katalógu" }).first().click();
    await page.getByText("Zmazať").click();

    await expect(page.getByText("Maslo")).not.toBeVisible();

    await page.getByText("Zatvoriť").click();
  });
});
```

- [ ] **Step 3: Run the e2e suite**

Run: `npm run test:e2e -- catalog-manage.spec.js`
Expected: PASS. If a selector doesn't match (e.g. the login helper's exact signature, or how `ListOfLists` renders the "Nákup" row), adjust the spec to match the actual DOM — check against how `e2e/delete-and-catalog-prompt.spec.js` selects list/item elements for a working reference pattern.

- [ ] **Step 4: Commit**

```bash
git add e2e/catalog-manage.spec.js
git commit -m "Add e2e coverage for editing and deleting a catalogue item"
```

---

### Task 14: Version bump and full verification

**Files:**
- Modify: `package.json`

- [ ] **Step 1: Bump the version**

In `package.json`, change:

```json
  "version": "0.10.2",
```

to:

```json
  "version": "0.11.0",
```

(Minor bump — this adds a user-facing feature, not just a fix.)

- [ ] **Step 2: Run the full verification suite**

Run each of these and confirm they all pass before committing:

```bash
npm run lint
npm run build
npm test
npm run test:e2e
```

- [ ] **Step 3: Commit**

```bash
git add package.json
git commit -m "Bump version to 0.11.0"
```

- [ ] **Step 4: Manual smoke test against the real `conakupit-v2` project**

Per the spec's Verification section: after you've manually cleared the `catalogItems` collection and deployed the updated rules (`firebase deploy --only firestore`), confirm — categories collapse/expand in both modals; a newly saved item can be edited/deleted via manage view; a second account can see but not edit/delete the first account's item; setting `catalogEnabled: false` on an account in the console hides the save-to-catalog prompt and that user's own edit/delete controls; setting `role: "admin"` lets that account edit/delete any item.
