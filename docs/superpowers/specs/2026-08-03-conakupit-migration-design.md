# One-time migration: import conakupit's data into conakupitV2

Date: 2026-08-03

## Context

conakupitV2 is about to go to production, replacing the older app at
[miroberes/conakupit](https://github.com/miroberes/conakupit). Real users'
existing shopping lists live only in that old app and need to end up in
conakupitV2 before the old app is retired.

The two apps are unrelated at the infrastructure level:

- **conakupit** (old): separate Firebase project (`conakupit`), data in the
  Realtime Database, separate Firebase Auth user pool. Schema, read from
  `src/store/actions/listEditor.js` / `src/configuration/mockData.js` in that
  repo:
  - `lists/{id}`: `{ listName, userId }`
  - `listItems/{id}`: `{ listItemText, listItemDone, listId, userId }`
  - No sharing, no categories, no per-item audit trail. `userId` is a Firebase
    Auth uid from the `conakupit` project; the Realtime Database itself never
    stores an email — only Firebase Auth does.
- **conakupitV2** (new): Firebase project `conakupit-v2`, Firestore. Per
  `CLAUDE.md` and `src/services/lists.real.js` / `firestore.rules` on
  `origin/main`:
  - `lists/{id}`: `listName, listSlug, ownerId, ownerEmail, members: string[],
sharedWith: {[uid]: email}, createdAt`
  - `lists/{id}/items/{id}`: `listItemText, listItemDone, createdAt,
createdBy, categoryId?, doneBy?: [{uid,email,at}], undoneBy?: [...]`
  - `users/{uid}`: `{ email }`, upserted on login/signup — this is how the
    app resolves an email to a uid for sharing today, and it's how this
    migration resolves old owners to new accounts.

conakupitV2 currently has no real user data (confirmed in
[2026-08-01-list-category-grouping-design.md](2026-08-01-list-category-grouping-design.md):
"there are no real users yet"), so wiping its `lists` collection before
importing is safe — but a local backup is taken first regardless, as a safety
net and an audit trail of exactly what was overwritten.

## Scope

In scope:

- A single one-time Node script, `scripts/migrate-conakupit-to-v2.mjs`,
  following the existing `scripts/backfill-list-slugs.mjs` pattern
  (`firebase-admin`, run by hand, not part of app runtime).
- Reading all lists/items from the old `conakupit` Realtime Database and
  resolving each old owner's email via that project's Firebase Auth.
- Backing up conakupitV2's current `lists` (+ nested `items`) to a local JSON
  file before touching anything.
- Deleting all of conakupitV2's existing `lists` and `items`.
- Re-creating every old list and its items in conakupitV2, owned by whichever
  conakupitV2 account matches the old owner's email.
- Skipping (with a clear end-of-run report) any old list whose owner has no
  matching conakupitV2 account yet — nothing is created under the wrong user,
  and nothing blocks the rest of the run.
- Unit tests for the pure old-record → new-record transform (field mapping,
  slug generation/uniqueness), run without touching Firebase — mirroring how
  the rest of this codebase tests pure logic. The Firebase I/O itself is
  exercised by hand against real project data, same as
  `backfill-list-slugs.mjs` (no existing precedent or harness for testing
  against two live Firebase projects in this repo).

Out of scope:

- Any reusable/repeatable import feature, admin UI, or npm-scriptable
  general-purpose tool. This runs once for the production cutover.
- Preserving old timestamps — the old schema never recorded `createdAt`, so
  every migrated list/item gets the import run's time.
- Fabricating `doneBy`/`undoneBy` history or a `categoryId` for migrated
  items — the old app never recorded who checked an item off, so those
  fields are simply omitted. Every migrated item therefore renders under
  "Nezaradené" in the category-grouped list view, and no `catalogItems` /
  `catalogCategories` are created or modified by this script.
- List sharing (`sharedWith`) — the old app had no sharing concept, so every
  migrated list starts with `members: [ownerId]` only, same as any freshly
  created list today.
- Automatically creating conakupitV2 accounts for old users with no match.
  Auth accounts need a password the migration can't know; unmatched owners
  are reported so you can have them sign up and re-run for just that gap
  (the script is safe to re-run in full — see Design §4).

## Design

### 1. Credentials

The script talks to two separate Firebase projects in one process, using two
named `firebase-admin` apps:

- `conakupit` — needs a service account (or ADC scoped to that project) with
  Realtime Database read access and Firebase Auth Admin read access
  (`listUsers`/`getUser`), initialized with
  `databaseURL: "https://conakupit.firebaseio.com"`.
- `conakupit-v2` — same as `backfill-list-slugs.mjs` today: ADC via
  `gcloud auth application-default login`, or
  `GOOGLE_APPLICATION_CREDENTIALS` pointing at a service account key.

Since ADC is bound to one default project, migrating will most likely need an
explicit service account key file for `conakupit` (passed to
`admin.credential.cert(...)`), while `conakupit-v2` keeps using
`applicationDefault()`. This is a one-time setup step for you before running
the script; the script itself just expects working credentials for both.

### 2. Read phase (old project)

1. `admin.database().ref("lists").once("value")` and
   `admin.database().ref("listItems").once("value")` — full dump, this
   dataset is small enough not to need pagination.
2. Collect the distinct `userId`s referenced across both, then
   `admin.auth().getUser(uid)` each (old project's Auth) to get their email.
   A `userId` with no matching Auth user (deleted account) is treated the
   same as an unmatched owner in the import phase (§4) — skipped and
   reported, not a hard failure.

### 3. Backup + wipe phase (new project)

1. Read every doc in `conakupit-v2`'s `lists` collection and, for each, every
   doc in its `items` subcollection. Serialize to
   `scripts/data/conakupitv2-backup-<ISO-timestamp>.json` (directory created
   if missing). This file contains real user data — `scripts/data/` is
   added to `.gitignore`.
2. Delete every `items` doc under every list, then every `lists` doc
   (Firestore doesn't cascade-delete subcollections). Uses a batched delete
   (`WriteBatch`, chunked to Firestore's 500-writes-per-batch limit) rather
   than one `delete()` call per doc.

### 4. Import phase (new project)

For each old list, in a pure `mapOldListToNew(oldList, oldItems, ownerUid,
ownerEmail, existingSlugsForOwner)` function (unit-tested, no Firebase
calls):

- Resolve the owner: query `conakupit-v2`'s `users` collection for
  `email == oldOwnerEmail` (same lookup `findUserByEmail` in
  `src/services/lists.real.js` already does). No match → the list (and its
  items) are skipped; its old list id, name, and owner email are collected
  into a summary printed at the end of the run.
- Build the new list doc: `listName` (from old `listName`), `listSlug`
  (`slugify(listName)`, de-duplicated per owner exactly like
  `backfill-list-slugs.mjs` does — reusing `src/utils/slug.js`), `ownerId`,
  `ownerEmail`, `members: [ownerId]`, `sharedWith: {}`, `createdAt: now`.
- Build each new item doc: `listItemText`, `listItemDone` (carried over
  as-is), `createdAt: now`, `createdBy: ownerId`. No `categoryId`, `doneBy`,
  or `undoneBy` (see Scope).

Because the wipe (§3) always runs first, the whole script is safe to re-run
end-to-end (e.g. after getting a missing user to sign up) — it always starts
from a clean slate and the old data, not from whatever partial state a
previous run left behind.

### 5. Output

Console summary at the end: counts of lists/items created, and the list of
skipped old lists (id, name, owner email) so you know exactly who still
needs a conakupitV2 account before a final re-run.

### 6. Testing

Unit tests (Vitest, no Firebase) for the pure transform pieces pulled out of
the script:

- `mapOldListToNew`: correct field mapping, slug de-duplication across
  multiple lists for the same owner, unmatched-owner case returns a
  skip-reason instead of a doc.
- Old-record parsing: Realtime Database returns objects keyed by id (like
  `mockListItems` in the old repo) — a small helper turns that plus the
  `listId` foreign key into `items grouped by listId`, unit-tested directly
  against a fixture shaped like the old data.

The Firebase read/write/delete calls themselves aren't unit tested (no
existing harness for two live Firebase projects in this repo); they're
exercised by hand against real project data when the script is actually run
for the cutover, same precedent as `backfill-list-slugs.mjs`.
