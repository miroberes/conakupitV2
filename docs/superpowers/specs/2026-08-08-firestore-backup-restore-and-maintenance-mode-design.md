# Firestore backup/restore safety net and maintenance mode

Date: 2026-08-08

## Context

The nickname feature (a follow-up to #178, "user email addresses are disclosed to
other list members") will change how several documents are shaped: `ownerEmail`,
`sharedWith` values, `doneBy`/`undoneBy` entries, and `createdByEmail` all need a
nickname alongside or instead of the raw email they denormalize today. That
migration touches real, already-seeded production data in `conakupit-v2` (the
conakupit→v1 migration already ran once; this app is pre-launch but that data is
not disposable — redoing that migration would be real, avoidable work).

This spec is **not** the nickname migration itself. It's the safety net a risky,
in-place data migration against a live Firestore project needs before that
migration is written: a way to snapshot the database beforehand, a way to put the
app in front of users without letting them write during the migration window, and
a way to put the data back exactly as it was if the migration goes wrong.

## Scope

In scope:

- A backup script that snapshots all of `conakupit-v2`'s Firestore data to a
  local JSON file.
- A restore script that wipes that same data and replays a snapshot file back in.
- A static maintenance-mode flag that takes the app fully offline (no routes, no
  login) while a migration or restore is in progress.

Out of scope:

- The nickname migration itself (a separate future plan/spec that will *use*
  this tooling).
- Any general-purpose, reusable migration framework — this is scoped
  specifically to de-risking the nickname migration, not future migrations in
  general (decided explicitly: one-off, not an investment in reusable tooling).
- Automated tests exercising a live Firestore project — matches this repo's
  existing precedent (`scripts/backfill-list-slugs.mjs` has none either; these
  are ops scripts run by a human against a real project, not app code covered
  by CI).

## Design

### 1. `scripts/backup-firestore.mjs`

Same credential/bootstrap pattern as the existing `backfill-list-slugs.mjs`
(`firebase-admin` + `applicationDefault()`, hardcoded `PROJECT_ID =
"conakupit-v2"`). Reads all four top-level collections:

- `users`
- `lists`, and for each list its `items` subcollection, and for each item its
  `notes` subcollection
- `catalogItems`
- `catalogCategories`

and writes one JSON snapshot, structured to mirror the Firestore hierarchy
directly:

```json
{
  "exportedAt": "2026-08-08T16:00:00.000Z",
  "users": { "<uid>": { "email": "...", "...": "..." } },
  "lists": {
    "<listId>": {
      "listName": "...",
      "ownerId": "...",
      "...": "...",
      "items": {
        "<itemId>": {
          "listItemText": "...",
          "...": "...",
          "notes": { "<noteId>": { "noteText": "...", "...": "..." } }
        }
      }
    }
  },
  "catalogItems": { "<id>": { "...": "..." } },
  "catalogCategories": { "<id>": { "...": "..." } }
}
```

Firestore `Timestamp` fields (`createdAt`, the `at` field inside `doneBy`/
`undoneBy` entries, etc.) are converted to ISO strings on the way out
(`timestamp.toDate().toISOString()`) — plain JSON has no native timestamp type,
so this has to be explicit rather than relying on `JSON.stringify`'s defaults.

**Write safety:** the script writes to a temp file first and renames it to the
final timestamped name (`backups/firestore-backup-<ISO-timestamp>.json`) only
after every collection has been read successfully. A failed or partial backup
must never leave behind a file that looks like a complete, valid snapshot.

`backups/` is added to `.gitignore` — snapshot files contain real user emails
and must never be committed.

New `npm run backup:firestore` script entry.

### 2. `scripts/restore-firestore.mjs`

Takes a snapshot file path as an argument. **Wipes** the same four top-level
collections (recursively for `lists` → `items` → `notes`), then replays every
document from the snapshot back in with its original document ID, converting
ISO-string timestamps back to `Timestamp.fromDate(...)`.

This is a full wipe-then-replay, not a merge: restoring means the database
matches the snapshot exactly, including the *absence* of anything the
migration added that wasn't in the original data. A merge could leave behind
migration-created documents that don't belong in a true rollback.

Writes are batched at 500 docs per Firestore batch, reusing the same chunking
approach already used by `deleteRefsInChunks` in `src/services/lists.real.js`
(mirrored here, not imported — this is a Node/`firebase-admin` script, not a
client SDK context).

**Safety gate:** because this wipes a live production project, the script
requires two explicit arguments beyond the snapshot path — `--yes` and the
project ID typed out (`conakupit-v2`) — before it does anything destructive:

```bash
npm run restore:firestore -- backups/firestore-backup-2026-08-08T160000Z.json --yes conakupit-v2
```

Missing or mismatched confirmation arguments abort with no writes attempted.
Before any wipe, the script validates the snapshot file's shape (all four
top-level keys present, `exportedAt` parses as a valid date) and aborts on a
malformed file — validation always happens before any destructive action, never
after.

New `npm run restore:firestore` script entry.

### 3. Maintenance mode

A static config flag, not a Firestore doc — this app has essentially no
concurrent production traffic yet, and a migration window is planned and
controlled by whoever runs it, not an emergency that needs an instant
kill-switch.

`src/configuration/configuration.js` gets a new export, alongside the existing
`autologin`/`autoemail`/`autopass`:

```js
export const maintenanceMode = false;
```

`App.jsx` checks `maintenanceMode` before rendering its `<Routes>`. When
`true`, it renders a new `MaintenancePage` component exclusively — no routes,
no login form, nothing else mounts. Two new locale keys carry the displayed
message: `maintenance.title` (sk: "Prebieha údržba", en: "Under maintenance")
and `maintenance.body` (sk: "Práve prebieha údržba aplikácie. Skúste to prosím
neskôr.", en: "The app is currently undergoing maintenance. Please check back
shortly.").

**To use it:** flip the flag to `true`, commit, push — the existing CI
(`.github/workflows/deploy.yml`) builds and deploys on push to `main`, live in
a couple of minutes. Flip it back to `false` and push again when the migration
window is over.

## Workflow this tooling enables

1. Flip `maintenanceMode` to `true`, commit, push, wait for deploy.
2. Run `backup:firestore` — snapshot the current state.
3. Run the nickname migration script (separate future plan).
4. Verify the migrated data looks correct.
5. Flip `maintenanceMode` back to `false`, commit, push.

If verification at step 4 fails:

1. Leave `maintenanceMode: true`.
2. Run `restore:firestore` with the snapshot from step 2.
3. Verify the restored data matches the pre-migration state.
4. Fix whatever was wrong with the migration script, and retry from step 2
   with a fresh backup.
5. Flip `maintenanceMode` back to `false` once the app is confirmed working,
   commit, push.

## Testing

- No automated tests against a live Firestore project — matches this repo's
  existing precedent for ops scripts.
- Both scripts should be exercised at least once against `conakupit-v2` in a
  low-stakes way before being trusted as the safety net for an actual
  migration: run `backup:firestore`, then `restore:firestore` with that same
  snapshot (restoring into an unchanged state), and manually spot-check a
  handful of documents across all four collections match before and after.
- `MaintenancePage`/`App.jsx`'s `maintenanceMode` branch gets a normal
  component test: `maintenanceMode: true` renders `MaintenancePage` and no
  routes; `false` renders the app normally. (This part *is* covered by the
  existing Vitest suite, unlike the ops scripts — it's ordinary app code.)

## Success Criteria

- `backup:firestore` produces a single JSON snapshot capturing every document
  across `users`, `lists` (+ `items` + `notes`), `catalogItems`, and
  `catalogCategories`, with Timestamps round-trippable.
- `restore:firestore` refuses to run without explicit `--yes conakupit-v2`
  confirmation, validates the snapshot before wiping anything, and after
  running leaves the database matching the snapshot exactly.
- Flipping `maintenanceMode` and deploying takes the entire app offline behind
  a maintenance page, with no route reachable underneath it.
