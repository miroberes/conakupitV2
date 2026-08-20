# Account backup & restore

Date: 2026-08-20

## Context

Issue #228: "add a backuping possibility for user to backup his account." No further description was given; scope was clarified through brainstorming with the user.

The app already has an *ops-side* backup script (`scripts/backup-firestore.mjs`) that snapshots the entire Firestore database using the Firebase Admin SDK — that's a developer tool, not something an end user can run. This feature is the self-service equivalent: a user backs up (and can restore) their own data, from the Profile page, using only the client SDK and their existing read/write permissions under the current security rules. No new Firestore collections or rules are needed.

Clarified during brainstorming:
- Backup includes both **export** and **restore** (not export-only).
- Scope is **owned lists only** (not lists the user is a member of but doesn't own) — restoring someone else's shared list as a new list you now own would be a strange side effect of something called a "backup."
- Per-item detail is **text + category + done state** — no notes, no `doneBy`/`undoneBy` history. That history carries other members' uid/nickname, which is both a privacy smell to carry into a personal backup file and awkward to reconstruct (Firestore rules don't let you write history entries under someone else's uid).
- Backup also includes the user's **own categories** (custom, non-system categories they created), by name, including ones not currently used by any item — mirrors the existing `ownCategories` concept already computed for account deletion (`AuthContext.loadDeletionManifest` / `services/account.*.js`).
- **Restore never overwrites or matches against existing lists** — every restored list is created fresh (new id), so restoring the same file twice yields two copies. This is deliberately simple: no merge/conflict logic. Categories are the one exception — matched and reused by name, exactly like every other category-resolution path in the app already does (`resolveOwnCategoryId`), so restore doesn't create duplicate categories.

## Scope

In scope:
- A "Backup & restore" card on `ProfilePage`, between the nickname card and the danger zone.
- **Export**: reads the current user's owned lists + items + own categories from already-loaded `ListsContext`/`CatalogContext` state, shapes it into a versioned JSON document, and triggers a client-side file download. No new Firestore reads.
- **Restore**: a file picker + button on the same card. Parses and validates the selected JSON file, resolves/creates categories by name, and creates one new list (with its items, preserving done state) per list in the file.
- A confirmation summary after restore (e.g. "Restored 3 lists, 12 items, 2 categories").
- Clear, translated error messages for an invalid/corrupt/unrecognized file.

Out of scope (explicit, confirmed with user):
- Lists the user is a member of but doesn't own.
- Notes and `doneBy`/`undoneBy` history.
- Any merge/overwrite/conflict-resolution logic on restore.
- Any server-side or scheduled backup — this is a manual, on-demand, client-triggered action only.
- Restoring into a *different* account than the one that exported (technically possible since it's just a file, but not a design goal — no cross-account identity handling).

## Backup file format

```json
{
  "version": 1,
  "exportedAt": "2026-08-20T11:11:15.000Z",
  "categories": ["Pekáreň", "Ovocie a zelenina"],
  "lists": [
    {
      "listName": "Nákup",
      "items": [
        { "text": "Mlieko", "categoryName": "Mliečne výrobky", "done": false },
        { "text": "Chlieb", "categoryName": null, "done": true }
      ]
    }
  ]
}
```

- `categories` is the full set of the user's own category names at export time, independent of whether any item currently uses them.
- Each item's `categoryName` is `null` for uncategorized items (the existing "Nezaradené" convention — see `project_reserved_category_name_gap` precedent: never write the literal reserved name, use `null`/absence instead, same as the `listSends` snapshot format already does).
- `version` allows the restore parser to reject files from a future incompatible format with a clear error rather than failing confusingly partway through.

## Utilities

New `src/utils/accountBackup.js` (pure functions, unit-tested directly — no Firestore/React dependency, following the `scripts/lib/firestoreSnapshot.mjs` precedent of keeping data-shaping separate from I/O):

- `buildBackupPayload({ lists, items, categories, ownerId })` → the JSON structure above. Takes already-loaded `ListsContext`/`CatalogContext` shapes (`lists` keyed by id with `ownerId`/`listName`, `items` keyed by listId, `categories` array with `id`/`name`/`isSystem`/`createdBy`) and filters to the current user's owned lists and own categories.
- `parseBackupFile(rawText)` → validates JSON shape and `version === 1`; throws a typed error (`InvalidBackupFileError`) with a translated-message-friendly code on any mismatch (not valid JSON, missing `version`, `version` not `1`, `lists`/`categories` not arrays). The UI catches this and shows `profile.backupRestoreInvalidFile`.

## Restore orchestration (page level)

Lives in `ProfilePage.jsx`, composing `useLists()` and `useCatalog()` directly — matching the existing precedent (`ListEditorPage`'s `handleAcceptSend`) where a flow spanning both contexts is orchestrated at the page level rather than pushed into either context.

1. Parse the file via `parseBackupFile`; on failure show `profile.backupRestoreInvalidFile` and stop.
2. For each name in `payload.categories` (deduped with each item's `categoryName`, so a name is only resolved once), sequentially `await resolveOwnCategoryId(name)` from `useCatalog()` — sequential for the same reason `handleAcceptSend` already documents: local `categories` state doesn't reflect a just-created category until the next snapshot, so parallel resolution of the same name would create duplicates.
3. For each list in `payload.lists`: build `resolvedItems = items.map(({ text, categoryName, done }) => ({ text, categoryId: categoryName ? resolvedCategoryIds.get(categoryName) : null, done }))`.
4. Compute a collision-safe slug the same way `ListEditorPage`'s manual-create and accept-send flows already do: `slugify(list.listName)`, disambiguated against the user's own `lists` with `hasSlugCollision` (append `-2`, `-3`, ... on collision).
5. Call a new `ListsContext.restoreList(listName, listSlug, resolvedItems)`.

New service function, alongside `acceptListSend` in `src/services/listSends.js` is the wrong home (that's tied to the `listSends` collection) — instead add `createListWithItems(uid, listName, listSlug, items)` to `src/services/lists.js` (real + mock), directly modeled on `acceptListSend`'s batch shape but without the `listSends` update, and preserving each item's `done` state instead of hardcoding `listItemDone: false`:

```js
export async function createListWithItems(uid, listName, listSlug, items) {
  const db = getFirebaseDb();
  const listRef = doc(collection(db, "lists"));
  const batch = writeBatch(db);
  batch.set(listRef, {
    listName, listSlug, ownerId: uid, members: [uid], sharedWith: {},
    createdAt: serverTimestamp(),
  });
  items.forEach(({ text, categoryId, done }) => {
    const itemRef = doc(collection(db, "lists", listRef.id, "items"));
    const fields = {
      listItemText: text,
      listItemDone: done,
      createdAt: serverTimestamp(),
      createdBy: uid,
    };
    if (categoryId) fields.categoryId = categoryId;
    batch.set(itemRef, fields);
  });
  await batch.commit();
  return listRef.id;
}
```

`ListsContext.restoreList(listName, listSlug, items)` wraps this with `user.uid` from `useAuth()`, matching the `acceptListSend` wrapper pattern. The new list and items appear via the existing `subscribeToLists`/`subscribeToItems` snapshots — no manual state sync needed.

The per-list summary counts (lists/items/categories restored) are accumulated in the page-level orchestration loop and shown via existing `Card`/`p` markup on the same card, not a separate modal. `categoryCount` is `payload.categories.length` (distinct category names present in the file) — it does not distinguish "newly created" from "matched an existing category," since that distinction isn't otherwise surfaced anywhere in the app's category-resolution UX (e.g. accepting a sent list doesn't report it either).

## UI

- `ProfilePage.jsx`: new `Card` (or two, if visually cleaner) titled `profile.backupTitle`, containing:
  - An explanatory line + `Button` "Zálohovať" (`profile.backupExport`) that calls `buildBackupPayload` and triggers the download (Blob + temporary `<a download="conakupit-backup-<yyyy-mm-dd>.json">`, revoked after click — same pattern any client-side file download uses, no library needed).
  - A file `Input` (`type="file"`, `accept="application/json"`) + `Button` "Obnoviť zo zálohy" (`profile.backupRestore`), disabled until a file is chosen, running the orchestration above on click.
  - Inline `ErrorText` for `profile.backupRestoreInvalidFile` on parse/validation failure.
  - A success summary line (`profile.backupRestoreSuccess`, interpolated with counts) shown after a successful restore, cleared on the next file selection.
- No new icons needed — this page doesn't currently use icon buttons, plain labeled `Button`s match its existing style.

## Locale keys

New keys in both `sk.json`/`en.json` (parity enforced by `locales.test.js`):
- `profile.backupTitle`: "Záloha" / "Backup"
- `profile.backupIntro`: "Stiahnite si zálohu svojich vlastných zoznamov a kategórií, alebo obnovte údaje zo súboru zálohy." / "Download a backup of your own lists and categories, or restore data from a backup file."
- `profile.backupExport`: "Stiahnuť zálohu" / "Download backup"
- `profile.backupRestore`: "Obnoviť zo zálohy" / "Restore from backup"
- `profile.backupRestoreInvalidFile`: "Vybraný súbor nie je platná záloha." / "The selected file isn't a valid backup."
- `profile.backupRestoreSuccess`: "Obnovené: {{listCount}} zoznamov, {{itemCount}} položiek, {{categoryCount}} kategórií." / "Restored: {{listCount}} lists, {{itemCount}} items, {{categoryCount}} categories."

## Testing

- `accountBackup.test.js`: `buildBackupPayload` filters to owned lists / own categories only, maps done items and `null`-category items correctly, includes unused categories; `parseBackupFile` accepts a well-formed v1 file and rejects (with the right error) invalid JSON, a missing/mismatched `version`, and malformed `lists`/`categories`.
- `lists.mock.test.js` / `lists.real.test.js`: `createListWithItems` creates one list with all items batched, preserving `listItemDone` per item, and correctly omits `categoryId` for uncategorized items.
- `ListsContext.test.jsx`: `restoreList` delegates to `createListWithItems` with the current user's uid.
- `ProfilePage.test.jsx`: export button triggers a download with the expected payload shape (mock the Blob/anchor plumbing); restore flow resolves categories via `resolveOwnCategoryId` (sequential, dedup across lists), computes collision-safe slugs, shows the invalid-file error on a bad file, and shows the success summary with correct counts on a good one.
- e2e (`e2e/*.spec.js`): a user with an existing list + category exports a backup, then restores it (into the same account, since that's the realistic path) and sees a second copy of the list with items in the right categories and done states preserved.

## Rollout

Normal PR: lint + build on CI, no `firestore.rules` changes needed (purely client-side reads/writes already covered by existing rules — a user creating their own lists/items/categories is already permitted). Per standing project practice, bump `package.json`'s version in this PR.
