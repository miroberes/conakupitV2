# Local Firebase mock for offline development

Date: 2026-07-28

## Context

Right now `npm run dev` always talks to the real `conakupit-v2` Firebase project: real Auth, real Firestore, and (as the item-catalog feature's rollout showed) a real dependency on CI having deployed the current `firestore.rules` before any new collection can be exercised. There's no way to run the app locally without a working real Firebase project in front of it.

The goal: a `npm run dev:mock` mode that runs the full app — login, lists, items, sharing, and the item catalog — entirely against local, in-memory fake data, with no real Firebase project, no `.env` file, and no local Firebase background process (e.g. the Emulator Suite) involved at all.

## Scope

In scope:

- A service-layer boundary (`src/services/`) sitting between the three contexts (`AuthContext`, `ListsContext`, `CatalogContext`) and Firebase, so each context calls a same-shaped interface regardless of which backend is active.
- A real implementation of that interface (today's Firebase calls, relocated essentially unchanged) and a mock implementation (a small in-memory fake "database" with seed data).
- `npm run dev:mock` (`vite --mode mock`) as the toggle; `npm run dev`/`npm run build` are completely unaffected and keep using the real Firebase project exactly as today.
- Seed data covering two fake user accounts, two lists (one shared between them), items in a few states, and a handful of catalog items — enough to exercise every feature (including sharing and the catalog) without manual setup.
- Logging in via the existing real login form, using the seeded fake accounts' email/password.
- Updating the one existing context test (`CatalogContext.test.jsx`) to mock the new service-module boundary instead of `firebase/firestore` directly.

Out of scope (explicitly deferred):

- Enforcing `firestore.rules` locally (e.g. via the Firebase Local Emulator Suite) — this mock has no rules concept at all; every operation the UI can trigger is allowed.
- Persisting mock data across reloads or `npm run dev:mock` restarts — it always resets to the same seed data.
- Byte-for-byte parity with real Firebase SDK error codes/messages — the mock raises plain, readable error messages instead.
- Any new "switch user" UI — switching identity in mock mode means logging out and logging back in as the other seeded account through the existing login form.

## Design

### 1. Architecture and toggle

New `src/services/` directory:

```
src/services/
  mockStore.js       ← shared in-memory fake database + seed data + pub-sub helper
  auth.js            ← selector: exports mock or real implementation
  auth.real.js        ← today's firebase/auth calls, relocated
  auth.mock.js        ← fake implementation, backed by mockStore
  lists.js           ← selector
  lists.real.js
  lists.mock.js
  catalog.js         ← selector
  catalog.real.js
  catalog.mock.js
```

Each selector (`auth.js`, `lists.js`, `catalog.js`) does:

```js
import * as real from "./auth.real";
import * as mock from "./auth.mock";

const impl = import.meta.env.MODE === "mock" ? mock : real;

export const {
  login,
  signup,
  logout,
  resetPassword,
  subscribeToAuthState,
  upsertUserProfile,
} = impl;
```

`AuthContext.jsx`, `ListsContext.jsx`, and `CatalogContext.jsx` import from these selector files instead of `firebase/auth`/`firebase/firestore` directly. All the business-rule composition that currently lives in the contexts (list-must-be-empty-before-delete, list-name-must-be-unique, "user not found" on share) stays in the contexts exactly as it is today — only the primitive Firebase calls move into `*.real.js`.

**Making the toggle actually side-effect-free:** `src/firebase.js` changes from eagerly calling `initializeApp()`/`getAuth()`/`initializeFirestore()` at module load to a lazily-initialized singleton:

```js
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

`auth.real.js`/`lists.real.js`/`catalog.real.js` call `getFirebaseAuth()`/`getFirebaseDb()` from _inside_ their exported functions, never at module top level. Since `import.meta.env.MODE === "mock"` means the selectors never call into the real branch's functions, `ensureFirebase()` never runs in mock mode — real Firebase is never initialized, and no `.env` file is required.

`package.json` gains one script: `"dev:mock": "vite --mode mock"`. `npm run dev` and `npm run build` use Vite's default modes ("development"/"production"), so `import.meta.env.MODE === "mock"` is never true for them — zero risk of mock code shipping to production.

### 2. `mockStore.js`: shared fake database

Plain in-memory state (module-level, resets whenever the dev server restarts or the page does a full reload, since it's just JS module state — no localStorage, no IndexedDB):

```js
{
  users: Map<uid, { email }>,
  credentials: Map<email, { uid, password }>,   // for fake login checks
  lists: Map<listId, { listName, ownerId, ownerEmail, members: string[], sharedWith: Record<uid,email>, createdAt }>,
  items: Map<listId, Map<itemId, { listItemText, listItemDone, createdAt }>>,
  catalogItems: Map<catalogItemId, { text, category, createdAt }>,
  currentUser: { uid, email } | null,
}
```

- IDs: `crypto.randomUUID()`.
- `createdAt`: a module-level monotonically incrementing counter (not `Date.now()`), so ordering is always deterministic even for items created in the same tick.
- A small generic pub-sub helper (`createTopic()`) used for all three "onSnapshot-shaped" subscriptions (lists, items-per-list, catalog): `subscribe(callback)` registers and immediately invokes `callback` with the current filtered snapshot (matching real `onSnapshot`'s "fires once immediately" behavior), returns an unsubscribe function; any mutation calls `publish()` to re-notify all current subscribers.

**Seed data** (populated once when the module is first loaded):

- Users: `alice@example.com` / `Alice1234` (uid `mock-alice`), `bob@example.com` / `Bob12345` (uid `mock-bob`).
- List "Nákup" — owned by Alice, shared with Bob (`members: [mock-alice, mock-bob]`) — items: "Mlieko" (done), "Chlieb", "Vajcia".
- List "Drogéria" — owned by Bob, not shared — items: "Zubná pasta", "Šampón".
- Catalog items: Mlieko/Mliečne, Chlieb/Pekáreň, Maslo/Mliečne, Zubná pasta/Drogéria.

### 3. `auth.js` / `auth.real.js` / `auth.mock.js`

Interface (same exported names from both `.real.js` and `.mock.js`):

```
subscribeToAuthState(onUserChanged: (user | null) => void): unsubscribe
login(email, password): Promise<{ uid, email }>
signup(email, password): Promise<{ uid, email }>
logout(): Promise<void>
resetPassword(email): Promise<void>
upsertUserProfile(uid, email): Promise<void>
```

`auth.real.js` is today's `AuthContext.jsx` Firebase calls relocated as-is (using the lazy `getFirebaseAuth()`/`getFirebaseDb()` accessors). `AuthContext.jsx` itself keeps composing these exactly as today — e.g. its `login` function still calls `service.login(...)` then `service.upsertUserProfile(user.uid, user.email)` itself; the service doesn't bundle that composition.

`auth.mock.js`:

- `subscribeToAuthState` calls back immediately with `mockStore.currentUser`, and again whenever `login`/`signup`/`logout` change it.
- `login(email, password)` checks `mockStore.credentials`; on success sets `currentUser` and returns it; on failure rejects with `new Error("Nesprávny e-mail alebo heslo.")`.
- `signup(email, password)` works fully in mock mode too — generates a new uid, adds a credentials/user entry, logs in as the new account. This isn't restricted to the two seeded accounts.
- `logout()` clears `currentUser`.
- `resetPassword(email)` is a no-op that resolves (mirrors the UI's "reset email sent" confirmation without actually sending anything).
- `upsertUserProfile(uid, email)` writes into `mockStore.users`.

### 4. `lists.js` / `lists.real.js` / `lists.mock.js`

Interface:

```
subscribeToLists(uid, onNext, onError): unsubscribe
subscribeToItems(listId, onNext, onError): unsubscribe
createList(uid, ownerEmail, name): Promise<void>
updateList(listId, name): Promise<void>
hasItems(listId): Promise<boolean>
deleteList(listId): Promise<void>
createItem(listId, text): Promise<void>
updateItem(listId, itemId, fields): Promise<void>
deleteItem(listId, itemId): Promise<void>
findUserByEmail(email): Promise<{ uid, email } | null>
shareList(listId, inviteeUid, inviteeEmail): Promise<void>
removeShare(listId, uid): Promise<void>
getUserProfile(uid): Promise<{ email } | null>
```

`ListsContext.jsx` keeps composing these exactly as today:

- `deleteList(listId)` still calls `service.hasItems(listId)` first, and only calls `service.deleteList(listId)` if that's `false` — otherwise it sets the same "Zoznam ... nie je prázdny" error as today.
- `createList`/`updateList` still check name-uniqueness against the already-loaded `lists` state before calling the service.
- `shareList(listId, email)` still calls `service.findUserByEmail(email)` first, sets "Používateľ s týmto e-mailom neexistuje." if null, otherwise calls `service.shareList(listId, uid, email)`.
- The "backfill `ownerEmail` for shared lists via `users/{ownerId}`" logic currently inline in `ListsContext`'s `onSnapshot` handler moves into `lists.real.js`'s `subscribeToLists` (it's Firestore-specific batching detail); `lists.mock.js`'s `subscribeToLists` does the equivalent synchronous lookup against `mockStore.users` for behavioral parity.

`lists.mock.js`'s `subscribeToLists(uid, ...)` filters `mockStore.lists` to entries where `members.includes(uid)`, matching the real `array-contains` query. `subscribeToItems(listId, ...)` returns that list's items ordered by `createdAt`.

### 5. `catalog.js` / `catalog.real.js` / `catalog.mock.js`

Interface:

```
subscribeToCatalog(onNext, onError): unsubscribe
saveToCatalog(text, category): Promise<void>
```

`CatalogContext.jsx` is unchanged beyond the import path — `isInCatalog`/`categories` stay derived client-side from whatever `catalogItems` array the subscription provides, same as today. `catalog.mock.js`'s `subscribeToCatalog` returns the entire `mockStore.catalogItems` (no per-user filtering, matching the real global collection); `saveToCatalog` appends and republishes.

### 6. Error handling

Mock errors are plain, readable messages (Slovak, matching the app's existing UI language) rather than an attempt to reproduce real Firebase SDK error codes/strings — exact parity isn't a goal since rules/network-error fidelity was explicitly out of scope. Every place a context currently does `setXError(err.message)` continues to work unchanged, since mock rejections are still real `Error` objects with a `.message`.

### 7. Testing

- New Vitest tests for `mockStore.js`: seed data is present and correctly shaped; `subscribeToLists` filters by membership; `subscribeToItems` filters/orders by list; `hasItems` reflects current items; `shareList` adds a member and updates `sharedWith`; `findUserByEmail` returns `null` for an unknown email.
- `src/contexts/CatalogContext.test.jsx` updated: it currently does `vi.mock("firebase/firestore", ...)`, which becomes dead once `CatalogContext.jsx` imports from `../services/catalog` instead — it mocks `"../services/catalog"` the same way (same test cases, same assertions, just a different mock target).
- No changes needed to `AuthContext.jsx`/`ListsContext.jsx` test coverage — neither has any test file today.

## Verification

- `npm run lint`, `npm run build`, `npm run test` all pass.
- `npm run dev` (no flags) still behaves exactly as today against the real `conakupit-v2` project — confirmed by loading it with a real `.env` present and logging in normally.
- `npm run dev:mock` with `.env` temporarily removed/renamed: the app loads, the login form accepts `alice@example.com` / `Alice1234`, both seed lists are visible (shared "Nákup" between Alice and Bob, private "Drogéria" for Bob only, visible after logging in as Bob), items can be added/marked done/deleted, the item catalog save-prompt/browse-modal/autocomplete all work against the seeded catalog items, and no network requests to any `*.firebaseio.com`/`*.googleapis.com`/`firestore.googleapis.com` host occur (checked via browser devtools Network tab).
