# User nickname adoption Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace every place the app currently discloses a user's raw email to other list members with a user-chosen, unique **nickname**, per `docs/superpowers/specs/2026-08-08-user-nickname-adoption-design.md` (issue #178).

**Architecture:** A new mandatory `users/{uid}.nickname` field plus a `nicknames/{normalizedKey}` reservation collection enforce app-wide uniqueness via Firestore rules (no Cloud Functions). Nickname collection happens at signup, via a blocking per-account gate for pre-existing accounts, and via an edit card on `ProfilePage`. Historical log fields (`doneBy`/`undoneBy`, note authorship) snapshot the nickname at write time and never get rewritten; current-state fields (`ownerEmail`, `sharedWith` values) stop being denormalized entirely and switch to a live `getDoc` lookup at render time via a shared hook.

**Tech Stack:** React 18, Firebase Auth + Firestore, styled-components, react-i18next, Vitest + Testing Library, Playwright (`dev:mock`).

## Global Constraints

- Nickname format: 2–20 chars, letters/numbers/spaces, including Slovak diacritics. Validated client-side (full character set) and defense-in-depth at the rules level (type + length only).
- `normalizedKey` = nickname lowercased, diacritic-folded, whitespace-collapsed — this is what collides ("Miro" vs "míro") and what's used as the `nicknames/{key}` doc ID.
- Uniqueness is rules-enforced (`resource == null` on create), not just client-checked. No Cloud Functions.
- Historical fields (`doneBy`/`undoneBy[]`, `notes/{id}.createdByNickname`) snapshot nickname at write time; editing a nickname later never rewrites past entries. Pre-existing entries keep `email`/`createdByEmail` forever and fall back to `entry.nickname ?? entry.email.split("@")[0]` at render time (same local-part treatment used everywhere else — this also applies to `NotesModal`, which previously showed the *full* email, tightening that exposure for old data too).
- Current-state fields (`lists.ownerEmail`, `sharedWith` values) are dropped entirely; owner/member display switches to a live per-uid `getDoc(users/{uid})` lookup at render time.
- `mockStore.js` must implement the same semantics (reject on taken normalized key, treat missing `nickname` as gated) so the full flow is exercisable under `dev:mock`/Playwright.
- No Firestore rules-emulator tests (no precedent in this repo).
- Normal deploy — no maintenance window, no `backup:firestore` run.
- `package.json` version bump included in this PR (0.22.40 → 0.22.41).
- Every new/changed behavior needs a test; `sk.json`/`en.json` must stay key-parity (`locales.test.js`).

## Pre-existing bug fixed as a side effect

`AuthContext.jsx`'s exported `value` object never actually included `profile` — only the internal `useState` variable existed. `ProfilePage.jsx` already destructures `profile` from `useAuth()` (for its resume-deletion/allDataDeleted views), but against the real provider this has always been `undefined`; only `ProfilePage.test.jsx`'s wholesale mock of `useAuth` made those code paths look tested. This plan's `AuthContext` task (Task 5) adds `profile`/`profileLoaded` to the exposed value (needed for the nickname gate anyway), which incidentally makes `ProfilePage`'s deletion-resume views work for the first time. Flagged here since it's a real behavior change beyond this feature's stated scope, even though it's an unavoidable prerequisite.

---

### Task 1: Nickname validation + normalization util

**Files:**
- Create: `src/utils/nickname.js`
- Test: `src/utils/nickname.test.js`

**Interfaces:**
- Produces: `isValidNickname(nickname: string): boolean`, `normalizeNicknameKey(nickname: string): string` — used by every later task (services, AuthContext, mockStore).

- [ ] **Step 1: Write the failing test**

```js
// src/utils/nickname.test.js
import { describe, expect, it } from "vitest";
import { isValidNickname, normalizeNicknameKey } from "./nickname";

describe("isValidNickname", () => {
  it("accepts a plain ASCII nickname", () => {
    expect(isValidNickname("Miro")).toBe(true);
  });

  it("accepts letters, numbers, spaces, and Slovak diacritics", () => {
    expect(isValidNickname("Zuzka 22")).toBe(true);
    expect(isValidNickname("míro")).toBe(true);
  });

  it("rejects nicknames shorter than 2 characters", () => {
    expect(isValidNickname("a")).toBe(false);
  });

  it("rejects nicknames longer than 20 characters", () => {
    expect(isValidNickname("a".repeat(21))).toBe(false);
  });

  it("accepts exactly 2 and exactly 20 characters", () => {
    expect(isValidNickname("ab")).toBe(true);
    expect(isValidNickname("a".repeat(20))).toBe(true);
  });

  it("rejects leading or trailing whitespace", () => {
    expect(isValidNickname(" Miro")).toBe(false);
    expect(isValidNickname("Miro ")).toBe(false);
  });

  it("rejects punctuation and symbols", () => {
    expect(isValidNickname("Miro!")).toBe(false);
    expect(isValidNickname("miro@x")).toBe(false);
  });

  it("rejects non-string input", () => {
    expect(isValidNickname(undefined)).toBe(false);
    expect(isValidNickname(null)).toBe(false);
  });
});

describe("normalizeNicknameKey", () => {
  it("lowercases", () => {
    expect(normalizeNicknameKey("Miro")).toBe("miro");
  });

  it("folds Slovak diacritics so 'Miro' and 'míro' collide", () => {
    expect(normalizeNicknameKey("míro")).toBe(normalizeNicknameKey("Miro"));
    expect(normalizeNicknameKey("míro")).toBe("miro");
  });

  it("collapses internal whitespace runs to a single space", () => {
    expect(normalizeNicknameKey("Zuzka  22")).toBe("zuzka 22");
  });

  it("trims surrounding whitespace", () => {
    expect(normalizeNicknameKey(" Miro ")).toBe("miro");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/utils/nickname.test.js`
Expected: FAIL — `Cannot find module './nickname'`

- [ ] **Step 3: Write the implementation**

```js
// src/utils/nickname.js
export const NICKNAME_MIN_LENGTH = 2;
export const NICKNAME_MAX_LENGTH = 20;

export function isValidNickname(nickname) {
  if (typeof nickname !== "string") return false;
  if (
    nickname.length < NICKNAME_MIN_LENGTH ||
    nickname.length > NICKNAME_MAX_LENGTH
  ) {
    return false;
  }
  if (nickname.trim() !== nickname) return false;
  return /^[\p{L}\p{N} ]+$/u.test(nickname);
}

export function normalizeNicknameKey(nickname) {
  return nickname
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ");
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/utils/nickname.test.js`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/utils/nickname.js src/utils/nickname.test.js
git commit -m "feat: add nickname format validation and normalization util"
```

---

### Task 2: Firestore rules — nicknames collection + users field guard

**Files:**
- Modify: `firestore.rules`

**Interfaces:**
- Produces: the rule shape every later task's `claimNickname`/`checkNicknameAvailable` calls depend on (create requires `resource == null`; delete requires ownership; nicknames are world-readable to authed users so the client pre-check and `fetchNicknames` can `getDoc` them).

No automated test — this repo has no rules-emulator precedent (per spec). Verify by careful reading against the spec's snippet.

- [ ] **Step 1: Add the `nicknames/{key}` match block**

Add a new top-level `match` block (alongside `lists`, `users`, `catalogCategories`, `catalogItems`), after the `lists` block and before `users`:

```
    match /nicknames/{key} {
      // Read is required for the client's pre-check (checkNicknameAvailable)
      // and for resolving other members' nicknames (fetchNicknames reads
      // users/{uid} directly, but this collection itself must also be
      // readable for the pre-check) — the spec's rule snippet omitted this,
      // but a client-side getDoc pre-check cannot function without it.
      allow read: if request.auth != null;
      allow create: if request.auth != null
                    && request.resource.data.uid == request.auth.uid
                    && resource == null;
      allow delete: if request.auth != null && request.auth.uid == resource.data.uid;
    }
```

- [ ] **Step 2: Add nickname field validation to `users/{uid}`**

Inside the existing `match /users/{uid} { ... }` block, add a helper function and wire it into `create`/`update`:

```
    match /users/{uid} {
      function validNicknameField() {
        return !('nickname' in request.resource.data)
          || (request.resource.data.nickname is string
              && request.resource.data.nickname.size() >= 2
              && request.resource.data.nickname.size() <= 20);
      }

      allow read: if request.auth != null;
      allow create: if request.auth != null && request.auth.uid == uid
                    && !('role' in request.resource.data)
                    && validNicknameField();
      allow update: if request.auth != null && request.auth.uid == uid
                    && !request.resource.data.diff(resource.data).affectedKeys().hasAny(['role'])
                    && validNicknameField();
      allow delete: if request.auth != null && request.auth.uid == uid;
    }
```

(Full character-set validation stays client-side per the spec — this only guards type/length.)

- [ ] **Step 3: Verify by inspection**

Read the full `firestore.rules` file back and confirm: brace/paren balance, the new `nicknames` block sits at the same nesting level as `lists`/`users`, and `validNicknameField()` is referenced by both `create` and `update` inside `users/{uid}`.

- [ ] **Step 4: Commit**

```bash
git add firestore.rules
git commit -m "feat: add nicknames reservation collection and users nickname field guard to firestore rules"
```

---

### Task 3: `services/auth` — nickname claim/check/fetch (real + mock)

**Files:**
- Modify: `src/services/auth.real.js`
- Modify: `src/services/auth.mock.js`
- Modify: `src/services/auth.js`
- Modify: `src/services/mockStore.js`
- Create: `src/services/auth.real.test.js`
- Modify: `src/services/mockStore.test.js`

**Interfaces:**
- Produces: `checkNicknameAvailable(nickname: string): Promise<boolean>`, `claimNickname(uid: string, nickname: string, { email?: string, previousNickname?: string }): Promise<void>` (throws `Error` with `.code === "nickname/taken"` on a lost race), `fetchNicknames(uids: string[]): Promise<Record<string,string|undefined>>` — all three consumed by Task 5 (`AuthContext`) and Task 7 (`useUserNicknames`).
- Consumes: Task 1's `isValidNickname`/`normalizeNicknameKey`.

- [ ] **Step 1: Write the failing test for the real implementation**

```js
// src/services/auth.real.test.js
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("firebase/firestore", () => ({
  doc: vi.fn((db, ...segments) => ({ __type: "doc", path: segments.join("/") })),
  getDoc: vi.fn(),
  onSnapshot: vi.fn(),
  setDoc: vi.fn(),
  writeBatch: vi.fn(),
}));
vi.mock("firebase/auth", () => ({
  createUserWithEmailAndPassword: vi.fn(),
  onAuthStateChanged: vi.fn(),
  sendPasswordResetEmail: vi.fn(),
  signInWithEmailAndPassword: vi.fn(),
  signOut: vi.fn(),
}));
vi.mock("../firebase", () => ({
  getFirebaseAuth: vi.fn(() => ({})),
  getFirebaseDb: vi.fn(() => ({})),
}));

import { doc, getDoc, writeBatch } from "firebase/firestore";
import {
  checkNicknameAvailable,
  claimNickname,
  fetchNicknames,
} from "./auth.real";

let batchOps;

beforeEach(() => {
  vi.clearAllMocks();
  batchOps = { sets: [], deletes: [] };
  writeBatch.mockImplementation(() => ({
    set: (ref, data, opts) => batchOps.sets.push({ path: ref.path, data, opts }),
    delete: (ref) => batchOps.deletes.push(ref.path),
    commit: vi.fn(async () => {}),
  }));
});

describe("checkNicknameAvailable", () => {
  it("returns true when no reservation doc exists for the normalized key", async () => {
    getDoc.mockResolvedValue({ exists: () => false });

    const available = await checkNicknameAvailable("Miro");

    expect(doc).toHaveBeenCalledWith({}, "nicknames", "miro");
    expect(available).toBe(true);
  });

  it("returns false when a reservation doc already exists", async () => {
    getDoc.mockResolvedValue({ exists: () => true });

    expect(await checkNicknameAvailable("Miro")).toBe(false);
  });
});

describe("claimNickname", () => {
  it("creates the new reservation and merges the nickname onto the user doc, with no prior nickname", async () => {
    await claimNickname("uid-1", "Miro", {});

    expect(batchOps.sets).toEqual([
      { path: "nicknames/miro", data: { uid: "uid-1" }, opts: undefined },
      { path: "users/uid-1", data: { nickname: "Miro" }, opts: { merge: true } },
    ]);
    expect(batchOps.deletes).toEqual([]);
  });

  it("includes email in the same batched write when provided (signup path)", async () => {
    await claimNickname("uid-1", "Miro", { email: "miro@example.com" });

    expect(batchOps.sets).toContainEqual({
      path: "users/uid-1",
      data: { nickname: "Miro", email: "miro@example.com" },
      opts: { merge: true },
    });
  });

  it("deletes the old reservation when the normalized key actually changes", async () => {
    await claimNickname("uid-1", "Zuzka", { previousNickname: "Miro" });

    expect(batchOps.deletes).toEqual(["nicknames/miro"]);
    expect(batchOps.sets).toContainEqual({
      path: "nicknames/zuzka",
      data: { uid: "uid-1" },
      opts: undefined,
    });
  });

  it("skips both nicknames-collection writes when only casing/diacritics change (same normalized key)", async () => {
    await claimNickname("uid-1", "míro", { previousNickname: "Miro" });

    expect(batchOps.deletes).toEqual([]);
    expect(batchOps.sets).toEqual([
      { path: "users/uid-1", data: { nickname: "míro" }, opts: { merge: true } },
    ]);
  });

  it("throws a nickname/taken error when the batch commit is denied for permission-denied", async () => {
    writeBatch.mockImplementation(() => ({
      set: vi.fn(),
      delete: vi.fn(),
      commit: vi.fn(async () => {
        const err = new Error("Missing or insufficient permissions");
        err.code = "permission-denied";
        throw err;
      }),
    }));

    await expect(claimNickname("uid-1", "Miro", {})).rejects.toMatchObject({
      code: "nickname/taken",
    });
  });

  it("rethrows non-permission errors unchanged", async () => {
    writeBatch.mockImplementation(() => ({
      set: vi.fn(),
      delete: vi.fn(),
      commit: vi.fn(async () => {
        throw new Error("network down");
      }),
    }));

    await expect(claimNickname("uid-1", "Miro", {})).rejects.toThrow(
      "network down",
    );
  });
});

describe("fetchNicknames", () => {
  it("resolves a uid -> nickname map from parallel getDoc calls", async () => {
    getDoc.mockImplementation(async (ref) => {
      if (ref.path === "users/uid-1") {
        return { exists: () => true, data: () => ({ nickname: "Miro" }) };
      }
      return { exists: () => false };
    });

    const result = await fetchNicknames(["uid-1", "uid-2"]);

    expect(result).toEqual({ "uid-1": "Miro", "uid-2": undefined });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/services/auth.real.test.js`
Expected: FAIL — `checkNicknameAvailable`/`claimNickname`/`fetchNicknames` not exported from `./auth.real`

- [ ] **Step 3: Implement in `auth.real.js`**

```js
// src/services/auth.real.js — full new content
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
} from "firebase/auth";
import { doc, getDoc, onSnapshot, setDoc, writeBatch } from "firebase/firestore";
import { getFirebaseAuth, getFirebaseDb } from "../firebase";
import { normalizeNicknameKey } from "../utils/nickname";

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

export async function updateListMateUids(uid, listMateUids) {
  await setDoc(
    doc(getFirebaseDb(), "users", uid),
    { listMateUids },
    { merge: true },
  );
}

export function subscribeToUserProfile(uid, onNext) {
  return onSnapshot(doc(getFirebaseDb(), "users", uid), (snapshot) => {
    onNext(snapshot.exists() ? snapshot.data() : null);
  });
}

export async function checkNicknameAvailable(nickname) {
  const key = normalizeNicknameKey(nickname);
  const snap = await getDoc(doc(getFirebaseDb(), "nicknames", key));
  return !snap.exists();
}

export async function claimNickname(uid, nickname, { email, previousNickname } = {}) {
  const db = getFirebaseDb();
  const key = normalizeNicknameKey(nickname);
  const previousKey = previousNickname
    ? normalizeNicknameKey(previousNickname)
    : null;
  const batch = writeBatch(db);
  if (previousKey !== key) {
    batch.set(doc(db, "nicknames", key), { uid });
    if (previousKey) {
      batch.delete(doc(db, "nicknames", previousKey));
    }
  }
  const userFields = { nickname };
  if (email) userFields.email = email;
  batch.set(doc(db, "users", uid), userFields, { merge: true });
  try {
    await batch.commit();
  } catch (err) {
    if (err.code === "permission-denied") {
      const takenError = new Error("Nickname already taken");
      takenError.code = "nickname/taken";
      throw takenError;
    }
    throw err;
  }
}

export async function fetchNicknames(uids) {
  const db = getFirebaseDb();
  const entries = await Promise.all(
    uids.map(async (uid) => {
      const snap = await getDoc(doc(db, "users", uid));
      return [uid, snap.exists() ? snap.data().nickname : undefined];
    }),
  );
  return Object.fromEntries(entries);
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/services/auth.real.test.js`
Expected: PASS

- [ ] **Step 5: Add the mock store's nickname state, seed data, and functions**

In `src/services/mockStore.js`, add the import and a new module-level `nicknamesByKey` map:

```js
import { normalizeNicknameKey } from "../utils/nickname";
```

Add `let nicknamesByKey;` alongside the other `let` declarations at the top, and in `resetStore()` add `nicknamesByKey = new Map();` alongside the other resets.

Replace the top of `seed()` (the three `usersById.set`/`credentialsByEmail.set` calls for alice/bob/admin) with:

```js
function seed() {
  const aliceUid = "mock-alice";
  const bobUid = "mock-bob";
  const adminUid = "mock-admin";
  usersById.set(aliceUid, { email: "alice@example.com", nickname: "alice" });
  usersById.set(bobUid, { email: "bob@example.com", nickname: "bob" });
  usersById.set(adminUid, {
    email: "admin@example.com",
    role: "admin",
    nickname: "admin",
  });
  nicknamesByKey.set("alice", aliceUid);
  nicknamesByKey.set("bob", bobUid);
  nicknamesByKey.set("admin", adminUid);
  credentialsByEmail.set("alice@example.com", {
    uid: aliceUid,
    password: "Alice1234",
  });
  credentialsByEmail.set("bob@example.com", {
    uid: bobUid,
    password: "Bob12345",
  });
  credentialsByEmail.set("admin@example.com", {
    uid: adminUid,
    password: "Admin1234",
  });

  // Represents an account created before this feature shipped: has
  // credentials and a users/ doc, but no nickname yet — exercises the
  // login-gate flow under dev:mock/Playwright without a real Firestore
  // project.
  const legacyUid = "mock-legacy";
  usersById.set(legacyUid, { email: "legacy@example.com" });
  credentialsByEmail.set("legacy@example.com", {
    uid: legacyUid,
    password: "Legacy1234",
  });

  const nakupId = nextId();
  // ... rest of seed() unchanged except: remove the `ownerEmail:` line from
  // all three listsById.set(...) calls (nakupId, drogeriaId, darcekyId) —
  // list creation stops writing it (see Task 11).
```

At the end of the file (near the other exported auth-adjacent functions, after `findUserByEmail`), add:

```js
export function checkNicknameAvailable(nickname) {
  ensureStore();
  return !nicknamesByKey.has(normalizeNicknameKey(nickname));
}

export function claimNickname(uid, nickname, { email, previousNickname } = {}) {
  ensureStore();
  const key = normalizeNicknameKey(nickname);
  const previousKey = previousNickname
    ? normalizeNicknameKey(previousNickname)
    : null;
  if (previousKey !== key) {
    const owner = nicknamesByKey.get(key);
    if (owner && owner !== uid) {
      const err = new Error("Nickname already taken");
      err.code = "nickname/taken";
      throw err;
    }
    if (previousKey) nicknamesByKey.delete(previousKey);
    nicknamesByKey.set(key, uid);
  }
  const fields = { nickname };
  if (email) fields.email = email;
  usersById.set(uid, { ...usersById.get(uid), ...fields });
  getUserProfileTopic(uid).publish();
}

export function releaseNickname(nickname) {
  ensureStore();
  nicknamesByKey.delete(normalizeNicknameKey(nickname));
}

export function fetchNicknames(uids) {
  ensureStore();
  return Object.fromEntries(
    uids.map((uid) => [uid, usersById.get(uid)?.nickname]),
  );
}
```

- [ ] **Step 6: Wire the mock facade**

In `src/services/auth.mock.js`, extend the import and add three wrapper exports:

```js
import {
  loginWithCredentials,
  logoutCurrentUser,
  signupWithCredentials,
  subscribeToAuthState as storeSubscribeToAuthState,
  subscribeToUserProfile as storeSubscribeToUserProfile,
  upsertUser,
  checkNicknameAvailable as storeCheckNicknameAvailable,
  claimNickname as storeClaimNickname,
  fetchNicknames as storeFetchNicknames,
} from "./mockStore";

// ... existing exports unchanged ...

export async function checkNicknameAvailable(nickname) {
  return storeCheckNicknameAvailable(nickname);
}

export async function claimNickname(uid, nickname, options) {
  storeClaimNickname(uid, nickname, options);
}

export async function fetchNicknames(uids) {
  return storeFetchNicknames(uids);
}
```

In `src/services/auth.js`, add the three names to the destructured export list:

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
  checkNicknameAvailable,
  claimNickname,
  fetchNicknames,
} = impl;
```

- [ ] **Step 7: Add mockStore tests**

In `src/services/mockStore.test.js`, add:

```js
describe("mockStore nicknames", () => {
  it("seeds alice/bob/admin with nicknames matching their local-part convention", () => {
    expect(store.getUser(store.findUserByEmail("alice@example.com").uid).nickname).toBe("alice");
    expect(store.getUser(store.findUserByEmail("bob@example.com").uid).nickname).toBe("bob");
    expect(store.getUser(store.findUserByEmail("admin@example.com").uid).nickname).toBe("admin");
  });

  it("seeds a legacy account with credentials but no nickname", () => {
    const legacy = store.findUserByEmail("legacy@example.com");
    expect(legacy).not.toBeNull();
    expect(store.getUser(legacy.uid).nickname).toBeUndefined();
  });

  it("reports a nickname available before it's claimed, and unavailable after", () => {
    expect(store.checkNicknameAvailable("Zuzka")).toBe(true);
    store.claimNickname("mock-legacy", "Zuzka");
    expect(store.checkNicknameAvailable("Zuzka")).toBe(false);
  });

  it("treats near-duplicate (diacritic/case) nicknames as the same reservation", () => {
    store.claimNickname("mock-legacy", "Miro");
    expect(store.checkNicknameAvailable("míro")).toBe(false);
  });

  it("rejects claiming a nickname already owned by someone else", () => {
    expect(() => store.claimNickname("mock-legacy", "bob")).toThrow();
  });

  it("allows re-claiming your own current nickname with different casing", () => {
    store.claimNickname("mock-legacy", "Miro");
    expect(() =>
      store.claimNickname("mock-legacy", "míro", { previousNickname: "Miro" }),
    ).not.toThrow();
    expect(store.getUser("mock-legacy").nickname).toBe("míro");
  });

  it("frees the old reservation when changing to a genuinely different nickname", () => {
    store.claimNickname("mock-legacy", "Miro");
    store.claimNickname("mock-legacy", "Zuzka", { previousNickname: "Miro" });
    expect(store.checkNicknameAvailable("Miro")).toBe(true);
  });

  it("releaseNickname frees a reservation outright", () => {
    store.claimNickname("mock-legacy", "Miro");
    store.releaseNickname("Miro");
    expect(store.checkNicknameAvailable("Miro")).toBe(true);
  });

  it("fetchNicknames returns a uid -> nickname map, undefined for uids with none", () => {
    const alice = store.findUserByEmail("alice@example.com");
    const legacy = store.findUserByEmail("legacy@example.com");
    expect(store.fetchNicknames([alice.uid, legacy.uid])).toEqual({
      [alice.uid]: "alice",
      [legacy.uid]: undefined,
    });
  });
});
```

(`store.getUser` already exists and is exported — confirm this in the file before writing the test; if it isn't, use `store.subscribeToUserProfile(uid, cb)` synchronously the way the existing seed tests do instead.)

- [ ] **Step 8: Run the full services test suite**

Run: `npx vitest run src/services/`
Expected: PASS

- [ ] **Step 9: Commit**

```bash
git add src/services/auth.real.js src/services/auth.mock.js src/services/auth.js src/services/mockStore.js src/services/auth.real.test.js src/services/mockStore.test.js
git commit -m "feat: add nickname claim/check/fetch to the auth service layer and mock store"
```

---

### Task 4: `services/account` — release a nickname on deletion

**Files:**
- Modify: `src/services/account.real.js`
- Modify: `src/services/account.mock.js`
- Modify: `src/services/account.js`
- Modify: `src/services/account.real.test.js`

**Interfaces:**
- Consumes: Task 1's `normalizeNicknameKey`.
- Produces: `releaseNickname(nickname: string): Promise<void>` — consumed by Task 5's `AuthContext.deleteAccount`.

- [ ] **Step 1: Write the failing test**

Add to `src/services/account.real.test.js` (its existing `vi.mock("firebase/firestore", ...)` already provides `deleteDoc`/`doc`; no new mocks needed):

```js
import { releaseNickname } from "./account.real";
// (add to the existing import from "./account.real")

describe("releaseNickname", () => {
  it("deletes the nicknames/{normalizedKey} doc", async () => {
    await releaseNickname("Miro");
    expect(doc).toHaveBeenCalledWith({}, "nicknames", "miro");
    expect(deleteDoc).toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/services/account.real.test.js`
Expected: FAIL — `releaseNickname` not exported

- [ ] **Step 3: Implement**

In `src/services/account.real.js`, add the import and function:

```js
import { normalizeNicknameKey } from "../utils/nickname";

// ...

export async function releaseNickname(nickname) {
  await deleteDoc(
    doc(getFirebaseDb(), "nicknames", normalizeNicknameKey(nickname)),
  );
}
```

In `src/services/account.mock.js`:

```js
export async function releaseNickname(nickname) {
  store.releaseNickname(nickname);
}
```

In `src/services/account.js`, add `releaseNickname` to the destructured export list.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/services/account.real.test.js`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/services/account.real.js src/services/account.mock.js src/services/account.js src/services/account.real.test.js
git commit -m "feat: release a nickname reservation on account deletion"
```

---

### Task 5: `AuthContext` — profile exposure, signup(nickname), updateNickname, deleteAccount wiring

**Files:**
- Modify: `src/contexts/AuthContext.jsx`
- Modify: `src/contexts/AuthContext.test.jsx`

**Interfaces:**
- Consumes: Task 3 (`checkNicknameAvailable`, `claimNickname`), Task 4 (`releaseNickname`), Task 1 (`isValidNickname`, `normalizeNicknameKey`).
- Produces (new/changed on the `useAuth()` value): `profile` (now actually exposed — see the bug note above), `profileLoaded: boolean`, `signup(email, password, nickname)` (now 3-arg), `updateNickname(nickname): Promise<void>` (throws a translated `Error` on invalid format or a taken nickname). Consumed by Tasks 6, 8, 9, 10, and indirectly by 14/15 (via `useUserNicknames`, which uses `fetchNicknames` directly, not `AuthContext`).

- [ ] **Step 1: Update the test file's mocks and write the new/changed test cases**

In `src/contexts/AuthContext.test.jsx`, add a React import for `useState` (the new probe components below use it, and the file doesn't currently import it):

```js
import { useState } from "react";
```

Then extend the two `vi.mock` factories:

```js
vi.mock("../services/auth", () => ({
  subscribeToAuthState: vi.fn(),
  subscribeToUserProfile: vi.fn(),
  login: vi.fn(),
  signup: vi.fn(),
  logout: vi.fn(),
  resetPassword: vi.fn(),
  upsertUserProfile: vi.fn(),
  updateListMateUids: vi.fn(),
  checkNicknameAvailable: vi.fn(),
  claimNickname: vi.fn(),
}));
vi.mock("../services/account", () => ({
  fetchOwnershipManifest: vi.fn(),
  deleteOwnCategory: vi.fn(),
  deleteUserProfile: vi.fn(),
  markAccountDeletionRequested: vi.fn(),
  cancelAccountDeletion: vi.fn(),
  markAccountDataDeleted: vi.fn(),
  reauthenticate: vi.fn(),
  deleteAuthUser: vi.fn(),
  releaseNickname: vi.fn(),
}));
```

Add the corresponding resets/defaults to `beforeEach`:

```js
  checkNicknameAvailable.mockReset();
  checkNicknameAvailable.mockResolvedValue(true);
  claimNickname.mockReset();
  claimNickname.mockResolvedValue(undefined);
  releaseNickname.mockReset();
  releaseNickname.mockResolvedValue(undefined);
```

(also add `checkNicknameAvailable, claimNickname` and `releaseNickname` to the two `import { ... } from "../services/auth" / "../services/account"` statements at the top of the file)

Update the existing "signup clears a previously-shown migration notice" test's Probe and call site to pass a nickname:

```js
          <button
            type="button"
            onClick={() => doSignup("alice@example.com", "newpass", "Nová")}
          >
            signup
          </button>
```

(`signup.mockResolvedValueOnce({...})` already present stays as-is — it mocks the underlying `authSignup` service call.)

Add new describe blocks:

```js
describe("AuthContext profile exposure and profileLoaded", () => {
  it("exposes profile from the real value object (regression: it used to be silently dropped)", () => {
    function ProfileProbe() {
      const { profile } = useAuth();
      return <span data-testid="profile">{profile ? "present" : "null"}</span>;
    }
    render(
      <AuthProvider>
        <ProfileProbe />
      </AuthProvider>,
    );
    emitUser({ uid: "user-1", email: "alice@example.com" });
    emitProfile({ email: "alice@example.com", nickname: "alice" });

    expect(screen.getByTestId("profile")).toHaveTextContent("present");
  });

  it("profileLoaded starts false for a freshly logged-in user and becomes true once the first snapshot (even a null one) arrives", () => {
    function LoadedProbe() {
      const { profileLoaded } = useAuth();
      return <span data-testid="loaded">{String(profileLoaded)}</span>;
    }
    render(
      <AuthProvider>
        <LoadedProbe />
      </AuthProvider>,
    );
    emitUser({ uid: "user-1", email: "alice@example.com" });
    expect(screen.getByTestId("loaded")).toHaveTextContent("false");

    emitProfile(null);
    expect(screen.getByTestId("loaded")).toHaveTextContent("true");
  });

  it("resets profileLoaded to false when the user changes", () => {
    function LoadedProbe() {
      const { profileLoaded } = useAuth();
      return <span data-testid="loaded">{String(profileLoaded)}</span>;
    }
    render(
      <AuthProvider>
        <LoadedProbe />
      </AuthProvider>,
    );
    emitUser({ uid: "user-1", email: "alice@example.com" });
    emitProfile({ email: "alice@example.com", nickname: "alice" });
    expect(screen.getByTestId("loaded")).toHaveTextContent("true");

    emitUser(null);
    emitUser({ uid: "user-2", email: "bob@example.com" });
    expect(screen.getByTestId("loaded")).toHaveTextContent("false");
  });
});

function SignupProbe({ nickname = "Nová" }) {
  const { authError, signup: doSignup } = useAuth();
  return (
    <div>
      <span data-testid="authError">{String(authError)}</span>
      <button
        type="button"
        onClick={() => doSignup("nova@example.com", "pass1234", nickname)}
      >
        signup
      </button>
    </div>
  );
}

describe("AuthContext signup with nickname", () => {
  it("rejects an invalid nickname before ever calling the signup service", async () => {
    render(
      <AuthProvider>
        <SignupProbe nickname="a" />
      </AuthProvider>,
    );

    await act(async () => {
      screen.getByText("signup").click();
      await Promise.resolve();
    });

    expect(screen.getByTestId("authError")).not.toHaveTextContent("null");
    expect(signup).not.toHaveBeenCalled();
  });

  it("surfaces a taken error from the pre-check without calling the signup service", async () => {
    checkNicknameAvailable.mockResolvedValueOnce(false);
    render(
      <AuthProvider>
        <SignupProbe />
      </AuthProvider>,
    );

    await act(async () => {
      screen.getByText("signup").click();
      await Promise.resolve();
    });

    expect(screen.getByTestId("authError")).not.toHaveTextContent("null");
    expect(signup).not.toHaveBeenCalled();
  });

  it("on success: pre-checks, creates the auth account, then claims the nickname with the new email", async () => {
    signup.mockResolvedValueOnce({ uid: "user-9", email: "nova@example.com" });
    render(
      <AuthProvider>
        <SignupProbe />
      </AuthProvider>,
    );

    await act(async () => {
      screen.getByText("signup").click();
      await Promise.resolve();
    });

    expect(checkNicknameAvailable).toHaveBeenCalledWith("Nová");
    expect(signup).toHaveBeenCalledWith("nova@example.com", "pass1234");
    expect(claimNickname).toHaveBeenCalledWith("user-9", "Nová", {
      email: "nova@example.com",
    });
    expect(screen.getByTestId("authError")).toHaveTextContent("null");
  });

  it("surfaces a taken error when claimNickname loses the race after signup already succeeded", async () => {
    signup.mockResolvedValueOnce({ uid: "user-9", email: "nova@example.com" });
    const raceErr = new Error("denied");
    raceErr.code = "nickname/taken";
    claimNickname.mockRejectedValueOnce(raceErr);
    render(
      <AuthProvider>
        <SignupProbe />
      </AuthProvider>,
    );

    await act(async () => {
      screen.getByText("signup").click();
      await Promise.resolve();
    });

    expect(screen.getByTestId("authError")).not.toHaveTextContent("null");
  });
});

function UpdateNicknameProbe({ nickname = "Zuzka" }) {
  const { updateNickname } = useAuth();
  const [error, setError] = useState(null);
  return (
    <div>
      <span data-testid="error">{error ?? ""}</span>
      <button
        type="button"
        onClick={() =>
          updateNickname(nickname).catch((err) => setError(err.message))
        }
      >
        update
      </button>
    </div>
  );
}

describe("AuthContext updateNickname", () => {
  it("rejects with a translated message for an invalid nickname, without touching the service layer", async () => {
    render(
      <AuthProvider>
        <UpdateNicknameProbe nickname="a" />
      </AuthProvider>,
    );
    emitUser({ uid: "u1", email: "bob@example.com" });
    emitProfile({ email: "bob@example.com", nickname: "bob" });

    await act(async () => {
      screen.getByText("update").click();
    });

    expect(screen.getByTestId("error").textContent).not.toBe("");
    expect(checkNicknameAvailable).not.toHaveBeenCalled();
    expect(claimNickname).not.toHaveBeenCalled();
  });

  it("is a no-op when the nickname is unchanged", async () => {
    render(
      <AuthProvider>
        <UpdateNicknameProbe nickname="bob" />
      </AuthProvider>,
    );
    emitUser({ uid: "u1", email: "bob@example.com" });
    emitProfile({ email: "bob@example.com", nickname: "bob" });

    await act(async () => {
      screen.getByText("update").click();
    });

    expect(checkNicknameAvailable).not.toHaveBeenCalled();
    expect(claimNickname).not.toHaveBeenCalled();
  });

  it("skips the availability pre-check for a casing/diacritic-only change of your own nickname", async () => {
    render(
      <AuthProvider>
        <UpdateNicknameProbe />
      </AuthProvider>,
    );
    emitUser({ uid: "u1", email: "bob@example.com" });
    emitProfile({ email: "bob@example.com", nickname: "zuzka" });

    await act(async () => {
      screen.getByText("update").click();
    });

    expect(checkNicknameAvailable).not.toHaveBeenCalled();
    expect(claimNickname).toHaveBeenCalledWith("u1", "Zuzka", {
      previousNickname: "zuzka",
    });
  });

  it("pre-checks and rejects with a translated message when the new nickname is taken", async () => {
    checkNicknameAvailable.mockResolvedValueOnce(false);
    render(
      <AuthProvider>
        <UpdateNicknameProbe />
      </AuthProvider>,
    );
    emitUser({ uid: "u1", email: "bob@example.com" });
    emitProfile({ email: "bob@example.com", nickname: "bob" });

    await act(async () => {
      screen.getByText("update").click();
    });

    expect(screen.getByTestId("error").textContent).not.toBe("");
    expect(claimNickname).not.toHaveBeenCalled();
  });

  it("claims the new nickname with the previous one for cleanup, on success", async () => {
    render(
      <AuthProvider>
        <UpdateNicknameProbe />
      </AuthProvider>,
    );
    emitUser({ uid: "u1", email: "bob@example.com" });
    emitProfile({ email: "bob@example.com", nickname: "bob" });

    await act(async () => {
      screen.getByText("update").click();
    });

    expect(claimNickname).toHaveBeenCalledWith("u1", "Zuzka", {
      previousNickname: "bob",
    });
    expect(screen.getByTestId("error").textContent).toBe("");
  });

  it("translates a lost-race nickname/taken error from claimNickname", async () => {
    const raceErr = new Error("denied");
    raceErr.code = "nickname/taken";
    claimNickname.mockRejectedValueOnce(raceErr);
    render(
      <AuthProvider>
        <UpdateNicknameProbe />
      </AuthProvider>,
    );
    emitUser({ uid: "u1", email: "bob@example.com" });
    emitProfile({ email: "bob@example.com", nickname: "bob" });

    await act(async () => {
      screen.getByText("update").click();
    });

    expect(screen.getByTestId("error").textContent).not.toBe("");
  });
});
```

Update the existing `describe("AuthContext deleteAccount", ...)` block's first test (the full-cascade success one) to also assert `releaseNickname`: change its `emitProfile` call to include a nickname, and add an assertion:

```js
    act(() => {
      latestProfileOnNext({ email: "bob@example.com", nickname: "bob" });
    });

    // ... existing act(click delete) unchanged ...

    expect(releaseNickname).toHaveBeenCalledWith("bob");
```

Add one new test confirming it's skipped when there's no nickname yet (e.g. an account still mid-gate that starts deletion):

```js
  it("does not call releaseNickname when the profile has no nickname yet", async () => {
    fetchOwnershipManifest.mockResolvedValue({
      ownedLists: [],
      memberOnlyLists: [],
      ownCategories: [],
    });
    reauthenticate.mockResolvedValue();
    deleteUserProfile.mockResolvedValue();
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

    expect(releaseNickname).not.toHaveBeenCalled();
  });
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/contexts/AuthContext.test.jsx`
Expected: FAIL — `profile`/`profileLoaded` undefined, `updateNickname` not a function, `signup` still 2-arg, `releaseNickname` not called

- [ ] **Step 3: Implement in `AuthContext.jsx`**

Update the imports at the top:

```js
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  login as authLogin,
  logout as authLogout,
  resetPassword as authResetPassword,
  signup as authSignup,
  subscribeToAuthState,
  subscribeToUserProfile,
  updateListMateUids,
  upsertUserProfile,
  checkNicknameAvailable,
  claimNickname,
} from "../services/auth";
import { deleteList, removeShare, subscribeToLists } from "../services/lists";
import {
  cancelAccountDeletion,
  deleteAuthUser,
  deleteOwnCategory,
  deleteUserProfile,
  fetchOwnershipManifest,
  markAccountDataDeleted,
  markAccountDeletionRequested,
  reauthenticate,
  releaseNickname,
} from "../services/account";
import { isValidNickname, normalizeNicknameKey } from "../utils/nickname";
```

Add `profileLoaded` state next to `profile`:

```js
  const [profile, setProfile] = useState(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
```

Replace the profile-subscription effect:

```js
  useEffect(() => {
    // Deletion state is per-account and must not survive a user switch on
    // the same device/session (e.g. A's failed-deletion error or manifest
    // showing up for B after A logs out and B logs in).
    setDeletionManifest(null);
    setDeleteAccountError(null);
    setDeletingAccount(false);
    setProfileLoaded(false);
    if (!user) {
      setProfile(null);
      return undefined;
    }
    const unsubscribe = subscribeToUserProfile(user.uid, (nextProfile) => {
      setProfile(nextProfile);
      setProfileLoaded(true);
    });
    return unsubscribe;
  }, [user]);
```

Replace `signup`:

```js
  const signup = async (email, password, nickname) => {
    setAuthError(null);
    setShowMigrationNotice(false);
    if (!isValidNickname(nickname)) {
      setAuthError(t("nickname.invalid"));
      return;
    }
    try {
      const available = await checkNicknameAvailable(nickname);
      if (!available) {
        setAuthError(t("nickname.taken"));
        return;
      }
      const signedUpUser = await authSignup(email, password);
      try {
        await claimNickname(signedUpUser.uid, nickname, {
          email: signedUpUser.email,
        });
      } catch (err) {
        setAuthError(
          err.code === "nickname/taken" ? t("nickname.taken") : err.message,
        );
      }
    } catch (err) {
      setAuthError(err.message);
    }
  };
```

Add `updateNickname` (placed near `signup`, above `logout`):

```js
  // Allows changing only the casing/diacritics of your own current
  // nickname (e.g. "Miro" -> "míro") without a false "already taken"
  // rejection: normalizeNicknameKey treats them as the same reservation,
  // which the pre-check's getDoc can't distinguish from "taken by someone
  // else" — so skip it entirely when the normalized key hasn't changed.
  const updateNickname = async (nickname) => {
    if (!user) return;
    if (nickname === profile?.nickname) return;
    if (!isValidNickname(nickname)) {
      throw new Error(t("nickname.invalid"));
    }
    const sameKey =
      profile?.nickname &&
      normalizeNicknameKey(nickname) === normalizeNicknameKey(profile.nickname);
    if (!sameKey) {
      const available = await checkNicknameAvailable(nickname);
      if (!available) {
        throw new Error(t("nickname.taken"));
      }
    }
    try {
      await claimNickname(user.uid, nickname, {
        previousNickname: profile?.nickname,
      });
    } catch (err) {
      if (err.code === "nickname/taken") {
        throw new Error(t("nickname.taken"));
      }
      throw err;
    }
  };
```

Wire `releaseNickname` into `deleteAccount`'s cascade — change the `results` construction:

```js
        const results = await Promise.allSettled([
          ...manifest.ownedLists.map((l) => deleteList(l.id)),
          ...manifest.memberOnlyLists.map((l) => removeShare(l.id, user.uid)),
          ...manifest.ownCategories.map((c) => deleteOwnCategory(c.id)),
          ...(profile?.nickname ? [releaseNickname(profile.nickname)] : []),
        ]);
```

Add `profile`, `profileLoaded`, `updateNickname` to the exported `value` object:

```js
  const value = {
    user,
    loading,
    authError,
    showMigrationNotice,
    passwordResetSent,
    isAdmin,
    listMateUids,
    profile,
    profileLoaded,
    login,
    signup,
    logout,
    resetPassword,
    updateNickname,
    clearAuthError,
    deletionManifest,
    loadingDeletionManifest,
    loadDeletionManifest,
    deletingAccount,
    deleteAccountError,
    deleteAccount,
    cancelDeletion,
  };
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/contexts/AuthContext.test.jsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/contexts/AuthContext.jsx src/contexts/AuthContext.test.jsx
git commit -m "feat: add nickname signup/update/release to AuthContext, expose profile and profileLoaded"
```

---

### Task 6: `useNicknameClaim` hook

**Files:**
- Create: `src/hooks/useNicknameClaim.js`
- Test: `src/hooks/useNicknameClaim.test.js`

**Interfaces:**
- Consumes: `useAuth().updateNickname` (Task 5).
- Produces: `useNicknameClaim({ initialNickname?, onSuccess? }) => { nickname, setNickname, error, submitting, submit }` — consumed by Task 8 (`NicknameGatePage`) and Task 10 (`ProfilePage`).

- [ ] **Step 1: Write the failing test**

```js
// src/hooks/useNicknameClaim.test.js
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import "../i18n";
import { useAuth } from "../contexts/AuthContext";
import { useNicknameClaim } from "./useNicknameClaim";

vi.mock("../contexts/AuthContext", () => ({ useAuth: vi.fn() }));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("useNicknameClaim", () => {
  it("starts with the given initial nickname and no error", () => {
    useAuth.mockReturnValue({ updateNickname: vi.fn() });
    const { result } = renderHook(() =>
      useNicknameClaim({ initialNickname: "alice" }),
    );
    expect(result.current.nickname).toBe("alice");
    expect(result.current.error).toBeNull();
  });

  it("defaults to an empty nickname when no initial value is given", () => {
    useAuth.mockReturnValue({ updateNickname: vi.fn() });
    const { result } = renderHook(() => useNicknameClaim());
    expect(result.current.nickname).toBe("");
  });

  it("calls updateNickname with the current value and onSuccess on success", async () => {
    const updateNickname = vi.fn().mockResolvedValue();
    const onSuccess = vi.fn();
    useAuth.mockReturnValue({ updateNickname });
    const { result } = renderHook(() => useNicknameClaim({ onSuccess }));

    act(() => result.current.setNickname("Zuzka"));
    await act(async () => {
      await result.current.submit();
    });

    expect(updateNickname).toHaveBeenCalledWith("Zuzka");
    expect(onSuccess).toHaveBeenCalled();
    expect(result.current.error).toBeNull();
  });

  it("surfaces the rejection's message as error and does not call onSuccess", async () => {
    const updateNickname = vi
      .fn()
      .mockRejectedValue(new Error("Táto prezývka je už obsadená."));
    const onSuccess = vi.fn();
    useAuth.mockReturnValue({ updateNickname });
    const { result } = renderHook(() => useNicknameClaim({ onSuccess }));

    act(() => result.current.setNickname("Zuzka"));
    await act(async () => {
      await result.current.submit();
    });

    expect(result.current.error).toBe("Táto prezývka je už obsadená.");
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it("tracks submitting true during the call and false after it settles", async () => {
    let resolvePromise;
    const updateNickname = vi.fn(
      () =>
        new Promise((resolve) => {
          resolvePromise = resolve;
        }),
    );
    useAuth.mockReturnValue({ updateNickname });
    const { result } = renderHook(() => useNicknameClaim());

    let submitPromise;
    act(() => {
      submitPromise = result.current.submit();
    });
    expect(result.current.submitting).toBe(true);

    await act(async () => {
      resolvePromise();
      await submitPromise;
    });
    expect(result.current.submitting).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/hooks/useNicknameClaim.test.js`
Expected: FAIL — `Cannot find module './useNicknameClaim'`

- [ ] **Step 3: Implement**

```js
// src/hooks/useNicknameClaim.js
import { useState } from "react";
import { useAuth } from "../contexts/AuthContext";

export function useNicknameClaim({ initialNickname = "", onSuccess } = {}) {
  const { updateNickname } = useAuth();
  const [nickname, setNickname] = useState(initialNickname);
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const submit = async () => {
    setError(null);
    setSubmitting(true);
    try {
      await updateNickname(nickname);
      if (onSuccess) onSuccess();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return { nickname, setNickname, error, submitting, submit };
}
```

(Format validation and the "taken" check both already live in `AuthContext.updateNickname` — this hook deliberately doesn't duplicate them, it just surfaces whatever `Error.message` comes back.)

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/hooks/useNicknameClaim.test.js`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/hooks/useNicknameClaim.js src/hooks/useNicknameClaim.test.js
git commit -m "feat: add useNicknameClaim hook for the gate and profile edit forms"
```

---

### Task 7: `useUserNicknames` hook

**Files:**
- Create: `src/hooks/useUserNicknames.js`
- Test: `src/hooks/useUserNicknames.test.js`

**Interfaces:**
- Consumes: `fetchNicknames` (Task 3).
- Produces: `useUserNicknames(uids: string[]) => Record<string, string|undefined>` — consumed by Tasks 14 (`ListOfLists`, `ListDetailsPage`) and 15 (`ShareListModal`).

- [ ] **Step 1: Write the failing test**

```js
// src/hooks/useUserNicknames.test.js
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchNicknames } from "../services/auth";
import { useUserNicknames } from "./useUserNicknames";

vi.mock("../services/auth", () => ({ fetchNicknames: vi.fn() }));

beforeEach(() => {
  fetchNicknames.mockReset();
});

describe("useUserNicknames", () => {
  it("returns an empty map and does not call fetchNicknames for an empty uid list", () => {
    const { result } = renderHook(() => useUserNicknames([]));
    expect(result.current).toEqual({});
    expect(fetchNicknames).not.toHaveBeenCalled();
  });

  it("fetches and returns nicknames for the given uids", async () => {
    fetchNicknames.mockResolvedValue({ "uid-1": "alice", "uid-2": "bob" });
    const { result } = renderHook(() => useUserNicknames(["uid-1", "uid-2"]));

    await waitFor(() =>
      expect(result.current).toEqual({ "uid-1": "alice", "uid-2": "bob" }),
    );
  });

  it("dedupes uids before fetching", async () => {
    fetchNicknames.mockResolvedValue({ "uid-1": "alice" });
    renderHook(() => useUserNicknames(["uid-1", "uid-1"]));

    await waitFor(() => expect(fetchNicknames).toHaveBeenCalledWith(["uid-1"]));
  });

  it("refetches when the uid list's contents change, and not when a new-but-equal array is passed", async () => {
    fetchNicknames.mockResolvedValue({ "uid-1": "alice" });
    const { rerender } = renderHook(({ uids }) => useUserNicknames(uids), {
      initialProps: { uids: ["uid-1"] },
    });
    await waitFor(() => expect(fetchNicknames).toHaveBeenCalledTimes(1));

    rerender({ uids: ["uid-1"] });
    expect(fetchNicknames).toHaveBeenCalledTimes(1);

    fetchNicknames.mockResolvedValue({ "uid-2": "bob" });
    rerender({ uids: ["uid-2"] });
    await waitFor(() => expect(fetchNicknames).toHaveBeenCalledTimes(2));
    expect(fetchNicknames).toHaveBeenLastCalledWith(["uid-2"]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/hooks/useUserNicknames.test.js`
Expected: FAIL — `Cannot find module './useUserNicknames'`

- [ ] **Step 3: Implement**

```js
// src/hooks/useUserNicknames.js
import { useEffect, useState } from "react";
import { fetchNicknames } from "../services/auth";

export function useUserNicknames(uids) {
  const key = [...new Set(uids)].sort().join(",");
  const [nicknames, setNicknames] = useState({});

  useEffect(() => {
    if (!key) {
      setNicknames({});
      return undefined;
    }
    let cancelled = false;
    fetchNicknames(key.split(",")).then((result) => {
      if (!cancelled) setNicknames(result);
    });
    return () => {
      cancelled = true;
    };
  }, [key]);

  return nicknames;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/hooks/useUserNicknames.test.js`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/hooks/useUserNicknames.js src/hooks/useUserNicknames.test.js
git commit -m "feat: add useUserNicknames hook for live per-uid nickname lookups"
```

---

### Task 8: `NicknameGatePage` + `App.jsx` wiring + i18n keys

**Files:**
- Create: `src/pages/NicknameGatePage.jsx`
- Test: `src/pages/NicknameGatePage.test.jsx`
- Modify: `src/App.jsx`
- Modify: `src/App.test.jsx`
- Modify: `src/locales/sk.json`
- Modify: `src/locales/en.json`

**Interfaces:**
- Consumes: Task 6's `useNicknameClaim`, Task 5's `profile`/`profileLoaded`.

- [ ] **Step 1: Add the i18n keys**

In `src/locales/sk.json`, add (near the end, before `maintenance.title`):

```json
  "nickname.placeholder": "Prezývka",
  "nickname.invalid": "Prezývka musí mať 2 až 20 znakov (písmená, číslice, medzery).",
  "nickname.taken": "Táto prezývka je už obsadená.",
  "nickname.gateTitle": "Zvoľte si prezývku",
  "nickname.gateBody": "Ostatní členovia vašich zoznamov uvidia túto prezývku namiesto vášho e-mailu. Pred pokračovaním si ju zvoľte.",
  "nickname.gateSubmit": "Pokračovať",
```

In `src/locales/en.json`, add the matching keys:

```json
  "nickname.placeholder": "Nickname",
  "nickname.invalid": "The nickname must be 2 to 20 characters (letters, numbers, spaces).",
  "nickname.taken": "This nickname is already taken.",
  "nickname.gateTitle": "Choose a nickname",
  "nickname.gateBody": "Other members of your lists will see this nickname instead of your email. Choose one before continuing.",
  "nickname.gateSubmit": "Continue",
```

- [ ] **Step 2: Write the failing test for `NicknameGatePage`**

```jsx
// src/pages/NicknameGatePage.test.jsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../i18n";
import theme from "../theme";
import { useAuth } from "../contexts/AuthContext";
import NicknameGatePage from "./NicknameGatePage";

vi.mock("../contexts/AuthContext", () => ({ useAuth: vi.fn() }));

function renderPage() {
  return render(
    <ThemeProvider theme={theme}>
      <NicknameGatePage />
    </ThemeProvider>,
  );
}

describe("NicknameGatePage", () => {
  it("shows the translated title, body, input, and submit button", () => {
    useAuth.mockReturnValue({ updateNickname: vi.fn() });
    renderPage();

    expect(screen.getByText("Zvoľte si prezývku")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Prezývka")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Pokračovať" }),
    ).toBeInTheDocument();
  });

  it("submits the typed nickname via updateNickname", async () => {
    const updateNickname = vi.fn().mockResolvedValue();
    useAuth.mockReturnValue({ updateNickname });
    renderPage();

    await userEvent.type(screen.getByPlaceholderText("Prezývka"), "Zuzka");
    await userEvent.click(screen.getByRole("button", { name: "Pokračovať" }));

    expect(updateNickname).toHaveBeenCalledWith("Zuzka");
  });

  it("shows the error message when updateNickname rejects", async () => {
    const updateNickname = vi
      .fn()
      .mockRejectedValue(new Error("Táto prezývka je už obsadená."));
    useAuth.mockReturnValue({ updateNickname });
    renderPage();

    await userEvent.type(screen.getByPlaceholderText("Prezývka"), "Zuzka");
    await userEvent.click(screen.getByRole("button", { name: "Pokračovať" }));

    expect(
      await screen.findByText("Táto prezývka je už obsadená."),
    ).toBeInTheDocument();
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npx vitest run src/pages/NicknameGatePage.test.jsx`
Expected: FAIL — `Cannot find module './NicknameGatePage'`

- [ ] **Step 4: Implement `NicknameGatePage`**

```jsx
// src/pages/NicknameGatePage.jsx
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import Input from "../components/ui/Input";
import Button from "../components/ui/Button";
import { useNicknameClaim } from "../hooks/useNicknameClaim";

const Wrapper = styled.div`
  max-width: 320px;
  margin: 64px auto;
  padding: 0 16px;
  display: flex;
  flex-direction: column;
  gap: 14px;
`;

const Title = styled.h1`
  font-family: ${(props) => props.theme.font.display};
  font-weight: 700;
  font-size: 1.3rem;
  color: ${(props) => props.theme.colors.text};
  margin: 0 0 8px;
  text-align: center;
`;

const Body = styled.p`
  color: ${(props) => props.theme.colors.textMuted};
  margin: 0;
  text-align: center;
`;

const Form = styled.form`
  display: flex;
  flex-direction: column;
  gap: 12px;
`;

const ErrorText = styled.div`
  font-size: 0.85rem;
  font-weight: 600;
  color: ${(props) => props.theme.colors.danger};
`;

function NicknameGatePage() {
  const { t } = useTranslation();
  const { nickname, setNickname, error, submitting, submit } =
    useNicknameClaim();

  const handleSubmit = (event) => {
    event.preventDefault();
    submit();
  };

  return (
    <Wrapper>
      <Title>{t("nickname.gateTitle")}</Title>
      <Body>{t("nickname.gateBody")}</Body>
      <Form onSubmit={handleSubmit}>
        {error && <ErrorText>{error}</ErrorText>}
        <Input
          type="text"
          placeholder={t("nickname.placeholder")}
          value={nickname}
          inputChanged={(e) => setNickname(e.target.value)}
        />
        <Button visible type="submit" disabled={submitting}>
          {t("nickname.gateSubmit")}
        </Button>
      </Form>
    </Wrapper>
  );
}

export default NicknameGatePage;
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run src/pages/NicknameGatePage.test.jsx`
Expected: PASS

- [ ] **Step 6: Wire the gate into `App.jsx`**

```jsx
// src/App.jsx — full new content
import React from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { ThemeProvider } from "styled-components";
import Layout from "./components/layout/Layout";
import HomePage from "./pages/HomePage";
import LoginPage from "./pages/LoginPage";
import ListEditorPage from "./pages/ListEditorPage";
import ListDetailsPage from "./pages/ListDetailsPage";
import ProfilePage from "./pages/ProfilePage";
import MaintenancePage from "./pages/MaintenancePage";
import NicknameGatePage from "./pages/NicknameGatePage";
import Spinner from "./components/ui/Spinner";
import { useAuth } from "./contexts/AuthContext";
import { useColorScheme } from "./contexts/ColorSchemeContext";
import { buildTheme } from "./theme";
import { maintenanceMode } from "./configuration/configuration";

function LogoutRoute() {
  const { logout } = useAuth();
  React.useEffect(() => {
    logout();
  }, [logout]);
  return <Navigate to="/" replace />;
}

function App() {
  const { user, loading, profile, profileLoaded } = useAuth();
  const { scheme } = useColorScheme();

  // Takes the entire app offline behind a static message: no routes, no
  // login form, nothing else mounts — deliberately bypasses Layout (its
  // Header/SideMenu/Footer) rather than just swapping out <Routes>, so it
  // needs its own ThemeProvider the way Layout normally supplies one.
  if (maintenanceMode) {
    return (
      <ThemeProvider theme={buildTheme(scheme)}>
        <MaintenancePage />
      </ThemeProvider>
    );
  }

  // Auth resolution is async (even the mock session-restore in
  // mockStore.js reads sessionStorage inside an effect, and real Firebase
  // Auth is async too), so `user` is still null on the very first render
  // after a fresh page load. Without this guard, that first render would
  // treat the visitor as logged out, skip the protected routes below, and
  // the catch-all route would redirect away (e.g. off a deep link like
  // /list-editor/:userId/:listSlug) before `user` gets a chance to resolve.
  // Also covers the profile subscription's own async first snapshot for a
  // freshly-resolved user, so the nickname gate below never flashes before
  // profile has actually loaded.
  if (loading || (user && !profileLoaded)) {
    return (
      <Layout>
        <Spinner />
      </Layout>
    );
  }

  // A user with no nickname yet (a pre-existing account that hasn't hit
  // this gate before, or one left mid-signup) is blocked from the rest of
  // the app until they set one — same "nothing else mounts" pattern as
  // maintenanceMode above, but per-account. Exempted while account
  // deletion is in progress: that flow's own resume/cancel UI lives on
  // /profile, which this gate would otherwise block forever for an
  // account whose profile doc was wiped mid-deletion (see
  // AuthContext.deleteAccount) and never got a nickname.
  if (user && !profile?.nickname && !profile?.accountDeletionRequestedAt) {
    return (
      <ThemeProvider theme={buildTheme(scheme)}>
        <NicknameGatePage />
      </ThemeProvider>
    );
  }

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
            <Route path="/profile" element={<ProfilePage />} />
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

- [ ] **Step 7: Update `App.test.jsx`'s existing mocks and add gate tests**

Every existing `useAuth.mockReturnValue({ user: {...}, ... })` call in this file needs `profile: { nickname: "alice" }, profileLoaded: true` added so those tests keep exercising the normal-routing path (not the new gate). Concretely, for each of the 4 call sites in this file whose `user` is non-null, change:

```js
useAuth.mockReturnValue({
  user: { uid: "user-1", email: "alice@example.com" },
});
```

to:

```js
useAuth.mockReturnValue({
  user: { uid: "user-1", email: "alice@example.com" },
  profile: { nickname: "alice" },
  profileLoaded: true,
});
```

(applies to both call sites in `describe("App routing for the list details route")`, the one in `"resumes normal routing once loading resolves..."`, and the one in `describe("App with maintenance mode off (the default)")`. The `loading: true, user: null` call site is unaffected.)

Add a new describe block:

```js
describe("App nickname gate", () => {
  it("renders the gate instead of any route when the user has no nickname yet", () => {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
      loading: false,
      profile: { email: "alice@example.com" },
      profileLoaded: true,
    });

    renderAt("/list-editor");

    expect(screen.getByText("Zvoľte si prezývku")).toBeInTheDocument();
    expect(screen.queryByText("Moje zoznamy")).not.toBeInTheDocument();
  });

  it("renders a loading state, not the gate, while the profile hasn't loaded yet", () => {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
      loading: false,
      profile: null,
      profileLoaded: false,
    });

    renderAt("/list-editor");

    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(screen.queryByText("Zvoľte si prezývku")).not.toBeInTheDocument();
  });

  it("does not render the gate once a nickname is present", () => {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
      loading: false,
      profile: { nickname: "alice" },
      profileLoaded: true,
    });

    renderAt("/list-editor");

    expect(screen.queryByText("Zvoľte si prezývku")).not.toBeInTheDocument();
  });

  it("does not render the gate for an account with no nickname that's mid-deletion, so /profile stays reachable", () => {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
      loading: false,
      profile: { accountDeletionRequestedAt: 123 },
      profileLoaded: true,
    });

    renderAt("/list-editor");

    expect(screen.queryByText("Zvoľte si prezývku")).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 8: Run tests to verify they pass**

Run: `npx vitest run src/App.test.jsx src/pages/NicknameGatePage.test.jsx src/locales/locales.test.js`
Expected: PASS

- [ ] **Step 9: Commit**

```bash
git add src/pages/NicknameGatePage.jsx src/pages/NicknameGatePage.test.jsx src/App.jsx src/App.test.jsx src/locales/sk.json src/locales/en.json
git commit -m "feat: add the blocking nickname gate for accounts without one"
```

---

### Task 9: Signup nickname field on `LoginPage`

**Files:**
- Modify: `src/pages/LoginPage.jsx`
- Modify: `src/pages/LoginPage.test.jsx`

**Interfaces:**
- Consumes: Task 5's `signup(email, password, nickname)`.

- [ ] **Step 1: Write the failing test**

Add to `src/pages/LoginPage.test.jsx`:

```jsx
  it("shows a nickname field only in signup mode, and submits signup with the typed nickname", async () => {
    const signup = vi.fn();
    useAuth.mockReturnValue({ ...baseAuth, signup });

    renderLoginPage();
    expect(screen.queryByPlaceholderText("Prezývka")).not.toBeInTheDocument();

    await userEvent.click(screen.getByText("Zaregistrovať sa"));
    expect(screen.getByPlaceholderText("Prezývka")).toBeInTheDocument();

    await userEvent.type(
      screen.getByPlaceholderText("e-mailová adresa"),
      "nova@example.com",
    );
    await userEvent.type(screen.getByPlaceholderText("heslo"), "Heslo1234");
    await userEvent.type(screen.getByPlaceholderText("Prezývka"), "Novacka");
    await userEvent.click(screen.getByText("Registrácia"));

    expect(signup).toHaveBeenCalledWith(
      "nova@example.com",
      "Heslo1234",
      "Novacka",
    );
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/pages/LoginPage.test.jsx`
Expected: FAIL — no element with placeholder "Prezývka"

- [ ] **Step 3: Implement**

In `src/pages/LoginPage.jsx`, add nickname state and wire it through:

```jsx
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [nickname, setNickname] = useState("");
  const [isSigningUp, setIsSigningUp] = useState(false);
```

```jsx
  const submitHandler = async (event) => {
    event.preventDefault();
    if (isSigningUp) {
      await signup(email, password, nickname);
    } else {
      await login(email, password);
    }
  };
```

In the JSX form, add the nickname `Input` between the password field and the submit button, shown only in signup mode:

```jsx
        <Input
          type="password"
          placeholder={t("auth.passwordPlaceholder")}
          value={password}
          inputChanged={(e) => setPassword(e.target.value)}
        />
        {isSigningUp && (
          <Input
            type="text"
            placeholder={t("nickname.placeholder")}
            value={nickname}
            inputChanged={(e) => setNickname(e.target.value)}
          />
        )}
        <Button visible type="submit">
          {submitButtonCaption}
        </Button>
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/pages/LoginPage.test.jsx`
Expected: PASS (all tests, including the pre-existing ones)

- [ ] **Step 5: Commit**

```bash
git add src/pages/LoginPage.jsx src/pages/LoginPage.test.jsx
git commit -m "feat: collect a nickname on the signup form"
```

---

### Task 10: Nickname edit card on `ProfilePage`

**Files:**
- Modify: `src/pages/ProfilePage.jsx`
- Modify: `src/pages/ProfilePage.test.jsx`
- Modify: `src/locales/sk.json`
- Modify: `src/locales/en.json`

**Interfaces:**
- Consumes: Task 6's `useNicknameClaim`, Task 5's `profile`.

- [ ] **Step 1: Add i18n keys**

`sk.json` (near `profile.*` keys):

```json
  "profile.nicknameTitle": "Prezývka",
  "profile.nicknameCurrent": "Aktuálna prezývka: {{nickname}}",
  "profile.nicknameSave": "Uložiť prezývku",
```

`en.json`:

```json
  "profile.nicknameTitle": "Nickname",
  "profile.nicknameCurrent": "Current nickname: {{nickname}}",
  "profile.nicknameSave": "Save nickname",
```

- [ ] **Step 2: Write the failing tests**

In `src/pages/ProfilePage.test.jsx`, update `baseAuth` to include a nickname and an `updateNickname` mock:

```js
const baseAuth = {
  user: { uid: "u1", email: "bob@example.com" },
  profile: { email: "bob@example.com", nickname: "bob" },
  logout: vi.fn(),
  updateNickname: vi.fn(),
  deletionManifest: null,
  loadingDeletionManifest: false,
  loadDeletionManifest: vi.fn(),
  deletingAccount: false,
  deleteAccountError: null,
  deleteAccount: vi.fn(),
  cancelDeletion: vi.fn(),
};
```

Add a new describe block:

```jsx
describe("ProfilePage nickname card", () => {
  it("shows the current nickname and a disabled save button until the value changes", () => {
    renderPage();

    expect(screen.getByText("Aktuálna prezývka: bob")).toBeInTheDocument();
    expect(screen.getByText("Uložiť prezývku")).toBeDisabled();
  });

  it("enables save once the nickname changes, and calls updateNickname with the new value", async () => {
    const updateNickname = vi.fn().mockResolvedValue();
    renderPage({ updateNickname });

    const input = screen.getByPlaceholderText("Prezývka");
    await userEvent.clear(input);
    await userEvent.type(input, "bobik");
    expect(screen.getByText("Uložiť prezývku")).toBeEnabled();

    await userEvent.click(screen.getByText("Uložiť prezývku"));

    expect(updateNickname).toHaveBeenCalledWith("bobik");
  });

  it("shows the error message when updateNickname rejects", async () => {
    const updateNickname = vi
      .fn()
      .mockRejectedValue(new Error("Táto prezývka je už obsadená."));
    renderPage({ updateNickname });

    const input = screen.getByPlaceholderText("Prezývka");
    await userEvent.clear(input);
    await userEvent.type(input, "alice");
    await userEvent.click(screen.getByText("Uložiť prezývku"));

    expect(
      await screen.findByText("Táto prezývka je už obsadená."),
    ).toBeInTheDocument();
  });
});
```

- [ ] **Step 3: Run tests to verify they fail**

Run: `npx vitest run src/pages/ProfilePage.test.jsx`
Expected: FAIL — no "Aktuálna prezývka" text, no "Uložiť prezývku" button

- [ ] **Step 4: Implement**

In `src/pages/ProfilePage.jsx`, add the import and a `NicknameCard` component above `ProfilePage`:

```jsx
import { useNicknameClaim } from "../hooks/useNicknameClaim";
```

```jsx
function NicknameCard({ profile, t }) {
  const { nickname, setNickname, error, submitting, submit } =
    useNicknameClaim({ initialNickname: profile?.nickname ?? "" });

  return (
    <Card>
      <CardTitle>{t("profile.nicknameTitle")}</CardTitle>
      <p>{t("profile.nicknameCurrent", { nickname: profile?.nickname })}</p>
      <Input
        placeholder={t("nickname.placeholder")}
        value={nickname}
        inputChanged={(e) => setNickname(e.target.value)}
      />
      {error && <ErrorText>{error}</ErrorText>}
      <ButtonRow>
        <Button
          visible
          disabled={submitting || nickname === profile?.nickname}
          clicked={submit}
        >
          {t("profile.nicknameSave")}
        </Button>
      </ButtonRow>
    </Card>
  );
}
```

Render it in `ProfilePage`, right after the account-info `Card` and before `DangerCard`:

```jsx
      <Card>
        <CardTitle>{t("profile.accountInfo")}</CardTitle>
        <p>{t("profile.email", { email: user.email })}</p>
        <Button visible btnType="ghost" clicked={logout}>
          {t("profile.logout")}
        </Button>
      </Card>

      <NicknameCard profile={profile} t={t} />

      <DangerCard>
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx vitest run src/pages/ProfilePage.test.jsx src/locales/locales.test.js`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/pages/ProfilePage.jsx src/pages/ProfilePage.test.jsx src/locales/sk.json src/locales/en.json
git commit -m "feat: add a nickname edit card to ProfilePage"
```

---

### Task 11: Lists service layer + `ListsContext` — drop email denormalization, add nickname fields

**Files:**
- Modify: `src/services/lists.real.js`
- Modify: `src/services/lists.mock.js`
- Modify: `src/services/lists.js`
- Modify: `src/services/mockStore.js`
- Modify: `src/contexts/ListsContext.jsx`
- Modify: `src/contexts/ListsContext.test.jsx`
- Modify: `src/services/mockStore.test.js`

**Interfaces:**
- Produces (changed): `createList(uid, name, listSlug)` (dropped `ownerEmail` param), `markItemDone(listId, itemId, uid, nickname)`, `markItemUndone(listId, itemId, uid, nickname)` (renamed 4th param from `email`), `createNote(listId, itemId, text, uid, nickname)` (writes `createdByNickname`, no longer writes `createdByEmail`), `shareList(listId, inviteeUid)` (dropped email param, `sharedWith` values become `true`). Consumed by Tasks 12/13 (rendering) and already-existing callers everywhere else in the app.

- [ ] **Step 1: Update `ListsContext.test.jsx`'s mocked `useAuth` and the affected assertions**

```js
vi.mock("./AuthContext", () => ({
  useAuth: () => ({
    user: { uid: "test-uid", email: "alice@example.com" },
    profile: { nickname: "alice" },
  }),
}));
```

Update the `createList` test:

```js
describe("ListsContext createList", () => {
  it("passes the given slug through to the service layer, without an email", async () => {
    render(
      <ListsProvider>
        <CreateListProbe />
      </ListsProvider>,
    );
    emitLists({});

    await userEvent.click(screen.getByText("create"));

    expect(createList).toHaveBeenCalledWith(
      "test-uid",
      "Nový zoznam",
      "novy-zoznam",
    );
  });
});
```

Update the `markItemDone`/`markItemUndone` tests:

```js
describe("ListsContext markItemDone / markItemUndone", () => {
  it("marks an item done, passing the current user's uid and nickname", async () => {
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
      "alice",
    );
  });

  it("marks an item undone, passing the current user's uid and nickname", async () => {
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
      "alice",
    );
  });
});
```

Update the `addNote` test:

```js
  it("addNote calls the service layer with the current list, open item, uid, and nickname", async () => {
    render(
      <ListsProvider>
        <CanDeleteListProbe listId="list-1" listName="Nákup" />
        <NotesProbe itemId="item-1" />
      </ListsProvider>,
    );
    emitLists({ "list-1": { listName: "Nákup" } });
    await userEvent.click(screen.getByText("select"));
    await userEvent.click(screen.getByText("open notes"));

    await userEvent.click(screen.getByText("add note"));

    expect(createNote).toHaveBeenCalledWith(
      "list-1",
      "item-1",
      "Skús eshop X",
      "test-uid",
      "alice",
    );
  });
```

Add a new test asserting `shareList`'s success path drops the email arg:

```js
describe("ListsContext shareList success", () => {
  it("calls the service layer with only the invitee's uid, not their email", async () => {
    findUserByEmail.mockResolvedValueOnce({
      uid: "invitee-uid",
      email: "carol@example.com",
    });
    shareList.mockResolvedValueOnce(undefined);

    render(
      <ListsProvider>
        <ShareListProbe listId="list-1" email="carol@example.com" />
      </ListsProvider>,
    );
    emitLists({ "list-1": { listName: "Nákup" } });

    await userEvent.click(screen.getByText("share"));

    expect(shareList).toHaveBeenCalledWith("list-1", "invitee-uid");
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/contexts/ListsContext.test.jsx`
Expected: FAIL — call-arg mismatches

- [ ] **Step 3: Implement `ListsContext.jsx` changes**

```jsx
  const { user, profile } = useAuth();
```

```jsx
  const createList = async (name, listSlug) => {
    if (!user) return;
    await serviceCreateList(user.uid, name, listSlug);
  };
```

```jsx
  const markItemDone = async (itemId) => {
    await serviceMarkItemDone(currentListId, itemId, user.uid, profile.nickname);
  };

  const markItemUndone = async (itemId) => {
    await serviceMarkItemUndone(currentListId, itemId, user.uid, profile.nickname);
  };
```

```jsx
  const addNote = async (text) => {
    if (!currentListId || !openNotesItemId || !user) return;
    await serviceCreateNote(
      currentListId,
      openNotesItemId,
      text,
      user.uid,
      profile.nickname,
    );
  };
```

```jsx
  const shareList = async (listId, email) => {
    const invitee = await findUserByEmail(email);
    if (!invitee) {
      setListsError(t("share.userNotFound"));
      return;
    }
    await serviceShareList(listId, invitee.uid);
  };
```

- [ ] **Step 4: Run `ListsContext.test.jsx` again to verify it passes**

Run: `npx vitest run src/contexts/ListsContext.test.jsx`
Expected: PASS

- [ ] **Step 5: Implement `lists.real.js` changes**

Remove `getDoc` from the firestore import (now unused):

```js
import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  updateDoc,
  where,
  serverTimestamp,
  writeBatch,
} from "firebase/firestore";
```

Simplify `subscribeToLists` (drop the ownerEmail-backfill block):

```js
export function subscribeToLists(uid, onNext, onError) {
  const db = getFirebaseDb();
  const listsQuery = query(
    collection(db, "lists"),
    where("members", "array-contains", uid),
  );

  return onSnapshot(
    listsQuery,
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
```

Drop `ownerEmail` from `createList`:

```js
export async function createList(uid, name, listSlug) {
  const db = getFirebaseDb();
  await addDoc(collection(db, "lists"), {
    listName: name,
    listSlug,
    ownerId: uid,
    members: [uid],
    sharedWith: {},
    createdAt: serverTimestamp(),
  });
}
```

Rename `email` → `nickname` in `markItemDone`/`markItemUndone`:

```js
export async function markItemDone(listId, itemId, uid, nickname) {
  await updateDoc(doc(getFirebaseDb(), "lists", listId, "items", itemId), {
    listItemDone: true,
    doneBy: arrayUnion({ uid, nickname, at: Date.now() }),
  });
}

export async function markItemUndone(listId, itemId, uid, nickname) {
  await updateDoc(doc(getFirebaseDb(), "lists", listId, "items", itemId), {
    listItemDone: false,
    undoneBy: arrayUnion({ uid, nickname, at: Date.now() }),
  });
}
```

Change `createNote` to write `createdByNickname` instead of `createdByEmail`:

```js
export async function createNote(listId, itemId, noteText, uid, nickname) {
  const db = getFirebaseDb();
  const batch = writeBatch(db);
  const noteRef = doc(
    collection(db, "lists", listId, "items", itemId, "notes"),
  );
  batch.set(noteRef, {
    noteText,
    createdBy: uid,
    createdByNickname: nickname,
    createdAt: serverTimestamp(),
  });
  batch.update(doc(db, "lists", listId, "items", itemId), {
    lastNoteAt: serverTimestamp(),
    [`notesViewedBy.${uid}`]: serverTimestamp(),
  });
  await batch.commit();
}
```

Drop the email param from `shareList`, and write `true` instead of the email as the `sharedWith` value:

```js
export async function shareList(listId, inviteeUid) {
  await updateDoc(doc(getFirebaseDb(), "lists", listId), {
    [`sharedWith.${inviteeUid}`]: true,
    members: arrayUnion(inviteeUid),
  });
}
```

(`findUserByEmail`, `removeShare`, `deleteList`, item/note CRUD, `markNotesViewed`/`markNotesUnread` are unchanged.)

- [ ] **Step 6: Implement `lists.mock.js` changes**

```js
export async function createList(uid, name, listSlug) {
  store.createList(uid, name, listSlug);
}
```

```js
export async function markItemDone(listId, itemId, uid, nickname) {
  store.markItemDone(listId, itemId, uid, nickname);
}

export async function markItemUndone(listId, itemId, uid, nickname) {
  store.markItemUndone(listId, itemId, uid, nickname);
}
```

```js
export async function createNote(listId, itemId, noteText, uid, nickname) {
  store.createNote(listId, itemId, noteText, uid, nickname);
}
```

```js
export async function shareList(listId, inviteeUid) {
  store.shareList(listId, inviteeUid);
}
```

`src/services/lists.js`'s destructured re-export list needs no changes (same names).

- [ ] **Step 7: Implement `mockStore.js` changes**

Drop `ownerEmail:` from `createList`:

```js
export function createList(uid, name, listSlug) {
  ensureStore();
  const id = nextId();
  listsById.set(id, {
    listName: name,
    listSlug,
    ownerId: uid,
    members: [uid],
    sharedWith: {},
    createdAt: nextCreatedAt(),
  });
  itemsByListId.set(id, new Map());
  listsTopic.publish();
}
```

Drop the email param from `shareList`, write `true`:

```js
export function shareList(listId, inviteeUid) {
  ensureStore();
  const list = listsById.get(listId);
  listsById.set(listId, {
    ...list,
    members: [...new Set([...list.members, inviteeUid])],
    sharedWith: { ...list.sharedWith, [inviteeUid]: true },
  });
  listsTopic.publish();
}
```

Rename `email` → `nickname` in `markItemDone`/`markItemUndone`:

```js
export function markItemDone(listId, itemId, uid, nickname) {
  ensureStore();
  const items = itemsByListId.get(listId);
  const item = items.get(itemId);
  items.set(itemId, {
    ...item,
    listItemDone: true,
    doneBy: [...(item.doneBy || []), { uid, nickname, at: Date.now() }],
  });
  getItemsTopic(listId).publish();
}

export function markItemUndone(listId, itemId, uid, nickname) {
  ensureStore();
  const items = itemsByListId.get(listId);
  const item = items.get(itemId);
  items.set(itemId, {
    ...item,
    listItemDone: false,
    undoneBy: [...(item.undoneBy || []), { uid, nickname, at: Date.now() }],
  });
  getItemsTopic(listId).publish();
}
```

Change `createNote` to write `createdByNickname`:

```js
export function createNote(listId, itemId, noteText, uid, nickname) {
  ensureStore();
  const list = listsById.get(listId);
  const item = itemsByListId.get(listId).get(itemId);
  if (list.notesEnabled === false || item.notesEnabled === false) {
    throw new Error("Poznámky sú pre túto položku alebo zoznam vypnuté.");
  }
  const key = noteKey(listId, itemId);
  if (!notesByItemKey.has(key)) notesByItemKey.set(key, new Map());
  notesByItemKey.get(key).set(nextId(), {
    noteText,
    createdBy: uid,
    createdByNickname: nickname,
    createdAt: nextCreatedAt(),
  });
  getNotesTopic(listId, itemId).publish();

  const items = itemsByListId.get(listId);
  const stampedAt = nextCreatedAt();
  items.set(itemId, {
    ...item,
    lastNoteAt: stampedAt,
    notesViewedBy: { ...(item.notesViewedBy || {}), [uid]: stampedAt },
  });
  getItemsTopic(listId).publish();
}
```

In `seed()`, remove the `ownerEmail:` line from all three `listsById.set(...)` calls (`nakupId`, `drogeriaId`, `darcekyId`) and the `sharedWith` map's values for the `nakupId` list stay keyed the same but change their values to `true`:

```js
  listsById.set(nakupId, {
    listName: "Nákup",
    listSlug: "nakup",
    ownerId: aliceUid,
    members: [aliceUid, bobUid, adminUid],
    sharedWith: {
      [bobUid]: true,
      [adminUid]: true,
    },
    createdAt: nextCreatedAt(),
  });
```

(and drop `ownerEmail: "bob@example.com"` / `ownerEmail: "alice@example.com"` from the `drogeriaId`/`darcekyId` lists respectively, no other change needed there since their `sharedWith` is already `{}`)

- [ ] **Step 8: Update `mockStore.test.js` seed/shared-list assertions**

Search this file for any assertion that reads `sharedWith[...]` as an email string or `ownerEmail` — per the earlier `grep`, none currently exist, so no changes should be required here. Run the full mock store suite (Step 9 below) to confirm.

- [ ] **Step 9: Run the full affected test suite**

Run: `npx vitest run src/contexts/ListsContext.test.jsx src/services/`
Expected: PASS

- [ ] **Step 10: Commit**

```bash
git add src/services/lists.real.js src/services/lists.mock.js src/services/mockStore.js src/contexts/ListsContext.jsx src/contexts/ListsContext.test.jsx src/services/mockStore.test.js
git commit -m "feat: stop denormalizing email on lists/items/notes, use nickname instead"
```

---

### Task 12: `ListRow` doneBy/undoneBy nickname fallback

**Files:**
- Modify: `src/components/lists/ListRow.jsx`
- Modify: `src/components/lists/ListRow.test.jsx`
- Modify: `src/locales/sk.json`
- Modify: `src/locales/en.json`

**Interfaces:**
- Consumes: Task 11's renamed `doneBy`/`undoneBy[].nickname` field (falls back to legacy `.email` for pre-existing entries).

- [ ] **Step 1: Rename the i18n interpolation key**

`sk.json` — change the two existing lines:

```json
  "item.historyDone": "{{name}} – dokončené {{time}}",
  "item.historyUndone": "{{name}} – vrátené {{time}}",
```

`en.json` — same rename:

```json
  "item.historyDone": "{{name}} – done {{time}}",
  "item.historyUndone": "{{name}} – undone {{time}}",
```

- [ ] **Step 2: Write the failing test**

Add to `src/components/lists/ListRow.test.jsx`, inside `describe("ListRow done/undone history", ...)`:

```jsx
  it("prefers the nickname field over the email-derived fallback when both would be present", async () => {
    render(
      <ThemeProvider theme={theme}>
        <ListRow
          itemKey="item-1"
          content="Mlieko"
          done
          clicked={vi.fn()}
          markdone={vi.fn()}
          onDelete={vi.fn()}
          doneBy={[{ uid: "u1", nickname: "Zuzka", at: 1000 }]}
          isSharedList
        />
      </ThemeProvider>,
    );

    await userEvent.click(
      screen.getByRole("button", { name: "zobraziť históriu položky" }),
    );

    expect(screen.getByText(/Zuzka/)).toBeInTheDocument();
  });
```

(The existing `DONE_BY = [{ uid: "u1", email: "bob@example.com", at: 1000 }]`-based tests already assert `/bob/` shows up, which continues to exercise the fallback path unchanged — no edits needed to those.)

- [ ] **Step 3: Run test to verify it fails**

Run: `npx vitest run src/components/lists/ListRow.test.jsx`
Expected: FAIL — `entry.nickname` doesn't exist yet as a rendered field, current code always does `entry.email.split("@")[0]` and would crash on an entry with no `email`

- [ ] **Step 4: Implement**

```jsx
      {historyEntries.map((entry) => (
        <HistoryEntry key={`${entry.action}-${entry.at}-${entry.uid}`}>
          {t(
            entry.action === "done"
              ? "item.historyDone"
              : "item.historyUndone",
            {
              name: entry.nickname ?? entry.email.split("@")[0],
              time: formatRelativeTime(entry.at, i18n.language),
            },
          )}
        </HistoryEntry>
      ))}
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx vitest run src/components/lists/ListRow.test.jsx src/locales/locales.test.js`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/components/lists/ListRow.jsx src/components/lists/ListRow.test.jsx src/locales/sk.json src/locales/en.json
git commit -m "feat: render nickname (falling back to email local-part) in item history"
```

---

### Task 13: `NotesModal` createdByNickname fallback

**Files:**
- Modify: `src/components/modals/NotesModal.jsx`
- Modify: `src/components/modals/NotesModal.test.jsx`

**Interfaces:**
- Consumes: Task 11's `createdByNickname` field (falls back to `createdByEmail`'s local part for pre-existing notes — note this *tightens* legacy rendering, which used to show the full email).

- [ ] **Step 1: Update the failing/changing tests**

In `src/components/modals/NotesModal.test.jsx`, change the three tests that currently assert the full email is shown:

```jsx
  it("renders each note's text and, for a legacy note with no nickname, the email's local part (not the full email)", () => {
    renderModal({
      notes: {
        "note-1": {
          noteText: "Skús eshop X",
          createdBy: "bob-uid",
          createdByEmail: "bob@example.com",
          createdAt: 1000,
        },
      },
    });

    expect(screen.getByText("Skús eshop X")).toBeInTheDocument();
    expect(screen.getByText(/^bob –/)).toBeInTheDocument();
    expect(screen.queryByText(/bob@example\.com/)).not.toBeInTheDocument();
  });

  it("renders a note with a pending (null) createdAt without throwing or showing an absurd relative time", () => {
    renderModal({
      notes: {
        "note-1": {
          noteText: "Čerstvá poznámka",
          createdBy: "bob-uid",
          createdByEmail: "bob@example.com",
          createdAt: null,
        },
      },
    });

    expect(screen.getByText("Čerstvá poznámka")).toBeInTheDocument();
    const meta = screen.getByText(/^bob –/);
    expect(meta.textContent).not.toMatch(/56/);
  });

  it("renders a note with a Timestamp-like createdAt using the toMillis() path", () => {
    renderModal({
      notes: {
        "note-1": {
          noteText: "Poznámka s timestampom",
          createdBy: "bob-uid",
          createdByEmail: "bob@example.com",
          createdAt: { toMillis: () => 5000 },
        },
      },
    });

    expect(screen.getByText("Poznámka s timestampom")).toBeInTheDocument();
    expect(screen.getByText(/^bob –/)).toBeInTheDocument();
  });
```

Add a new test for the preferred nickname path:

```jsx
  it("prefers createdByNickname over the email-derived fallback when both are present", () => {
    renderModal({
      notes: {
        "note-1": {
          noteText: "Skús eshop X",
          createdBy: "bob-uid",
          createdByNickname: "Bobík",
          createdByEmail: "bob@example.com",
          createdAt: 1000,
        },
      },
    });

    expect(screen.getByText(/^Bobík –/)).toBeInTheDocument();
  });
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/components/modals/NotesModal.test.jsx`
Expected: FAIL — current code still renders the full `bob@example.com`

- [ ] **Step 3: Implement**

```jsx
                  <NoteMeta>
                    {note.createdByNickname ?? note.createdByEmail.split("@")[0]}
                    {" – "}
                    {formatRelativeTime(
                      noteTimestampMs(note.createdAt),
                      i18n.language,
                    )}
                  </NoteMeta>
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/components/modals/NotesModal.test.jsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/components/modals/NotesModal.jsx src/components/modals/NotesModal.test.jsx
git commit -m "feat: render createdByNickname in notes, tightening the legacy full-email fallback to local-part"
```

---

### Task 14: Live owner nickname in `ListOfLists` and `ListDetailsPage`

**Files:**
- Modify: `src/components/lists/ListOfLists.jsx`
- Modify: `src/components/lists/ListOfLists.test.jsx`
- Modify: `src/pages/ListDetailsPage.jsx`
- Modify: `src/pages/ListDetailsPage.test.jsx`

**Interfaces:**
- Consumes: Task 7's `useUserNicknames`.

- [ ] **Step 1: Update `ListOfLists.test.jsx`**

Add a module mock and default resolution, and rewrite the owner-tag test to be async:

```jsx
import { fetchNicknames } from "../../services/auth";

vi.mock("../../services/auth", () => ({
  fetchNicknames: vi.fn().mockResolvedValue({}),
}));
```

```jsx
  it("shows the owner's nickname tag for a list you don't own", async () => {
    fetchNicknames.mockResolvedValue({ "someone-else-uid": "bob" });
    renderLists({
      list1: {
        listName: "Zdieľaný",
        ownerId: "someone-else-uid",
        listSlug: "zdielany",
      },
    });

    expect(await screen.findByText("(bob)")).toBeInTheDocument();
  });
```

(the `ownerEmail` field is dropped from this test's fixture entirely; the "does not show an owner tag for a list you own" test is unaffected since `otherOwnerIds` excludes the current user)

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/components/lists/ListOfLists.test.jsx`
Expected: FAIL — component still reads `listData.ownerEmail`, never calls `fetchNicknames`

- [ ] **Step 3: Implement `ListOfLists.jsx`**

```jsx
import { useUserNicknames } from "../../hooks/useUserNicknames";
```

```jsx
function ListOfLists({ lists, clicked, loadingLists, onCreateList }) {
  const { user } = useAuth();
  const { t } = useTranslation();

  const otherOwnerIds = lists
    ? [
        ...new Set(
          Object.values(lists)
            .filter((l) => l.ownerId !== user?.uid)
            .map((l) => l.ownerId),
        ),
      ]
    : [];
  const ownerNicknames = useUserNicknames(otherOwnerIds);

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
          const ownerNickname = ownerNicknames[listData.ownerId];
          return (
            <ListRowStyled
              key={listId}
              onClick={() => clicked(listId, listData)}
            >
              <ListName>
                {listData.listName}
                {!isOwner && ownerNickname && (
                  <OwnerTag>({ownerNickname})</OwnerTag>
                )}
              </ListName>
              <Chevron />
            </ListRowStyled>
          );
        })}
      </>
    );
  }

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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/components/lists/ListOfLists.test.jsx`
Expected: PASS

- [ ] **Step 5: Update `ListDetailsPage.test.jsx`**

Add the module mock near the top (alongside the other `vi.mock` calls):

```jsx
vi.mock("../services/auth", () => ({
  fetchNicknames: vi.fn().mockResolvedValue({}),
}));
```

```jsx
import { fetchNicknames } from "../services/auth";
```

Rewrite the owner-tag test:

```jsx
  it("shows the owner's nickname tag for a non-owner member, and hides it for the owner", async () => {
    fetchNicknames.mockResolvedValue({ "user-1": "alice" });
    useAuth.mockReturnValue({
      user: { uid: "user-2", email: "bob@example.com" },
    });
    const lists = {
      list1: { ...LIST, members: ["user-1", "user-2"] },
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

    expect(await screen.findByText("(alice)")).toBeInTheDocument();
  });
```

- [ ] **Step 6: Run test to verify it fails**

Run: `npx vitest run src/pages/ListDetailsPage.test.jsx -t "owner"`
Expected: FAIL — component still reads `list.ownerEmail`

- [ ] **Step 7: Implement `ListDetailsPage.jsx`**

```jsx
import { useUserNicknames } from "../hooks/useUserNicknames";
```

Right after the `list` `useMemo` (and before the `useEffect`s that follow it, so this hook call is unconditional relative to the early `loadingLists`/`!list` returns further down):

```jsx
  const list = useMemo(
    () => findListBySlug(userId, listSlug),
    [findListBySlug, userId, listSlug],
  );

  const ownerNicknames = useUserNicknames(
    list && list.ownerId !== user.uid ? [list.ownerId] : [],
  );
```

In the header render:

```jsx
        <ListNameHeading>
          {list.listName}
          {!isCurrentListOwner && ownerNicknames[list.ownerId] && (
            <OwnerTag>({ownerNicknames[list.ownerId]})</OwnerTag>
          )}
        </ListNameHeading>
```

- [ ] **Step 8: Run tests to verify they pass**

Run: `npx vitest run src/pages/ListDetailsPage.test.jsx`
Expected: PASS (full file — confirm no other test regressed)

- [ ] **Step 9: Commit**

```bash
git add src/components/lists/ListOfLists.jsx src/components/lists/ListOfLists.test.jsx src/pages/ListDetailsPage.jsx src/pages/ListDetailsPage.test.jsx
git commit -m "feat: replace denormalized ownerEmail with a live nickname lookup in ListOfLists and ListDetailsPage"
```

---

### Task 15: Live member nicknames in `ShareListModal`

**Files:**
- Modify: `src/components/modals/ShareListModal.jsx`
- Modify: `src/components/modals/ShareListModal.test.jsx`

**Interfaces:**
- Consumes: Task 7's `useUserNicknames`.

- [ ] **Step 1: Update the test**

```jsx
import { fetchNicknames } from "../../services/auth";

vi.mock("../../services/auth", () => ({
  fetchNicknames: vi.fn().mockResolvedValue({}),
}));
```

```jsx
  it("shows the translated 'shared with' label, the member's live nickname, and remove button for a member", async () => {
    fetchNicknames.mockResolvedValue({ "member-uid": "bob" });
    renderModal({
      listData: { sharedWith: { "member-uid": true } },
    });

    expect(screen.getByText("Zdieľané s:")).toBeInTheDocument();
    expect(await screen.findByText("bob")).toBeInTheDocument();
    expect(screen.getByText("Odobrať")).toBeInTheDocument();
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/components/modals/ShareListModal.test.jsx`
Expected: FAIL — component still reads `sharedWith` values as emails

- [ ] **Step 3: Implement**

```jsx
import { useUserNicknames } from "../../hooks/useUserNicknames";
```

Rename the `MemberEmail` styled component to `MemberNickname`:

```jsx
const MemberNickname = styled.span`
  color: ${(props) => props.theme.colors.text};
  font-size: 0.88rem;
`;
```

```jsx
function ShareListModal({
  listId,
  listData,
  ownerId,
  onShare,
  onRemoveShare,
  onClose,
}) {
  const { t } = useTranslation();
  const [email, setEmail] = useState("");
  const [localError, setLocalError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const memberUids = listData?.sharedWith
    ? Object.keys(listData.sharedWith)
    : [];
  const nicknames = useUserNicknames(memberUids);

  const handleShare = async () => {
    if (!email.trim()) return;
    setLocalError(null);
    setSubmitting(true);
    try {
      await onShare(listId, email.trim());
      setEmail("");
    } catch (err) {
      setLocalError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal onClose={onClose}>
      <Title>{t("list.share")}</Title>

      <Field>
        <Input
          type="email"
          placeholder={t("common.emailPlaceholder")}
          value={email}
          inputChanged={(e) => setEmail(e.target.value)}
        />
        {localError && <ErrorText>{localError}</ErrorText>}
        <Button visible clicked={handleShare} disabled={submitting}>
          {t("share.invite")}
        </Button>
      </Field>

      {memberUids.length > 0 && (
        <MembersList>
          <MembersHeading>{t("share.sharedWith")}</MembersHeading>
          {memberUids.map((uid) => (
            <MemberRow key={uid}>
              <MemberNickname>{nicknames[uid] ?? "…"}</MemberNickname>
              {uid !== ownerId && (
                <RemoveBtn onClick={() => onRemoveShare(listId, uid)}>
                  {t("share.remove")}
                </RemoveBtn>
              )}
            </MemberRow>
          ))}
        </MembersList>
      )}

      <CloseRow>
        <Button visible btnType="ghost" clicked={onClose}>
          {t("common.close")}
        </Button>
      </CloseRow>
    </Modal>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/components/modals/ShareListModal.test.jsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/components/modals/ShareListModal.jsx src/components/modals/ShareListModal.test.jsx
git commit -m "feat: show live member nicknames in ShareListModal instead of stored emails"
```

---

### Task 16: `UserMenu` renders nickname directly

**Files:**
- Modify: `src/components/navigation/UserMenu.jsx`
- Modify: `src/components/navigation/UserMenu.test.jsx`
- Modify: `src/components/navigation/NavigationItems.jsx`

**Interfaces:**
- Produces (changed): `UserMenu`'s prop is now `nickname: string` instead of `user: { email }`.

- [ ] **Step 1: Update the test**

```jsx
// src/components/navigation/UserMenu.test.jsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../../i18n";
import theme from "../../theme";
import UserMenu from "./UserMenu";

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
        <UserMenu nickname="alice" close={() => {}} {...props} />
      </ThemeProvider>
    </MemoryRouter>,
  );
}

describe("UserMenu", () => {
  it("shows the translated profile link (not a bare logout link) after opening the dropdown", async () => {
    renderUserMenu();

    await userEvent.click(screen.getByText("alice"));

    expect(screen.getAllByText("Profil").length).toBeGreaterThan(0);
    expect(screen.queryByText("Odhlásiť")).not.toBeInTheDocument();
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
    renderUserMenu({
      unreadNoteItems: UNREAD_ITEMS,
      onSelectUnreadItem,
      close,
    });

    await userEvent.click(screen.getByText("alice"));
    expect(screen.getByText("Nové poznámky")).toBeInTheDocument();

    await userEvent.click(screen.getByText("Chlieb"));

    expect(onSelectUnreadItem).toHaveBeenCalledWith(UNREAD_ITEMS[0]);
    expect(close).toHaveBeenCalled();
    expect(screen.queryByText("Profil")).not.toBeInTheDocument();
  });

  it("renders a different displayed nickname than a plain email local-part when given one with different casing", () => {
    renderUserMenu({ nickname: "Zuzka22" });
    expect(screen.getByText("Zuzka22")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/components/navigation/UserMenu.test.jsx`
Expected: FAIL — `user` is undefined, `user.email.split` throws

- [ ] **Step 3: Implement**

```jsx
// src/components/navigation/UserMenu.jsx
import { useState, useEffect, useRef } from "react";
import { NavLink } from "react-router-dom";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import avatarIcon from "../../assets/avatarIcon.svg";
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

function UserMenu({ nickname, close, unreadNoteItems = [], onSelectUnreadItem }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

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
            to="/profile"
            onClick={() => {
              setOpen(false);
              close && close();
            }}
          >
            <img src={avatarIcon} alt="" width={16} height={16} />
            {t("userMenu.profile")}
          </NavLink>
        </Dropdown>
      )}
    </UserMenuLi>
  );
}

export default UserMenu;
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/components/navigation/UserMenu.test.jsx`
Expected: PASS

- [ ] **Step 5: Update the caller**

```jsx
// src/components/navigation/NavigationItems.jsx
  const { user, profile } = useAuth();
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
          nickname={profile?.nickname}
          close={close}
          unreadNoteItems={showUnreadNotes ? unreadNoteItems : []}
          onSelectUnreadItem={onSelectUnreadItem}
        />
      ) : (
```

- [ ] **Step 6: Run the navigation test suite**

Run: `npx vitest run src/components/navigation/`
Expected: PASS (NavigationItems.test.jsx only exercises the logged-out path, so it's unaffected)

- [ ] **Step 7: Commit**

```bash
git add src/components/navigation/UserMenu.jsx src/components/navigation/UserMenu.test.jsx src/components/navigation/NavigationItems.jsx
git commit -m "feat: render the user's nickname directly in UserMenu instead of deriving it from email"
```

---

### Task 17: Mock seed for e2e, new e2e coverage, and version bump

**Files:**
- Modify: `e2e/helpers.js`
- Create: `e2e/nickname-adoption.spec.js`
- Modify: `package.json`

**Interfaces:**
- Consumes: Task 3's `LEGACY` mock seed account (already added in `mockStore.js`'s `seed()`).

- [ ] **Step 1: Add a `LEGACY` export to `e2e/helpers.js`**

```js
export const ALICE = { email: "alice@example.com", password: "Alice1234" };
export const BOB = { email: "bob@example.com", password: "Bob12345" };
export const ADMIN = { email: "admin@example.com", password: "Admin1234" };
export const LEGACY = { email: "legacy@example.com", password: "Legacy1234" };
```

(rest of the file unchanged — the existing `login()` helper waits for "Moje zoznamy", which a gated legacy account will never reach, so the new spec drives its own login form fill instead of using that helper for the gate scenario)

- [ ] **Step 2: Write the e2e spec**

```js
// e2e/nickname-adoption.spec.js
import { test, expect } from "@playwright/test";
import { ALICE, BOB, LEGACY, login } from "./helpers.js";

test.describe("user nickname adoption", () => {
  test("a new signup chooses a nickname before reaching the app", async ({
    page,
  }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: "Zaregistrovať sa" }).click();

    await page.getByPlaceholder("e-mailová adresa").fill("nova@example.com");
    await page.getByPlaceholder("heslo").fill("Heslo1234");
    await page.getByPlaceholder("Prezývka").fill("Novacka");
    await page.getByRole("button", { name: "Registrácia" }).click();

    await page.waitForURL("**/list-editor");
    await expect(page.getByText("Moje zoznamy")).toBeVisible();
  });

  test("an existing seeded account without a nickname hits the blocking gate on login", async ({
    page,
  }) => {
    await page.goto("/login");
    await page.getByPlaceholder("e-mailová adresa").fill(LEGACY.email);
    await page.getByPlaceholder("heslo").fill(LEGACY.password);
    await page.getByRole("button", { name: "Prihlásenie" }).click();

    await expect(page.getByText("Zvoľte si prezývku")).toBeVisible();
    await expect(page.getByText("Moje zoznamy")).not.toBeVisible();

    await page.getByPlaceholder("Prezývka").fill("Legacák");
    await page.getByRole("button", { name: "Pokračovať" }).click();

    await expect(page.getByText("Zvoľte si prezývku")).not.toBeVisible();
    await expect(page.getByText("Moje zoznamy")).toBeVisible();
  });

  test("ShareListModal reflects a member's current nickname live, including one set after the share happened", async ({
    page,
  }) => {
    await login(page, ALICE);
    await page.getByText("Nákup").click();
    await page.getByRole("button", { name: "Zdieľať zoznam" }).click();

    await expect(page.getByText("bob")).toBeVisible();

    await page.getByRole("button", { name: "Zatvoriť" }).click();

    // In a second tab, bob changes his nickname.
    const bobContext = await page.context().browser().newContext();
    const bobPage = await bobContext.newPage();
    await login(bobPage, BOB);
    await bobPage.goto("/profile");
    const nicknameInput = bobPage.getByPlaceholder("Prezývka");
    await nicknameInput.fill("Bobík");
    await bobPage.getByText("Uložiť prezývku").click();
    await expect(bobPage.getByText("Aktuálna prezývka: Bobík")).toBeVisible();
    await bobContext.close();

    // Re-opening the modal re-fetches (a fresh render), reflecting the change.
    await page.getByRole("button", { name: "Zdieľať zoznam" }).click();
    await expect(page.getByText("Bobík")).toBeVisible();
  });
});
```

- [ ] **Step 3: Run the e2e suite**

Run: `npm run test:e2e -- nickname-adoption`
Expected: PASS on both the `mobile` and `desktop` projects

- [ ] **Step 4: Bump the package version**

In `package.json`, change:

```json
  "version": "0.22.40",
```

to:

```json
  "version": "0.22.41",
```

- [ ] **Step 5: Run the full test suite one more time before committing**

Run: `npm test && npm run lint`
Expected: all unit/component tests pass, no lint errors

- [ ] **Step 6: Commit**

```bash
git add e2e/helpers.js e2e/nickname-adoption.spec.js package.json
git commit -m "test: add e2e coverage for nickname signup/gate/live-sharing; bump version to 0.22.41"
```

---

## Final verification

After all 17 tasks:

- [ ] Run `npm run lint` — no errors.
- [ ] Run `npm test` — full unit/component suite passes.
- [ ] Run `npm run test:e2e` — full Playwright suite passes (including the pre-existing `account-deletion.spec.js`, `login.spec.js`, `route-to-list-details.spec.js`, etc. — none of their assertions were touched, but they exercise the same real `mockStore`/`AuthContext` code paths this feature changed).
- [ ] Run `npm run build` — production build succeeds.
- [ ] Manually smoke-test under `npm run dev:mock`: sign up a new account (nickname required), log in as `legacy@example.com` / `Legacy1234` and confirm the gate blocks until a nickname is set, share a list and confirm the modal shows nicknames not emails, mark an item done/undone on a shared list and expand history to see the nickname, add a note and confirm the author shows as a nickname.
