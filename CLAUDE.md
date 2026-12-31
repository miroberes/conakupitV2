# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev        # start dev server
npm run dev:mock   # start dev server against an in-memory mock (no .env / Firebase project needed)
npm run build      # production build → dist/
npm run lint       # ESLint (airbnb + prettier)
npm run lint:fix   # auto-fix lint issues
npm run format     # prettier on all JS/JSX/JSON/CSS/MD
npm test           # Vitest unit/component tests
npm run test:e2e   # Playwright end-to-end scenarios (starts dev:mock automatically)
npm run test:rules # firestore.rules unit tests via @firebase/rules-unit-testing (starts/stops the Firestore emulator automatically; needs a JDK on PATH; `firebase-tools` is PINNED to 15.39.0 in `package.json` and `deploy.yml`, because 16+ requires Java 25 and CI has Java 21 — to upgrade, bump both pins AND the workflow's `java-version` together; `scripts/ciConfig.test.mjs` enforces this)
npm run migrate:list-slugs   # one-time: backfill listSlug on existing Firestore lists (see scripts/backfill-list-slugs.mjs)
npm run backup:firestore     # snapshot conakupit-v2's Firestore data to backups/ (see scripts/backup-firestore.mjs)
npm run restore:firestore -- <snapshot-file> --yes conakupit-v2   # wipe + restore from a snapshot (see scripts/restore-firestore.mjs)
```

Deploying — usually automatic. `.github/workflows/deploy.yml` runs lint + build on every PR/push to `main`, and on push to `main` deploys hosting + firestore rules to `conakupit-v2`. Manual deploy:

```bash
firebase deploy --only hosting     # uploads dist/ (run npm run build first)
firebase deploy --only firestore   # uploads firestore.rules
```

Unit/component tests live alongside their source files (`*.test.jsx`). End-to-end scenarios live in `e2e/*.spec.js` and drive the app in a real browser via Playwright — see `playwright.config.js` (it starts `dev:mock` for you). Add new scenarios there for user-facing regression coverage.

## Environment

Firebase project: **conakupit-v2**. The app uses three Firebase services:

- **Firebase Auth** — email/password
- **Firestore** — main database, with `persistentLocalCache` + `persistentMultipleTabManager` for cross-tab offline support
- **Firebase Hosting** — serves built `dist/`

Firebase config is read from `VITE_FIREBASE_*` env vars (`.env` locally; GitHub secrets in CI).

## Architecture

The app is a Slovak shopping list PWA ("Čo nakúpiť" — "What to buy"). All UI strings are in Slovak.

Stack: Vite, React 18, React Router DOM v6, styled-components, vite-plugin-pwa, prop-types. ESLint (airbnb) + Prettier.

### State management

Two React Contexts carry all state — no Redux:

- **`AuthContext`** (`src/contexts/AuthContext.jsx`) — Firebase Auth (email/password). On login/signup it upserts `users/{uid}` in Firestore with the user's email so others can be found by email for sharing.
- **`ListsContext`** (`src/contexts/ListsContext.jsx`) — All Firestore reads/writes. Subscribes to lists via `onSnapshot` filtered by `members array-contains uid`. Subscribes to items for the selected list. Exposes CRUD for lists and items, plus `shareList` / `removeShare`.

### Firestore data model

```
lists/{listId}
  listName: string
  listType?: "counter"           ← absent = regular shopping list (all lists created before counter lists existed). "counter" = personal dose tracker (e.g. supplements): items carry a `count` instead of a done state. Fixed at creation; see src/utils/listType.js
  ownerId: string (uid)
  members: string[]      ← uid array; used in security rules for array-contains queries
  sharedWith: { [uid]: true }   ← uid → true marker; membership only, no denormalized data — owner/member display names are resolved live via users/{uid}.nickname
  createdAt: Timestamp

lists/{listId}/items/{itemId}
  listItemText: string
  listItemDone: boolean
  history?: { "YYYY-MM-DD": number }  ← counter lists only: doses taken per LOCAL calendar day. Today's count is today's entry, so a new day starts at 0 with no rollover job and past days are never touched by today's taps. +/- are an atomic increment() on that one field (history.<date>, via FieldPath so the dashes are not syntax); reset writes 0 to that one day. Never negative (the UI disables - and Reset at 0). Deleting an item deletes its history. No rules change needed: only the owner/creator can write it, which is why counter lists hide Share/Send. The pre-history running `count` field is ignored (older backups carry it over as today's count on restore)
  createdAt: Timestamp
  createdBy: string (uid)        ← who added the item; only they or the list owner may edit/delete it
  doneBy: { uid, nickname, at }[]   ← appended each time the item is marked done (field renamed from `email`; entries written before nickname adoption keep the old `email` field forever, rendered via a fallback)
  undoneBy: { uid, nickname, at }[] ← appended each time the item is marked undone (same pre-existing-`email` caveat as doneBy)

lists/{listId}/items/{itemId}/notes/{noteId}
  noteText: string
  createdBy: string (uid)        ← authoritative identifier for permission checks
  createdByNickname: string      ← denormalized, display-only; new notes only — old notes (pre-nickname-adoption) keep `createdByEmail` instead forever, since notes are immutable
  createdAt: Timestamp

users/{uid}
  email: string
  nickname: string       ← required for new accounts; gated via a blocking login flow for pre-existing accounts without one; editable anytime via the profile page

nicknames/{normalizedKey}
  uid: string             ← enforces app-wide nickname uniqueness via Firestore rules (no Cloud Functions); normalizedKey is the nickname lowercased/diacritic-folded/whitespace-collapsed

listInvites/{inviteId}         ← inviteId = "{listId}_{toEmailKey}"; a pending
  listId, listName               collaborate-share invite. The recipient's client
  fromUid, fromNickname          resolves it via request.auth.token.email; the
  toEmailKey                     sharer performs no lookup and has NO view of the
  status: pending|accepted|declined   invite after sending (no outgoing/pending
  createdAt, respondedAt         list, no revoke) — a typo just yields an
                                 unclaimed invite, a decline is unobservable.
                                 Deterministic id lets the lists self-join rule
                                 reconstruct the path; re-inviting an address
                                 deletes any stale declined/accepted doc first.
```

Security rules: any `members` uid can read and toggle-done items; only the `ownerId` or the item's `createdBy` uid may edit or delete an item; only the `ownerId` can modify `sharedWith`/`members` or delete the list. Notes follow the same member/owner/author split: any member can read and create a note (as its own author), and either the note's author or the list owner may delete it; notes are immutable (no update rule) and are removed atomically alongside their item on item deletion. `nicknames/{key}` docs may only be created by the uid they name and deleted by that same uid; `users/{uid}.nickname` is guarded by a type/length check (2–20 chars) on create and update. `users/{uid}` is readable only by exact-id `get` (no client collection queries) — sharing resolves recipients via `listInvites`/`listSends` keyed by `request.auth.token.email`, never by querying `users` (the former `findUserByEmail` query was removed). Besides the `ownerId`, an invite addressee may add ONLY their own uid to a list's `members`/`sharedWith`, via the `isSelfJoinViaInvite()` branch of the `lists` update rule.

### UI structure

The counter view has a day switcher (`useToday` keeps "today" fresh across midnight and on tab focus): today is the editable list, YESTERDAY is editable for doses only (+/-/Reset per supplement, written to yesterday's date; no add/rename/delete/reset-all/missed flag; it always lists every supplement, even when all are at 0, so a forgotten day can be reconstructed), and any earlier day is the same supplements read-only. Filling in yesterday ends a missed streak, so it clears the flag on today's list. Day keys come from `src/utils/dateKey.js` (local time, never UTC).

A supplement is flagged on today's list once it has been missed for more than 2 days in a row (`utils/missedStreak.js`): at least 3 full days with no dose ending YESTERDAY (today is still in progress, and taking it today clears the flag), counting only days after the day it was added (`createdAt`; unknown creation time means no flag, which includes the mock backend whose `createdAt` is just an ordering counter). The count is shown with a real plural (`counter.missedDays_few/_other`; `locales.test.js` is plural-aware: same base keys, every plural key needs `_other`).

**When a tap is persisted.** A tap is written to Firestore's persistent local cache immediately, so the screen is right at once, and is sent to the server only when the connection works (the write promise resolves on the server's acknowledgement, never before). Other devices see it only after that. The current list's items are therefore subscribed with `includeMetadata`, and `snapshot.metadata.hasPendingWrites` / `fromCache` are exposed as `itemsSync`; `ListOfCounters` shows a notice once either lingers for 4s (`useDelayedFlag`, so a normal sub-second sync never flashes). Counters are per-day `history`, so two app versions from before/after 0.27.0 disagree about the field (old `count`, new `history`) and never see each other's taps: compare the footer version on both devices.

Supplements can be categorised like shopping items: same optional `categoryId` field and the same shared category pool (`CatalogContext.categories`). The add form and the edit dialog (`EditCounterModal`: name + category) use `CounterCategoryPicker` (a `<select>` plus "New category…"), and a picked _name_ is turned into an id with `resolveCategoryId` exactly like the shopping flow (reuse an own/system category, else create a personal one). Supplements are grouped with the same `groupListItemsByCategory`; headers only appear once at least one supplement has a usable category. Clearing a category removes the field (`updateCounterItem` with `categoryId: null` -> `deleteField()`), it never stores null. Categorising a supplement never writes to the shopping catalog. A category deleted elsewhere just makes its supplements fall back to uncategorised.

A counter list can be exported as plain text (supplement names only, one per line, no counts) from the "Export as text" button: `ExportCounterTextModal` shows the text (still flat and alphabetical, without category headings) and offers Copy (clipboard, falling back to selecting the text) and Download .txt (`utils/downloadTextFile.js`). `utils/counterText.js` owns the name ordering, shared with the on-screen list so the two can't drift.

Counter lists (`listType: "counter"`) render `ListOfCounters` instead of `ListOfItems` on `ListDetailsPage`, with their own handlers (`createCounterItem`, `adjustItemCount`, `resetItemCount`, `resetAllItemCounts` in `ListsContext`, all taking the day key they apply to; the general reset is one chunked batch write behind a confirmation modal); a supplement's name and category can be edited via `EditCounterModal` (`updateCounterItem`, one atomic write of only what changed; the history is never touched) and none of the catalog/category/notes/share/send machinery. Account backup/restore carries `listType` and each item's `history` (sanitized on restore, since backup files are untrusted) (optional fields, so older backup files still restore).

`ListEditorPage` is the main page and owns all UI-only state (modal visibility, editing state, form values). It delegates all data ops to `ListsContext`. The list-of-lists and list-of-items render inline — items expand below their parent list row, not on a separate page.

Firestore is initialised with `persistentLocalCache` + `persistentMultipleTabManager` for offline support across tabs.

### Styling

All styles use `styled-components`. Design tokens (colors, max-width, box-shadow) live exclusively in `src/theme.js` — always source values from there, never hardcode.

### Dev flags

`src/configuration/configuration.js` exports `autologin`, `autoemail`, `autopass` — `autologin` is `false` by default. These can be set locally to skip the login screen during development. It also exports `maintenanceMode` (`false` by default) — when `true`, the app renders a maintenance page instead of any route (see `MaintenancePage`); used during risky in-place data migrations.

### Mock mode

`npm run dev:mock` runs the app against an in-memory fake (see `src/services/mockStore.js`) — no `.env` needed. Seeded accounts: `alice@example.com` / `Alice1234`, `bob@example.com` / `Bob12345`, and `admin@example.com` / `Admin1234` (role: `admin`, for exercising system-category management).
