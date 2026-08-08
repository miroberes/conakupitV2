# Firestore backup/restore safety net and maintenance mode Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a backup/restore safety net for `conakupit-v2`'s Firestore data and a static maintenance-mode flag, so the upcoming nickname migration (a separate future plan) can run against production without risking unrecoverable data loss.

**Architecture:** Two standalone Node/`firebase-admin` ops scripts (`backup-firestore.mjs`, `restore-firestore.mjs`) share a small pure-function helper module for JSON/Timestamp conversion, validation, and arg parsing — the only part of the ops-script surface that's practical (and worthwhile) to unit test. A static `maintenanceMode` config flag gates `App.jsx`'s route rendering, swapping in a new `MaintenancePage` when `true`.

**Tech Stack:** `firebase-admin` (already a devDependency), Node `fs/promises`, Vitest, React/styled-components/react-i18next (matches the rest of the app).

## Global Constraints

- Firestore project ID is hardcoded as `PROJECT_ID = "conakupit-v2"` in both scripts, matching the existing `scripts/backfill-list-slugs.mjs` pattern (`firebase-admin` + `applicationDefault()`).
- Backup snapshot files: `backups/firestore-backup-<ISO-timestamp-no-colons-no-ms>.json`, e.g. `backups/firestore-backup-2026-08-08T160000Z.json`. `backups/` must be added to `.gitignore` — snapshots contain real user emails.
- Restore requires exactly three CLI args in order: `<snapshot-path> --yes conakupit-v2`. Missing or mismatched confirmation args abort with **no Firestore calls made at all** — arg parsing happens before the snapshot file is even read.
- Snapshot shape validation (all four top-level keys present, `exportedAt` parses as a valid date) happens before any destructive Firestore call — never after.
- Firestore batch writes/deletes are chunked at 500 docs per batch (`FIRESTORE_BATCH_LIMIT = 500`), mirroring (not importing) `deleteRefsInChunks` from `src/services/lists.real.js` — that function lives in client-SDK code, incompatible with these Node/admin-SDK scripts.
- `maintenanceMode` defaults to `false`, exported from `src/configuration/configuration.js` alongside `autologin`/`autoemail`/`autopass`.
- New locale keys, exact strings (sk / en):
  - `maintenance.title`: "Prebieha údržba" / "Under maintenance"
  - `maintenance.body`: "Práve prebieha údržba aplikácie. Skúste to prosím neskôr." / "The app is currently undergoing maintenance. Please check back shortly."
- No automated tests against a live Firestore project — matches `backfill-list-slugs.mjs` precedent (it has none either). The one deliberate exception: the pure JSON/Timestamp helpers extracted into `scripts/lib/firestoreSnapshot.mjs` touch no Firestore project and get full unit coverage, because they're where a subtle bug (a timestamp round-tripping wrong, a validation gap) would be most costly and least visible.
- Every PR bumps `package.json`'s `version` field (project convention) — done in the last task, in the same PR as this change.

---

## File Structure

- `scripts/lib/firestoreSnapshot.mjs` (new) — pure helpers shared by both scripts: Timestamp↔ISO-string conversion (deep, recursive, handles arbitrary nesting including dynamic map keys like `notesViewedBy`), snapshot-file shape validation, restore CLI-arg parsing.
- `scripts/lib/firestoreSnapshot.test.mjs` (new) — unit tests for the above.
- `scripts/backup-firestore.mjs` (new) — reads all four collections (+ nested `items`/`notes`), writes one timestamped JSON snapshot via temp-file-then-rename.
- `scripts/restore-firestore.mjs` (new) — validates args + snapshot, wipes the same four collections, replays the snapshot back in.
- `src/configuration/configuration.js` (modify) — add `maintenanceMode` export.
- `src/locales/sk.json`, `src/locales/en.json` (modify) — add `maintenance.title` / `maintenance.body`.
- `src/pages/MaintenancePage.jsx` (new) — the static maintenance message page.
- `src/pages/MaintenancePage.test.jsx` (new) — component test.
- `src/App.jsx` (modify) — check `maintenanceMode` before rendering `<Routes>`.
- `src/App.test.jsx` (modify) — add a test confirming normal routing still works when `maintenanceMode` is `false`.
- `src/App.maintenance.test.jsx` (new) — separate file so it can statically mock `./configuration/configuration` to `{ maintenanceMode: true }` for its whole suite (Vitest's `vi.mock` is file-scoped, so toggling the flag per-test within one file isn't practical).
- `package.json` (modify) — `backup:firestore` / `restore:firestore` script entries, version bump.
- `.gitignore` (modify) — add `backups/`.

---

### Task 1: Shared snapshot helpers (`scripts/lib/firestoreSnapshot.mjs`)

**Files:**
- Create: `scripts/lib/firestoreSnapshot.mjs`
- Test: `scripts/lib/firestoreSnapshot.test.mjs`

**Interfaces:**
- Produces (used by Task 2 and Task 3):
  - `toPlainJSON(value: any): any` — deep-converts any `firebase-admin` `Timestamp` found anywhere in `value` (including inside arrays and nested objects) to an ISO string via `.toDate().toISOString()`. Everything else passes through unchanged.
  - `fromPlainJSON(value: any): any` — the reverse: deep-converts any string matching `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$` back into a `Timestamp` via `Timestamp.fromDate(new Date(value))`. Everything else passes through unchanged.
  - `toFilenameTimestamp(isoTimestamp: string): string` — `"2026-08-08T16:00:00.000Z"` → `"2026-08-08T160000Z"` (strips colons, strips the `.NNN` milliseconds).
  - `validateSnapshotShape(snapshot: any): void` — throws `Error` if `snapshot` isn't a plain object, if any of `users`/`lists`/`catalogItems`/`catalogCategories` is missing or not a plain object, or if `exportedAt` is missing/unparseable. Returns nothing on success.
  - `parseRestoreArgs(argv: string[], projectId: string): string` — returns the snapshot path when `argv` is exactly `[snapshotPath, "--yes", projectId]`; throws `Error` with a usage message otherwise.

- [ ] **Step 1: Write the failing tests**

Create `scripts/lib/firestoreSnapshot.test.mjs`:

```js
import { describe, expect, it } from "vitest";
import { Timestamp } from "firebase-admin/firestore";
import {
  toPlainJSON,
  fromPlainJSON,
  toFilenameTimestamp,
  validateSnapshotShape,
  parseRestoreArgs,
} from "./firestoreSnapshot.mjs";

describe("toPlainJSON", () => {
  it("converts a Timestamp to an ISO string", () => {
    const ts = Timestamp.fromDate(new Date("2026-08-08T16:00:00.000Z"));
    expect(toPlainJSON(ts)).toBe("2026-08-08T16:00:00.000Z");
  });

  it("recurses through nested objects and arrays, converting any Timestamps it finds", () => {
    const ts = Timestamp.fromDate(new Date("2026-08-08T16:00:00.000Z"));
    const input = {
      listName: "Nákup",
      createdAt: ts,
      doneBy: [{ uid: "u1", email: "a@b.com", at: 1754668800000 }],
      notesViewedBy: { u1: ts },
    };

    expect(toPlainJSON(input)).toEqual({
      listName: "Nákup",
      createdAt: "2026-08-08T16:00:00.000Z",
      doneBy: [{ uid: "u1", email: "a@b.com", at: 1754668800000 }],
      notesViewedBy: { u1: "2026-08-08T16:00:00.000Z" },
    });
  });

  it("leaves plain values untouched", () => {
    expect(toPlainJSON("hello")).toBe("hello");
    expect(toPlainJSON(42)).toBe(42);
    expect(toPlainJSON(true)).toBe(true);
    expect(toPlainJSON(null)).toBe(null);
  });
});

describe("fromPlainJSON", () => {
  it("converts an ISO timestamp string back into a Timestamp", () => {
    const result = fromPlainJSON("2026-08-08T16:00:00.000Z");
    expect(result).toBeInstanceOf(Timestamp);
    expect(result.toDate().toISOString()).toBe("2026-08-08T16:00:00.000Z");
  });

  it("round-trips a Timestamp through toPlainJSON and back", () => {
    const original = Timestamp.fromDate(new Date("2026-08-08T16:00:00.000Z"));
    const roundTripped = fromPlainJSON(toPlainJSON(original));
    expect(roundTripped.isEqual(original)).toBe(true);
  });

  it("does not convert strings that only resemble a timestamp", () => {
    expect(fromPlainJSON("2026-08-08")).toBe("2026-08-08");
    expect(fromPlainJSON("Not a date at all")).toBe("Not a date at all");
    expect(fromPlainJSON("alice@example.com")).toBe("alice@example.com");
  });

  it("recurses through nested objects and arrays", () => {
    const input = {
      items: {
        item1: {
          createdAt: "2026-08-08T16:00:00.000Z",
          listItemText: "Mlieko",
        },
      },
    };
    const result = fromPlainJSON(input);
    expect(result.items.item1.createdAt).toBeInstanceOf(Timestamp);
    expect(result.items.item1.listItemText).toBe("Mlieko");
  });
});

describe("toFilenameTimestamp", () => {
  it("strips colons and milliseconds from an ISO timestamp", () => {
    expect(toFilenameTimestamp("2026-08-08T16:00:00.000Z")).toBe(
      "2026-08-08T160000Z",
    );
  });
});

describe("validateSnapshotShape", () => {
  function validSnapshot() {
    return {
      exportedAt: "2026-08-08T16:00:00.000Z",
      users: {},
      lists: {},
      catalogItems: {},
      catalogCategories: {},
    };
  }

  it("does not throw for a well-formed snapshot", () => {
    expect(() => validateSnapshotShape(validSnapshot())).not.toThrow();
  });

  it("throws when a required top-level key is missing", () => {
    const snapshot = validSnapshot();
    delete snapshot.catalogItems;
    expect(() => validateSnapshotShape(snapshot)).toThrow(/catalogItems/);
  });

  it("throws when exportedAt is not a valid date", () => {
    const snapshot = validSnapshot();
    snapshot.exportedAt = "not-a-date";
    expect(() => validateSnapshotShape(snapshot)).toThrow(/exportedAt/);
  });

  it("throws when the snapshot is not an object", () => {
    expect(() => validateSnapshotShape(null)).toThrow();
    expect(() => validateSnapshotShape([])).toThrow();
  });
});

describe("parseRestoreArgs", () => {
  const PROJECT_ID = "conakupit-v2";

  it("returns the snapshot path when both confirmation arguments match", () => {
    const path = parseRestoreArgs(
      ["backups/firestore-backup-2026-08-08T160000Z.json", "--yes", PROJECT_ID],
      PROJECT_ID,
    );
    expect(path).toBe("backups/firestore-backup-2026-08-08T160000Z.json");
  });

  it("throws when the snapshot path is missing", () => {
    expect(() =>
      parseRestoreArgs(["--yes", PROJECT_ID], PROJECT_ID),
    ).toThrow();
  });

  it("throws when --yes is missing", () => {
    expect(() =>
      parseRestoreArgs(["backup.json", PROJECT_ID], PROJECT_ID),
    ).toThrow();
  });

  it("throws when the project id does not match", () => {
    expect(() =>
      parseRestoreArgs(["backup.json", "--yes", "wrong-project"], PROJECT_ID),
    ).toThrow();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run scripts/lib/firestoreSnapshot.test.mjs`
Expected: FAIL — `firestoreSnapshot.mjs` doesn't exist yet.

- [ ] **Step 3: Write the implementation**

Create `scripts/lib/firestoreSnapshot.mjs`:

```js
// Shared, pure helpers for scripts/backup-firestore.mjs and
// scripts/restore-firestore.mjs. No Firestore calls happen here — anything
// that touches a live project stays in the two script files, which have no
// automated test coverage (matches the backfill-list-slugs.mjs precedent).
// These helpers are plain data transforms, so they're safe and worth
// unit-testing on their own.
import { Timestamp } from "firebase-admin/firestore";

const ISO_TIMESTAMP_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

export function toPlainJSON(value) {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (Array.isArray(value)) return value.map(toPlainJSON);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, val]) => [key, toPlainJSON(val)]),
    );
  }
  return value;
}

export function fromPlainJSON(value) {
  if (typeof value === "string" && ISO_TIMESTAMP_RE.test(value)) {
    return Timestamp.fromDate(new Date(value));
  }
  if (Array.isArray(value)) return value.map(fromPlainJSON);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, val]) => [key, fromPlainJSON(val)]),
    );
  }
  return value;
}

export function toFilenameTimestamp(isoTimestamp) {
  return isoTimestamp.replace(/:/g, "").replace(/\.\d{3}Z$/, "Z");
}

const REQUIRED_SNAPSHOT_KEYS = [
  "users",
  "lists",
  "catalogItems",
  "catalogCategories",
];

export function validateSnapshotShape(snapshot) {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) {
    throw new Error("Snapshot file does not contain a JSON object.");
  }

  const missing = REQUIRED_SNAPSHOT_KEYS.filter((key) => {
    const val = snapshot[key];
    return !val || typeof val !== "object" || Array.isArray(val);
  });
  if (missing.length > 0) {
    throw new Error(
      `Snapshot is missing required top-level key(s): ${missing.join(", ")}`,
    );
  }

  if (
    typeof snapshot.exportedAt !== "string" ||
    Number.isNaN(Date.parse(snapshot.exportedAt))
  ) {
    throw new Error(
      `Snapshot "exportedAt" is missing or not a valid date: ${snapshot.exportedAt}`,
    );
  }
}

export function parseRestoreArgs(argv, projectId) {
  const [snapshotPath, confirmFlag, confirmProjectId] = argv;
  if (
    !snapshotPath ||
    confirmFlag !== "--yes" ||
    confirmProjectId !== projectId
  ) {
    throw new Error(
      `Usage: node scripts/restore-firestore.mjs <snapshot-file> --yes ${projectId}\n` +
        `This wipes and replaces ALL data in the live "${projectId}" Firestore project — ` +
        "both confirmation arguments are required.",
    );
  }
  return snapshotPath;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run scripts/lib/firestoreSnapshot.test.mjs`
Expected: PASS, all 15 tests green.

- [ ] **Step 5: Commit**

```bash
git add scripts/lib/firestoreSnapshot.mjs scripts/lib/firestoreSnapshot.test.mjs
git commit -m "feat: add shared Firestore snapshot helpers with unit tests"
```

---

### Task 2: Backup script (`scripts/backup-firestore.mjs`)

**Files:**
- Create: `scripts/backup-firestore.mjs`
- Modify: `package.json` (add `backup:firestore` script entry)
- Modify: `.gitignore` (add `backups/`)

**Interfaces:**
- Consumes: `toPlainJSON`, `toFilenameTimestamp` from `./lib/firestoreSnapshot.mjs` (Task 1).
- Produces: a runnable script, no exports consumed by later tasks.

- [ ] **Step 1: Write the script**

Create `scripts/backup-firestore.mjs`:

```js
#!/usr/bin/env node
// One-off ops script: snapshots every document in conakupit-v2's Firestore
// (users, lists + items + notes, catalogItems, catalogCategories) to a
// single timestamped JSON file under backups/. No automated test coverage —
// matches the backfill-list-slugs.mjs precedent, since this needs a live
// Firestore project to do anything meaningful. The pure data-shaping
// helpers it uses live in scripts/lib/firestoreSnapshot.mjs and are
// unit-tested there instead.
//
// Requires Application Default Credentials for the conakupit-v2 project
// (e.g. `gcloud auth application-default login`, or
// GOOGLE_APPLICATION_CREDENTIALS pointing at a service account key).
//
// Run with: npm run backup:firestore

import { mkdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { initializeApp, applicationDefault } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { toPlainJSON, toFilenameTimestamp } from "./lib/firestoreSnapshot.mjs";

const PROJECT_ID = "conakupit-v2";
const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const BACKUPS_DIR = path.join(SCRIPT_DIR, "..", "backups");

async function collectionToObject(collectionRef) {
  const snapshot = await collectionRef.get();
  const result = {};
  snapshot.forEach((docSnap) => {
    result[docSnap.id] = toPlainJSON(docSnap.data());
  });
  return result;
}

async function listsToObject(db) {
  const listsSnap = await db.collection("lists").get();
  const lists = {};

  for (const listDoc of listsSnap.docs) {
    // eslint-disable-next-line no-await-in-loop
    const itemsSnap = await listDoc.ref.collection("items").get();
    const items = {};

    for (const itemDoc of itemsSnap.docs) {
      // eslint-disable-next-line no-await-in-loop
      const notesSnap = await itemDoc.ref.collection("notes").get();
      const notes = {};
      notesSnap.forEach((noteDoc) => {
        notes[noteDoc.id] = toPlainJSON(noteDoc.data());
      });
      items[itemDoc.id] = { ...toPlainJSON(itemDoc.data()), notes };
    }

    lists[listDoc.id] = { ...toPlainJSON(listDoc.data()), items };
  }

  return lists;
}

async function main() {
  initializeApp({ credential: applicationDefault(), projectId: PROJECT_ID });
  const db = getFirestore();

  const users = await collectionToObject(db.collection("users"));
  const catalogItems = await collectionToObject(
    db.collection("catalogItems"),
  );
  const catalogCategories = await collectionToObject(
    db.collection("catalogCategories"),
  );
  const lists = await listsToObject(db);

  const snapshot = {
    exportedAt: new Date().toISOString(),
    users,
    lists,
    catalogItems,
    catalogCategories,
  };

  await mkdir(BACKUPS_DIR, { recursive: true });
  const finalName = `firestore-backup-${toFilenameTimestamp(snapshot.exportedAt)}.json`;
  const finalPath = path.join(BACKUPS_DIR, finalName);
  const tempPath = `${finalPath}.tmp`;

  await writeFile(tempPath, JSON.stringify(snapshot, null, 2));
  await rename(tempPath, finalPath);

  console.log(`Backup written to ${finalPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
```

- [ ] **Step 2: Verify the script parses**

Run: `node --check scripts/backup-firestore.mjs`
Expected: no output (syntax OK). This does not run against Firestore — no credentials are available in this environment, and it's a live production project. Exercising it for real is a manual step for the human operator (see the plan's final note).

- [ ] **Step 3: Add the npm script entry**

In `package.json`, in `"scripts"`, add after `"migrate:list-slugs"`:

```json
    "migrate:list-slugs": "node scripts/backfill-list-slugs.mjs",
    "backup:firestore": "node scripts/backup-firestore.mjs",
```

- [ ] **Step 4: Ignore the backups directory**

In `.gitignore`, add a new line:

```
backups/
```

- [ ] **Step 5: Commit**

```bash
git add scripts/backup-firestore.mjs package.json .gitignore
git commit -m "feat: add Firestore backup script"
```

---

### Task 3: Restore script (`scripts/restore-firestore.mjs`)

**Files:**
- Create: `scripts/restore-firestore.mjs`
- Modify: `package.json` (add `restore:firestore` script entry)

**Interfaces:**
- Consumes: `fromPlainJSON`, `validateSnapshotShape`, `parseRestoreArgs` from `./lib/firestoreSnapshot.mjs` (Task 1).
- Produces: a runnable script, no exports consumed by later tasks.

- [ ] **Step 1: Write the script**

Create `scripts/restore-firestore.mjs`:

```js
#!/usr/bin/env node
// One-off ops script: wipes conakupit-v2's Firestore data (users, lists +
// items + notes, catalogItems, catalogCategories) and replays a snapshot
// produced by backup-firestore.mjs back in exactly as it was. This is a
// full wipe-then-replay, not a merge — a merge could leave behind
// migration-created documents that don't belong in a true rollback. See
// docs/superpowers/specs/2026-08-08-firestore-backup-restore-and-maintenance-mode-design.md.
//
// Requires Application Default Credentials for the conakupit-v2 project
// (e.g. `gcloud auth application-default login`, or
// GOOGLE_APPLICATION_CREDENTIALS pointing at a service account key).
//
// Run with:
//   npm run restore:firestore -- <snapshot-file> --yes conakupit-v2

import { readFile } from "node:fs/promises";
import { initializeApp, applicationDefault } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import {
  fromPlainJSON,
  validateSnapshotShape,
  parseRestoreArgs,
} from "./lib/firestoreSnapshot.mjs";

const PROJECT_ID = "conakupit-v2";
const FIRESTORE_BATCH_LIMIT = 500;

async function deleteRefsInChunks(db, refs) {
  for (let i = 0; i < refs.length; i += FIRESTORE_BATCH_LIMIT) {
    const batch = db.batch();
    refs
      .slice(i, i + FIRESTORE_BATCH_LIMIT)
      .forEach((ref) => batch.delete(ref));
    // eslint-disable-next-line no-await-in-loop
    await batch.commit();
  }
}

async function writeDocsInChunks(db, docs) {
  for (let i = 0; i < docs.length; i += FIRESTORE_BATCH_LIMIT) {
    const batch = db.batch();
    docs
      .slice(i, i + FIRESTORE_BATCH_LIMIT)
      .forEach(({ ref, data }) => batch.set(ref, data));
    // eslint-disable-next-line no-await-in-loop
    await batch.commit();
  }
}

async function gatherDeleteRefs(db) {
  const refs = [];

  const usersSnap = await db.collection("users").get();
  usersSnap.forEach((d) => refs.push(d.ref));

  const catalogItemsSnap = await db.collection("catalogItems").get();
  catalogItemsSnap.forEach((d) => refs.push(d.ref));

  const catalogCategoriesSnap = await db.collection("catalogCategories").get();
  catalogCategoriesSnap.forEach((d) => refs.push(d.ref));

  const listsSnap = await db.collection("lists").get();
  for (const listDoc of listsSnap.docs) {
    // eslint-disable-next-line no-await-in-loop
    const itemsSnap = await listDoc.ref.collection("items").get();
    for (const itemDoc of itemsSnap.docs) {
      // eslint-disable-next-line no-await-in-loop
      const notesSnap = await itemDoc.ref.collection("notes").get();
      notesSnap.forEach((noteDoc) => refs.push(noteDoc.ref));
      refs.push(itemDoc.ref);
    }
    refs.push(listDoc.ref);
  }

  return refs;
}

function buildWriteOps(db, snapshot) {
  const ops = [];

  Object.entries(snapshot.users).forEach(([uid, data]) => {
    ops.push({
      ref: db.collection("users").doc(uid),
      data: fromPlainJSON(data),
    });
  });

  Object.entries(snapshot.catalogItems).forEach(([id, data]) => {
    ops.push({
      ref: db.collection("catalogItems").doc(id),
      data: fromPlainJSON(data),
    });
  });

  Object.entries(snapshot.catalogCategories).forEach(([id, data]) => {
    ops.push({
      ref: db.collection("catalogCategories").doc(id),
      data: fromPlainJSON(data),
    });
  });

  Object.entries(snapshot.lists).forEach(([listId, listEntry]) => {
    const { items = {}, ...listData } = listEntry;
    const listRef = db.collection("lists").doc(listId);
    ops.push({ ref: listRef, data: fromPlainJSON(listData) });

    Object.entries(items).forEach(([itemId, itemEntry]) => {
      const { notes = {}, ...itemData } = itemEntry;
      const itemRef = listRef.collection("items").doc(itemId);
      ops.push({ ref: itemRef, data: fromPlainJSON(itemData) });

      Object.entries(notes).forEach(([noteId, noteData]) => {
        ops.push({
          ref: itemRef.collection("notes").doc(noteId),
          data: fromPlainJSON(noteData),
        });
      });
    });
  });

  return ops;
}

async function main() {
  const snapshotPath = parseRestoreArgs(process.argv.slice(2), PROJECT_ID);

  const raw = await readFile(snapshotPath, "utf8");
  const snapshot = JSON.parse(raw);
  validateSnapshotShape(snapshot);

  initializeApp({ credential: applicationDefault(), projectId: PROJECT_ID });
  const db = getFirestore();

  console.log(`Wiping ${PROJECT_ID}...`);
  const deleteRefs = await gatherDeleteRefs(db);
  await deleteRefsInChunks(db, deleteRefs);
  console.log(`Deleted ${deleteRefs.length} document(s).`);

  console.log(
    `Replaying snapshot from ${snapshotPath} (exported ${snapshot.exportedAt})...`,
  );
  const writeOps = buildWriteOps(db, snapshot);
  await writeDocsInChunks(db, writeOps);
  console.log(`Restored ${writeOps.length} document(s).`);
}

main().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
```

- [ ] **Step 2: Verify the script parses, and manually exercise the arg-validation gate**

Run: `node --check scripts/restore-firestore.mjs`
Expected: no output (syntax OK).

Run: `node scripts/restore-firestore.mjs`
Expected: prints the usage error from `parseRestoreArgs` and exits with a non-zero code — confirms the safety gate rejects a call with no arguments before touching Firestore (no credentials are configured in this environment, so if it got past arg parsing it would fail later anyway, but the point is it must fail *here*, immediately, on argument validation).

Run: `node scripts/restore-firestore.mjs backups/does-not-exist.json --yes conakupit-v2`
Expected: prints an `ENOENT`-style file-read error and exits non-zero — confirms it got past arg validation and failed trying to read the (nonexistent) snapshot file, still before any Firestore call.

- [ ] **Step 3: Add the npm script entry**

In `package.json`, in `"scripts"`, add after `"backup:firestore"`:

```json
    "backup:firestore": "node scripts/backup-firestore.mjs",
    "restore:firestore": "node scripts/restore-firestore.mjs",
```

- [ ] **Step 4: Commit**

```bash
git add scripts/restore-firestore.mjs package.json
git commit -m "feat: add Firestore restore script"
```

---

### Task 4: `maintenanceMode` config flag and locale keys

**Files:**
- Modify: `src/configuration/configuration.js`
- Modify: `src/locales/sk.json`
- Modify: `src/locales/en.json`

**Interfaces:**
- Produces: `export const maintenanceMode: boolean` from `src/configuration/configuration.js` (consumed by Task 6). Locale keys `maintenance.title` / `maintenance.body` (consumed by Task 5).

- [ ] **Step 1: Add the config flag**

In `src/configuration/configuration.js`, add a new line at the end:

```js
export const autologin = false;
export const autoemail = "test@test.test";
export const autopass = "123456";
export const maintenanceMode = false;
```

- [ ] **Step 2: Add the Slovak locale keys**

In `src/locales/sk.json`, add before the final closing `}` (after the existing `auth.migrationLoginError` line, following the file's existing pattern of one trailing key per line with a comma on the second-to-last):

```json
  "auth.migrationLoginError": "Bola vydaná nová verzia Čo nakúpiť, pred prihlásením si obnovte heslo.",

  "maintenance.title": "Prebieha údržba",
  "maintenance.body": "Práve prebieha údržba aplikácie. Skúste to prosím neskôr."
}
```

- [ ] **Step 3: Add the English locale keys**

In `src/locales/en.json`, same location:

```json
  "auth.migrationLoginError": "A new version of Čo nakúpiť has been released — please reset your password before logging in.",

  "maintenance.title": "Under maintenance",
  "maintenance.body": "The app is currently undergoing maintenance. Please check back shortly."
}
```

- [ ] **Step 4: Confirm the JSON files are still valid**

Run: `node -e "require('./src/locales/sk.json'); require('./src/locales/en.json'); console.log('ok')"`
Expected: `ok`

- [ ] **Step 5: Commit**

```bash
git add src/configuration/configuration.js src/locales/sk.json src/locales/en.json
git commit -m "feat: add maintenanceMode config flag and locale keys"
```

---

### Task 5: `MaintenancePage` component

**Files:**
- Create: `src/pages/MaintenancePage.jsx`
- Test: `src/pages/MaintenancePage.test.jsx`

**Interfaces:**
- Consumes: `maintenance.title` / `maintenance.body` locale keys (Task 4).
- Produces: default export `MaintenancePage` — a component with no props, used by Task 6 inside a `ThemeProvider`.

- [ ] **Step 1: Write the failing test**

Create `src/pages/MaintenancePage.test.jsx`:

```jsx
import { render, screen } from "@testing-library/react";
import { ThemeProvider } from "styled-components";
import { describe, expect, it } from "vitest";
import "../i18n";
import theme from "../theme";
import MaintenancePage from "./MaintenancePage";

function renderMaintenancePage() {
  return render(
    <ThemeProvider theme={theme}>
      <MaintenancePage />
    </ThemeProvider>,
  );
}

describe("MaintenancePage", () => {
  it("shows the translated maintenance title and body", () => {
    renderMaintenancePage();

    expect(screen.getByText("Prebieha údržba")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Práve prebieha údržba aplikácie. Skúste to prosím neskôr.",
      ),
    ).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run src/pages/MaintenancePage.test.jsx`
Expected: FAIL — `./MaintenancePage` doesn't exist yet.

- [ ] **Step 3: Write the component**

Create `src/pages/MaintenancePage.jsx`:

```jsx
import styled from "styled-components";
import { useTranslation } from "react-i18next";

const Wrapper = styled.div`
  max-width: 320px;
  margin: 64px auto;
  padding: 0 16px;
  text-align: center;
`;

const Title = styled.h1`
  font-family: ${(props) => props.theme.font.display};
  font-weight: 700;
  font-size: 1.3rem;
  color: ${(props) => props.theme.colors.text};
  margin: 0 0 8px;
`;

const Body = styled.p`
  color: ${(props) => props.theme.colors.textMuted};
  margin: 0;
`;

function MaintenancePage() {
  const { t } = useTranslation();

  return (
    <Wrapper>
      <Title>{t("maintenance.title")}</Title>
      <Body>{t("maintenance.body")}</Body>
    </Wrapper>
  );
}

export default MaintenancePage;
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run src/pages/MaintenancePage.test.jsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/pages/MaintenancePage.jsx src/pages/MaintenancePage.test.jsx
git commit -m "feat: add MaintenancePage component"
```

---

### Task 6: Wire `maintenanceMode` into `App.jsx`

**Files:**
- Modify: `src/App.jsx`
- Modify: `src/App.test.jsx`
- Create: `src/App.maintenance.test.jsx`

**Interfaces:**
- Consumes: `maintenanceMode` from `./configuration/configuration` (Task 4), `MaintenancePage` from `./pages/MaintenancePage` (Task 5), `useColorScheme` from `./contexts/ColorSchemeContext`, `buildTheme` from `./theme`.

- [ ] **Step 1: Write the failing test for maintenance mode on**

Create `src/App.maintenance.test.jsx`:

```jsx
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "./i18n";
import { useAuth } from "./contexts/AuthContext";
import { ColorSchemeProvider } from "./contexts/ColorSchemeContext";
import theme from "./theme";
import App from "./App";

vi.mock("./configuration/configuration", () => ({ maintenanceMode: true }));
vi.mock("./contexts/AuthContext", () => ({ useAuth: vi.fn() }));
vi.mock("./contexts/ListsContext", () => ({
  useLists: () => ({
    lists: {},
    loadingLists: false,
    items: null,
    loadingItems: false,
    listsError: null,
    unreadNoteItems: [],
    selectList: vi.fn(),
    findListBySlug: () => null,
    createList: vi.fn(),
    updateList: vi.fn(),
    deleteList: vi.fn(),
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
      <ColorSchemeProvider>
        <ThemeProvider theme={theme}>
          <App />
        </ThemeProvider>
      </ColorSchemeProvider>
    </MemoryRouter>,
  );
}

describe("App maintenance mode", () => {
  it("renders MaintenancePage instead of any route when logged out", () => {
    useAuth.mockReturnValue({ user: null, loading: false });

    renderAt("/list-editor");

    expect(screen.getByText("Prebieha údržba")).toBeInTheDocument();
    expect(screen.queryByText("Čo nakúpiť")).not.toBeInTheDocument();
  });

  it("renders MaintenancePage even for a route that would otherwise require auth", () => {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
      loading: false,
    });

    renderAt("/list-editor/user-1/nakup");

    expect(screen.getByText("Prebieha údržba")).toBeInTheDocument();
    expect(screen.queryByText("Zoznam nebol nájdený")).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run src/App.maintenance.test.jsx`
Expected: FAIL — `App.jsx` doesn't check `maintenanceMode` yet, so `HomePage`'s `"Čo nakúpiť"` (or the routed content) renders instead of `MaintenancePage`.

- [ ] **Step 3: Wire the flag into `App.jsx`**

Modify `src/App.jsx`:

```jsx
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
  const { user, loading } = useAuth();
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
  if (loading) {
    return (
      <Layout>
        <Spinner />
      </Layout>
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

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run src/App.maintenance.test.jsx`
Expected: PASS

- [ ] **Step 5: Add a "maintenance mode off" test to the existing suite**

In `src/App.test.jsx`, add a new describe block at the end of the file (after the existing `"App auth-loading gate"` block):

```jsx
describe("App with maintenance mode off (the default)", () => {
  it("renders the normal app instead of MaintenancePage", () => {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
      loading: false,
    });

    renderAt("/list-editor");

    expect(screen.queryByText("Prebieha údržba")).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 6: Run the full App test suite**

Run: `npx vitest run src/App.test.jsx src/App.maintenance.test.jsx src/pages/MaintenancePage.test.jsx`
Expected: PASS, all tests green.

- [ ] **Step 7: Commit**

```bash
git add src/App.jsx src/App.test.jsx src/App.maintenance.test.jsx
git commit -m "feat: gate App routing behind maintenanceMode"
```

---

### Task 7: Version bump and final verification

**Files:**
- Modify: `package.json`

- [ ] **Step 1: Bump the version**

In `package.json`, increment the patch version (check the current value first — it may have moved since this plan was written):

```json
  "version": "0.22.40",
```

- [ ] **Step 2: Run the full test suite**

Run: `npm test`
Expected: PASS, no failures (including all new tests from Tasks 1, 5, 6).

- [ ] **Step 3: Run lint**

Run: `npm run lint`
Expected: no errors. (Note: `npm run lint` is scoped to `eslint ./src`, so the new `scripts/` files aren't linted by it — same as the pre-existing `scripts/backfill-list-slugs.mjs`.)

- [ ] **Step 4: Run the production build**

Run: `npm run build`
Expected: succeeds, no errors.

- [ ] **Step 5: Commit**

```bash
git add package.json
git commit -m "chore: bump version to 0.22.40"
```

---

## Manual follow-up (not part of this plan's tasks — requires a human with real credentials)

Per the spec's Testing section, before this tooling is trusted as the safety net for the actual nickname migration, a human operator should, against the real `conakupit-v2` project:

1. Run `npm run backup:firestore`.
2. Run `npm run restore:firestore -- <that-snapshot-file> --yes conakupit-v2` (restoring into an unchanged state).
3. Spot-check a handful of documents across all four collections match before and after.

This can't be done by an agentic worker in this environment — it requires `gcloud auth application-default login` (or a service account key) for the live production project, and is exactly the kind of destructive-against-prod action that needs a human directly in the loop.
