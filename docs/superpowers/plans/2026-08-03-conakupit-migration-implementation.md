# One-time conakupit → conakupitV2 migration script Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a one-time Node script that reads every list/item out of the old conakupit Firebase project, backs up and wipes conakupitV2's current Firestore data, and re-creates the old lists/items in conakupitV2 under the matching account.

**Architecture:** A pure, unit-tested transform module (`scripts/migrationTransform.mjs`) maps one old list + its items into conakupitV2's Firestore shape, with no Firebase calls of its own. A second module (`scripts/migrate-conakupit-to-v2.mjs`) does all the I/O — reading the old Realtime Database + Auth, backing up and wiping conakupitV2's Firestore, then calling the pure mapper per list and writing the result — following the existing `scripts/backfill-list-slugs.mjs` pattern (`firebase-admin`, run once by hand via an npm script).

**Tech Stack:** `firebase-admin` (already a devDependency), plain Node ESM (`.mjs`), Vitest for the pure-function tests.

## Global Constraints

- One-time script only — no admin UI, no reusable/general-purpose import tool (spec Scope).
- Every migrated list starts with `members: [ownerId]` and `sharedWith: {}` — the old app had no sharing concept (spec Scope, Design §4).
- Migrated items get no `categoryId`, `doneBy`, or `undoneBy` — the old app never recorded this, so items simply omit these fields and render under "Nezaradené" (spec Scope, Design §4). No `catalogItems`/`catalogCategories` are touched.
- Old timestamps are never preserved — every migrated list/item gets the import run's own timestamp (spec Scope).
- An old list whose owner has no matching conakupitV2 account (by email) is skipped, not created under the wrong user and not a hard failure — reported in an end-of-run summary (spec Scope, Design §4).
- conakupitV2's current `lists` (+ nested `items`) are backed up to a local JSON file before anything is deleted (spec Design §3). That file contains real user emails — it must never be committed (spec Design §3).
- The script needs `firebase-admin` credentials for **two** separate Firebase projects at once: the old `conakupit` project (service account cert, via a `CONAKUPIT_OLD_SERVICE_ACCOUNT` env var pointing at a key file) and `conakupit-v2` (Application Default Credentials, same as `backfill-list-slugs.mjs` already uses) (spec Design §1).
- `npm run lint` only lints `./src` (see `package.json`'s `lint` script) — it does not and will not cover `scripts/`, consistent with `backfill-list-slugs.mjs` today. Don't add a lint step for the new script; syntax-check with `node --check` instead.
- Every PR bumps the app version (`package.json`) — this plan's last task does that.

---

### Task 1: Pure transform module (`migrationTransform.mjs`) + tests

**Files:**
- Create: `scripts/migrationTransform.mjs`
- Create: `scripts/migrationTransform.test.js`

**Interfaces:**
- Consumes: `slugify` from `src/utils/slug.js` (existing, signature `slugify(name: string): string`).
- Produces (used by Task 5's `importOldData`):
  - `groupOldItemsByListId(oldItemsById: Record<string, {listId, listItemText, listItemDone, userId}> | undefined): Map<string, Array<item>>`
  - `nextAvailableSlug(listName: string, existingSlugs: Set<string>): string` (mutates `existingSlugs` by adding the chosen slug)
  - `mapOldListToNew({ oldList: {listName, userId}, oldItems: Array<item>, ownerUid: string, ownerEmail: string, existingSlugsForOwner: Set<string>, now: Date }): { listDoc, itemDocs }`

- [ ] **Step 1: Write the failing tests**

Create `scripts/migrationTransform.test.js`:

```js
import { describe, expect, it } from "vitest";
import {
  groupOldItemsByListId,
  nextAvailableSlug,
  mapOldListToNew,
} from "./migrationTransform.mjs";

describe("groupOldItemsByListId", () => {
  it("groups items by their listId, dropping the original ids", () => {
    const oldItemsById = {
      item1: {
        listItemText: "Mlieko",
        listItemDone: false,
        listId: "list1",
        userId: "u1",
      },
      item2: {
        listItemText: "Chlieb",
        listItemDone: true,
        listId: "list1",
        userId: "u1",
      },
      item3: {
        listItemText: "Maslo",
        listItemDone: false,
        listId: "list2",
        userId: "u1",
      },
    };

    const byListId = groupOldItemsByListId(oldItemsById);

    expect(byListId.get("list1")).toEqual([oldItemsById.item1, oldItemsById.item2]);
    expect(byListId.get("list2")).toEqual([oldItemsById.item3]);
  });

  it("returns an empty map for no items", () => {
    expect(groupOldItemsByListId({})).toEqual(new Map());
    expect(groupOldItemsByListId(undefined)).toEqual(new Map());
  });
});

describe("nextAvailableSlug", () => {
  it("slugifies the name when there's no collision", () => {
    const slugs = new Set();
    expect(nextAvailableSlug("Nákup na víkend", slugs)).toBe("nakup-na-vikend");
    expect(slugs.has("nakup-na-vikend")).toBe(true);
  });

  it("appends an incrementing suffix on collision", () => {
    const slugs = new Set(["mlieko", "mlieko-2"]);
    expect(nextAvailableSlug("Mlieko", slugs)).toBe("mlieko-3");
  });
});

describe("mapOldListToNew", () => {
  const BASE_ARGS = {
    oldList: { listName: "Týždenný nákup", userId: "old-uid-1" },
    oldItems: [
      {
        listItemText: "Mlieko",
        listItemDone: false,
        listId: "old-list-1",
        userId: "old-uid-1",
      },
      {
        listItemText: "Chlieb",
        listItemDone: true,
        listId: "old-list-1",
        userId: "old-uid-1",
      },
    ],
    ownerUid: "new-uid-1",
    ownerEmail: "alice@example.com",
    now: new Date("2026-08-03T00:00:00.000Z"),
  };

  it("maps the list fields, defaulting sharing to just the owner", () => {
    const { listDoc } = mapOldListToNew({
      ...BASE_ARGS,
      existingSlugsForOwner: new Set(),
    });

    expect(listDoc).toEqual({
      listName: "Týždenný nákup",
      listSlug: "tyzdenny-nakup",
      ownerId: "new-uid-1",
      ownerEmail: "alice@example.com",
      members: ["new-uid-1"],
      sharedWith: {},
      createdAt: BASE_ARGS.now,
    });
  });

  it("maps each item, carrying over text and done state, owned by the resolved uid", () => {
    const { itemDocs } = mapOldListToNew({
      ...BASE_ARGS,
      existingSlugsForOwner: new Set(),
    });

    expect(itemDocs).toEqual([
      {
        listItemText: "Mlieko",
        listItemDone: false,
        createdAt: BASE_ARGS.now,
        createdBy: "new-uid-1",
      },
      {
        listItemText: "Chlieb",
        listItemDone: true,
        createdAt: BASE_ARGS.now,
        createdBy: "new-uid-1",
      },
    ]);
  });

  it("de-duplicates the slug against other lists already assigned for this owner", () => {
    const existingSlugsForOwner = new Set(["tyzdenny-nakup"]);
    const { listDoc } = mapOldListToNew({ ...BASE_ARGS, existingSlugsForOwner });

    expect(listDoc.listSlug).toBe("tyzdenny-nakup-2");
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run scripts/migrationTransform.test.js`
Expected: FAIL — `scripts/migrationTransform.mjs` doesn't exist yet (`Cannot find module`).

- [ ] **Step 3: Write the implementation**

Create `scripts/migrationTransform.mjs`:

```js
import { slugify } from "../src/utils/slug.js";

export function groupOldItemsByListId(oldItemsById) {
  const byListId = new Map();
  Object.values(oldItemsById || {}).forEach((item) => {
    if (!byListId.has(item.listId)) byListId.set(item.listId, []);
    byListId.get(item.listId).push(item);
  });
  return byListId;
}

export function nextAvailableSlug(listName, existingSlugs) {
  const base = slugify(listName);
  let candidate = base;
  let suffix = 2;
  while (existingSlugs.has(candidate)) {
    candidate = `${base}-${suffix}`;
    suffix += 1;
  }
  existingSlugs.add(candidate);
  return candidate;
}

export function mapOldListToNew({
  oldList,
  oldItems,
  ownerUid,
  ownerEmail,
  existingSlugsForOwner,
  now,
}) {
  const listSlug = nextAvailableSlug(oldList.listName, existingSlugsForOwner);

  return {
    listDoc: {
      listName: oldList.listName,
      listSlug,
      ownerId: ownerUid,
      ownerEmail,
      members: [ownerUid],
      sharedWith: {},
      createdAt: now,
    },
    itemDocs: oldItems.map((item) => ({
      listItemText: item.listItemText,
      listItemDone: !!item.listItemDone,
      createdAt: now,
      createdBy: ownerUid,
    })),
  };
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run scripts/migrationTransform.test.js`
Expected: PASS, 8 tests.

- [ ] **Step 5: Commit**

```bash
git add scripts/migrationTransform.mjs scripts/migrationTransform.test.js
git commit -m "feat: add pure transform for mapping conakupit lists/items to conakupitV2's schema"
```

---

### Task 2: Old-project read phase

**Files:**
- Create: `scripts/migrate-conakupit-to-v2.mjs`

**Interfaces:**
- Consumes: `groupOldItemsByListId` from Task 1 (`./migrationTransform.mjs`).
- Produces (used by Task 5's `main()`): `initApps(): { oldApp, newApp }` and `readOldData(oldApp): Promise<{ oldLists, itemsByListId, emailByOldUid }>`, where `oldLists: Record<string, {listName, userId}>`, `itemsByListId: Map<string, Array<item>>`, `emailByOldUid: Map<string, string>`.

- [ ] **Step 1: Write the script header and `initApps`**

Create `scripts/migrate-conakupit-to-v2.mjs`:

```js
#!/usr/bin/env node
// One-time migration: reads every list/item from the old conakupit
// Firebase project (Realtime Database + Auth) and re-creates them in
// conakupitV2 (Firestore), matching owners by email. Backs up and wipes
// conakupitV2's existing lists/items first — see
// docs/superpowers/specs/2026-08-03-conakupit-migration-design.md.
//
// Requires:
//   - CONAKUPIT_OLD_SERVICE_ACCOUNT env var: path to a service account key
//     JSON file for the old "conakupit" Firebase project (Realtime Database
//     + Auth Admin read access).
//   - Application Default Credentials for the "conakupit-v2" project (e.g.
//     `gcloud auth application-default login`, or
//     GOOGLE_APPLICATION_CREDENTIALS pointing at a service account key).
//
// Run with: npm run migrate:import-conakupit

import { readFileSync } from "fs";
import { initializeApp, applicationDefault, cert } from "firebase-admin/app";
import { getDatabase } from "firebase-admin/database";
import { getAuth } from "firebase-admin/auth";
import { groupOldItemsByListId } from "./migrationTransform.mjs";

const OLD_PROJECT_ID = "conakupit";
const OLD_DATABASE_URL = "https://conakupit.firebaseio.com";
const NEW_PROJECT_ID = "conakupit-v2";

function initApps() {
  const oldServiceAccountPath = process.env.CONAKUPIT_OLD_SERVICE_ACCOUNT;
  if (!oldServiceAccountPath) {
    throw new Error(
      "Set CONAKUPIT_OLD_SERVICE_ACCOUNT to the path of a service account key JSON for the old 'conakupit' Firebase project.",
    );
  }
  const oldServiceAccount = JSON.parse(
    readFileSync(oldServiceAccountPath, "utf8"),
  );

  const oldApp = initializeApp(
    {
      credential: cert(oldServiceAccount),
      projectId: OLD_PROJECT_ID,
      databaseURL: OLD_DATABASE_URL,
    },
    "old",
  );
  const newApp = initializeApp(
    { credential: applicationDefault(), projectId: NEW_PROJECT_ID },
    "new",
  );

  return { oldApp, newApp };
}

async function readOldData(oldApp) {
  const oldDb = getDatabase(oldApp);
  const oldAuth = getAuth(oldApp);

  const [listsSnap, itemsSnap] = await Promise.all([
    oldDb.ref("lists").once("value"),
    oldDb.ref("listItems").once("value"),
  ]);
  const oldLists = listsSnap.val() || {};
  const itemsByListId = groupOldItemsByListId(itemsSnap.val() || {});

  const oldOwnerUids = [
    ...new Set(Object.values(oldLists).map((l) => l.userId)),
  ];
  const emailByOldUid = new Map();
  await Promise.all(
    oldOwnerUids.map(async (uid) => {
      try {
        const userRecord = await oldAuth.getUser(uid);
        emailByOldUid.set(uid, userRecord.email);
      } catch (err) {
        console.warn(`No old Auth user found for uid ${uid}: ${err.message}`);
      }
    }),
  );

  console.log(
    `Read ${Object.keys(oldLists).length} old list(s), ${oldOwnerUids.length} distinct owner(s) (${emailByOldUid.size} resolved to an email).`,
  );

  return { oldLists, itemsByListId, emailByOldUid };
}

async function main() {
  const { oldApp } = initApps();
  await readOldData(oldApp);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
```

- [ ] **Step 2: Syntax-check the script**

Run: `node --check scripts/migrate-conakupit-to-v2.mjs`
Expected: no output (valid syntax). This is a read-only, destructive-free version of the script — safe to run for real once credentials exist.

- [ ] **Step 3: Manually verify against the real old project (when credentials are available)**

Run: `CONAKUPIT_OLD_SERVICE_ACCOUNT=/path/to/conakupit-key.json node scripts/migrate-conakupit-to-v2.mjs`
Expected: a `Read N old list(s), M distinct owner(s) (K resolved to an email)` line, with any unresolved old uids printed as warnings. Cross-check `N` against the count of lists visible in the old app's Firebase console. This step needs real credentials you'll provide when ready — note in your PR description if it was verified this way or only syntax-checked.

- [ ] **Step 4: Commit**

```bash
git add scripts/migrate-conakupit-to-v2.mjs
git commit -m "feat: read old conakupit lists/items and resolve owner emails"
```

---

### Task 3: Backup phase

**Files:**
- Modify: `scripts/migrate-conakupit-to-v2.mjs`
- Modify: `.gitignore`

**Interfaces:**
- Consumes: nothing new.
- Produces (used by Task 4's `wipeCurrentData` and Task 5's `main()`): `backupCurrentData(newDb): Promise<FirebaseFirestore.QuerySnapshot>` — returns the `lists` snapshot it just backed up, so the wipe phase doesn't need to re-read it.

- [ ] **Step 1: Add `scripts/data/` to `.gitignore`**

The backup file contains real user emails and must never be committed. Add this line to `.gitignore` (anywhere among the existing entries):

```
scripts/data/
```

- [ ] **Step 2: Add `backupCurrentData` and wire it into `main`**

In `scripts/migrate-conakupit-to-v2.mjs`, add these imports at the top (alongside the existing ones):

```js
import { mkdirSync, writeFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import { getFirestore } from "firebase-admin/firestore";
```

Add this constant right after the existing `NEW_PROJECT_ID` constant:

```js
const __dirname = dirname(fileURLToPath(import.meta.url));
```

Add this function after `readOldData`:

```js
async function backupCurrentData(newDb) {
  const backupDir = join(__dirname, "data");
  mkdirSync(backupDir, { recursive: true });
  const backupPath = join(
    backupDir,
    `conakupitv2-backup-${new Date().toISOString().replace(/[:.]/g, "-")}.json`,
  );

  const listsSnap = await newDb.collection("lists").get();
  const backup = {};
  await Promise.all(
    listsSnap.docs.map(async (listDoc) => {
      const itemsSnap = await listDoc.ref.collection("items").get();
      backup[listDoc.id] = {
        list: listDoc.data(),
        items: Object.fromEntries(itemsSnap.docs.map((d) => [d.id, d.data()])),
      };
    }),
  );

  writeFileSync(backupPath, JSON.stringify(backup, null, 2));
  console.log(`Backed up ${listsSnap.size} existing list(s) to ${backupPath}`);
  return listsSnap;
}
```

Replace the existing `main` function with:

```js
async function main() {
  const { oldApp, newApp } = initApps();
  const newDb = getFirestore(newApp);

  await readOldData(oldApp);
  await backupCurrentData(newDb);
}
```

- [ ] **Step 3: Syntax-check the script**

Run: `node --check scripts/migrate-conakupit-to-v2.mjs`
Expected: no output.

- [ ] **Step 4: Manually verify against the real conakupit-v2 project**

Run: `CONAKUPIT_OLD_SERVICE_ACCOUNT=/path/to/conakupit-key.json node scripts/migrate-conakupit-to-v2.mjs` (with ADC set up for `conakupit-v2`, e.g. `gcloud auth application-default login`).
Expected: after the "Read ..." line, a `Backed up N existing list(s) to .../scripts/data/conakupitv2-backup-<timestamp>.json` line. Open that file and confirm it contains the lists/items currently visible in the conakupitV2 Firebase console (still untouched at this point — nothing has been deleted yet).

- [ ] **Step 5: Commit**

```bash
git add scripts/migrate-conakupit-to-v2.mjs .gitignore
git commit -m "feat: back up conakupitV2's current lists/items before migration"
```

---

### Task 4: Wipe phase

**Files:**
- Modify: `scripts/migrate-conakupit-to-v2.mjs`

**Interfaces:**
- Consumes: the `listsSnap` returned by Task 3's `backupCurrentData`.
- Produces (used by Task 5's `main()`): `wipeCurrentData(newDb, listsSnap): Promise<void>`.

⚠️ This task makes the script **destructive**: once wired into `main`, running it deletes every list and item currently in conakupitV2. Only run it for real once you're ready — `node --check` (syntax only) is enough to validate this task in isolation.

- [ ] **Step 1: Add `wipeCurrentData` and wire it into `main`**

Add this constant near the top, alongside the other constants:

```js
const BATCH_LIMIT = 500;
```

Add this function after `backupCurrentData`:

```js
async function wipeCurrentData(newDb, listsSnap) {
  let batch = newDb.batch();
  let opsInBatch = 0;

  const flush = async () => {
    if (opsInBatch > 0) await batch.commit();
    batch = newDb.batch();
    opsInBatch = 0;
  };
  const queueDelete = async (ref) => {
    batch.delete(ref);
    opsInBatch += 1;
    if (opsInBatch >= BATCH_LIMIT) await flush();
  };

  for (const listDoc of listsSnap.docs) {
    const itemsSnap = await listDoc.ref.collection("items").get();
    for (const itemDoc of itemsSnap.docs) {
      await queueDelete(itemDoc.ref);
    }
    await queueDelete(listDoc.ref);
  }
  await flush();

  console.log(`Deleted ${listsSnap.size} existing list(s).`);
}
```

Replace `main` with:

```js
async function main() {
  const { oldApp, newApp } = initApps();
  const newDb = getFirestore(newApp);

  await readOldData(oldApp);
  const listsSnap = await backupCurrentData(newDb);
  await wipeCurrentData(newDb, listsSnap);
}
```

- [ ] **Step 2: Syntax-check the script**

Run: `node --check scripts/migrate-conakupit-to-v2.mjs`
Expected: no output. Do not run this version against the real `conakupit-v2` project yet — Task 5 adds the import phase that re-populates what this phase deletes. Running only through this task would leave conakupitV2 empty (recoverable from the Task 3 backup file, but there's no reason to do it before Task 5 is also in place).

- [ ] **Step 3: Commit**

```bash
git add scripts/migrate-conakupit-to-v2.mjs
git commit -m "feat: wipe conakupitV2's existing lists/items ahead of re-import"
```

---

### Task 5: Import phase, full `main()`, and end-to-end manual verification

**Files:**
- Modify: `scripts/migrate-conakupit-to-v2.mjs`

**Interfaces:**
- Consumes: `mapOldListToNew` from Task 1; the `{ oldLists, itemsByListId, emailByOldUid }` shape from Task 2's `readOldData`.
- Produces: the complete, runnable script (no further tasks build on this one).

- [ ] **Step 1: Add `importOldData` and finalize `main`**

Change the Task 1 import line from:

```js
import { groupOldItemsByListId } from "./migrationTransform.mjs";
```

to:

```js
import { groupOldItemsByListId, mapOldListToNew } from "./migrationTransform.mjs";
```

Add this function after `wipeCurrentData`:

```js
async function importOldData(newDb, { oldLists, itemsByListId, emailByOldUid }) {
  const usersSnap = await newDb.collection("users").get();
  const newUidByEmail = new Map(usersSnap.docs.map((d) => [d.data().email, d.id]));

  const slugsByOwner = new Map();
  const skipped = [];
  const now = new Date();
  let listsCreated = 0;
  let itemsCreated = 0;

  for (const [oldListId, oldList] of Object.entries(oldLists)) {
    const ownerEmail = emailByOldUid.get(oldList.userId);
    const ownerUid = ownerEmail ? newUidByEmail.get(ownerEmail) : undefined;

    if (!ownerUid) {
      skipped.push({
        oldListId,
        listName: oldList.listName,
        ownerEmail: ownerEmail || `unknown (old uid ${oldList.userId})`,
      });
      continue;
    }

    if (!slugsByOwner.has(ownerUid)) slugsByOwner.set(ownerUid, new Set());
    const { listDoc, itemDocs } = mapOldListToNew({
      oldList,
      oldItems: itemsByListId.get(oldListId) || [],
      ownerUid,
      ownerEmail,
      existingSlugsForOwner: slugsByOwner.get(ownerUid),
      now,
    });

    const newListRef = await newDb.collection("lists").add(listDoc);
    listsCreated += 1;
    await Promise.all(
      itemDocs.map((itemDoc) => newListRef.collection("items").add(itemDoc)),
    );
    itemsCreated += itemDocs.length;
  }

  console.log(`\nCreated ${listsCreated} list(s), ${itemsCreated} item(s).`);
  if (skipped.length > 0) {
    console.log(
      `\nSkipped ${skipped.length} list(s) with no matching conakupitV2 account:`,
    );
    skipped.forEach((s) =>
      console.log(`  - "${s.listName}" (old id ${s.oldListId}), owner ${s.ownerEmail}`),
    );
  }
}
```

Replace `main` with:

```js
async function main() {
  const { oldApp, newApp } = initApps();
  const newDb = getFirestore(newApp);

  const oldData = await readOldData(oldApp);
  const listsSnap = await backupCurrentData(newDb);
  await wipeCurrentData(newDb, listsSnap);
  await importOldData(newDb, oldData);
}
```

- [ ] **Step 2: Syntax-check the script**

Run: `node --check scripts/migrate-conakupit-to-v2.mjs`
Expected: no output.

- [ ] **Step 3: Manually verify end-to-end against the real projects**

This is the real cutover run — only do this once you're ready to commit to it (it deletes and replaces conakupitV2's data, backed up first per Task 3).

Run: `CONAKUPIT_OLD_SERVICE_ACCOUNT=/path/to/conakupit-key.json node scripts/migrate-conakupit-to-v2.mjs`

Expected, in order: the "Read ..." line, the "Backed up ..." line, the "Deleted N existing list(s)." line, then "Created X list(s), Y item(s)." and — if applicable — a "Skipped ..." section listing old owners with no conakupitV2 account. Cross-check in the conakupitV2 Firebase console: each migrated list has the right `listName`, a unique `listSlug` per owner, `listItemDone` matching the old app, and no `categoryId`/`doneBy`/`undoneBy`. For each skipped list, either get that user to sign into conakupitV2 first (creating their `users/{uid}` doc) and re-run the whole script, or accept the loss if that account is no longer needed.

- [ ] **Step 4: Commit**

```bash
git add scripts/migrate-conakupit-to-v2.mjs
git commit -m "feat: import conakupit lists/items into conakupitV2, matching owners by email"
```

---

### Task 6: npm script, docs, version bump

**Files:**
- Modify: `package.json`
- Modify: `CLAUDE.md`

**Interfaces:** none — this task only wires up how the finished script is invoked and documented.

- [ ] **Step 1: Add the npm script**

In `package.json`, add this line to `"scripts"`, right after the existing `"migrate:list-slugs"` entry:

```json
    "migrate:import-conakupit": "node scripts/migrate-conakupit-to-v2.mjs",
```

- [ ] **Step 2: Document it in CLAUDE.md**

In `CLAUDE.md`, add this line right after the existing `npm run migrate:list-slugs` line (around line 16):

```
npm run migrate:import-conakupit   # one-time: back up, wipe, and re-import conakupitV2's lists from the old conakupit app (see scripts/migrate-conakupit-to-v2.mjs and docs/superpowers/specs/2026-08-03-conakupit-migration-design.md)
```

- [ ] **Step 3: Bump the version**

In `package.json`, change:

```json
  "version": "0.16.0",
```

to:

```json
  "version": "0.17.0",
```

- [ ] **Step 4: Run the full test suite**

Run: `npm test`
Expected: PASS, including the 8 new tests from Task 1.

- [ ] **Step 5: Commit**

```bash
git add package.json CLAUDE.md
git commit -m "chore: wire up migrate:import-conakupit npm script; bump version to 0.17.0"
```
