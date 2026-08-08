# User nickname adoption

Date: 2026-08-08

## Context

Issue [#178](https://github.com/miroberes/conakupitV2/issues/178) ("user email
addresses are disclosed to other list members in multiple places,
indefinitely") catalogs every place a user's raw email currently leaks to
other members:

| Where | Field | Shown as | To whom |
|---|---|---|---|
| List overview (`ListOfLists.jsx`) | `list.ownerEmail` | local-part only | any member |
| List detail header (`ListDetailsPage.jsx`) | `list.ownerEmail` | local-part only | any member |
| Share modal (`ShareListModal.jsx`) | `sharedWith` map values | full email | the owner |
| Item history toggle (`ListRow.jsx`) | `doneBy`/`undoneBy[].email` | local-part only | any member |
| Item notes (`NotesModal.jsx`) | `note.createdByEmail` | full email | any member |

All of these are denormalized copies of `users/{uid}.email`, written once at
create time and never refreshed (`src/services/lists.real.js`). This spec
replaces raw email in all of the above with a **nickname** — a short,
user-chosen display name — and defines how nicknames are created, kept
unique, edited, and rendered.

This spec was written using PR [#179](https://github.com/miroberes/conakupitV2/pull/179)'s
backup/restore/maintenance-mode tooling as an available (but, as the design
below concludes, unneeded) safety net.

## Scope

In scope:

- A `nickname` field on `users/{uid}`, required for every account.
- A `nicknames/{normalizedKey}` reservation collection enforcing app-wide
  uniqueness via Firestore security rules (no Cloud Functions — this project
  has none today).
- Nickname entry at signup (new users) and a blocking gate on next login for
  existing users who don't have one yet.
- An edit entry point on the existing `ProfilePage.jsx`.
- Replacing `ownerEmail`/`sharedWith`-value denormalization with a live
  `users/{uid}.nickname` lookup at render time.
- Replacing `doneBy`/`undoneBy[].email` and (for new notes)
  `createdByEmail` with a denormalized `nickname` snapshot, going forward
  only.
- `mockStore.js` support for the same flows, plus unit/component/e2e test
  coverage.

Out of scope (explicit non-goals, not deferred-and-forgotten):

- **Scrubbing a deleted user's nickname/email from other members'
  historical data** (past `doneBy`/`undoneBy` entries, notes, `sharedWith`)
  across every list they've ever touched, including lists they've since
  left. Decided **permanently out of scope**, not just for this iteration:
  it requires the same fan-out-rewrite mechanism ruled out for nickname
  edits below, and there is no existing index of "every list a user has
  ever been a member of" (only current `members` is tracked; leaving a list
  removes the uid from it, per the `isSelfLeave` rule in
  `firestore.rules`) — building that tracking is new infrastructure, not a
  script. Historical entries for departed/deleted users keep whatever they
  already had, forever, same as today.
- Retroactively rewriting `doneBy`/`undoneBy`/note entries written before
  this feature ships, or before the acting user had set a nickname. They
  keep their raw email forever (see "Historical fields" below) — this is a
  deliberate trade-off, not an oversight.
- A maintenance window, backup run, or any use of PR #179's restore
  tooling. Nothing in this design rewrites existing Firestore documents (see
  "Rollout").
- Cloud Functions of any kind.

## Data model

`users/{uid}` gains one field:

```
nickname: string   ← 2-20 chars, letters/numbers/spaces (incl. Slovak
                      diacritics). New accounts always have one (signup
                      requires it atomically). Pre-existing accounts may
                      lack it until they complete the login gate below.
```

New collection:

```
nicknames/{normalizedKey}
  uid: string
```

`normalizedKey` = nickname lowercased and diacritic-folded (so "Miro" and
"míro" collide). Setting or changing a nickname is a single batched write:
create `nicknames/{newKey}`, delete `nicknames/{oldKey}` if one existed,
update `users/{uid}.nickname`.

### Uniqueness enforcement

Rules-enforced, not just client-checked (rejected alternatives: a
client-side "query first" check alone is a check-then-act race under
concurrent signups; a Cloud Function is strictly more infrastructure than
this project has ever needed):

```
match /nicknames/{key} {
  allow create: if request.auth != null
                && request.resource.data.uid == request.auth.uid
                && resource == null;
  allow delete: if request.auth != null && request.auth.uid == resource.data.uid;
}
```

The client does a `getDoc` pre-check for instant "already taken" feedback,
but the `create` rule's `resource == null` condition is the actual
guarantee. A pre-check pass followed by a losing race on the real write
surfaces the same "already taken" error and lets the user retry.

`users/{uid}` update rule is unchanged in shape (owner-only, `role`
protected); `nickname` writes are validated for type/length at the rules
level where practical, with full format validation (allowed characters)
done client-side.

## Signup & gate flow

**New signups:** the signup form gains a nickname field next to
email/password. Submit does the uniqueness pre-check, then a single batch:
create `nicknames/{key}` + create `users/{uid}` with `email` and `nickname`
together (extends the existing post-signup upsert in `AuthContext`). No
account is ever left without a `nickname`.

**Existing accounts** (created before this ships, so `users/{uid}.nickname`
is absent): on next login, a blocking modal renders in place of the app —
same field, validation, and uniqueness flow as signup, no dismiss/skip.
Nothing else mounts until it succeeds, reusing the "nothing else mounts"
pattern `MaintenancePage` already established, applied per-account instead
of globally. Once set, the modal never appears again for that account.

**Editing later:** nickname stays editable indefinitely after first set (not
locked to set-once). A new card on `ProfilePage.jsx` (already the
account-settings surface — currently just account deletion) offers the same
validation/uniqueness/batched-swap flow.

## Write-path & read-path changes

Two different categories of field, treated differently:

### Historical log fields — snapshot, no re-sync

`doneBy`/`undoneBy[]` entries and `notes/{noteId}.createdByEmail` are
append-only records of "who did this, when." Notes are immutable (no update
rule at all), and `doneBy`/`undoneBy` are append-only arrays even though
their parent item is mutable. Since nickname is mandatory before a user can
act at all (gated), every **new** entry uses nickname only — no email is
captured going forward:

- `doneBy`/`undoneBy[]` entries become `{ uid, nickname, at }` (field
  renamed from `email`).
- New notes get a new field `createdByNickname`; the existing
  `createdByEmail` field is simply not populated on new notes (it can't be
  renamed retroactively since notes are immutable, and old notes keep
  `createdByEmail` forever).

Rendering (`ListRow.jsx`'s history toggle, `NotesModal.jsx`) reads the new
field, falling back only for pre-existing entries written before this
shipped: `entry.nickname ?? entry.email.split("@")[0]`. This fallback is the
one place old data still surfaces email-derived text, and it's the same
local-part treatment already used elsewhere today — not a new exposure.

Editing your nickname later does **not** rewrite past log entries (the
fan-out cost of doing so on every edit was evaluated and rejected — same
class of problem as the deletion-scrub non-goal above, but recurring instead
of one-time, so an even worse trade).

### Current-state fields — live lookup, not denormalized

`lists/{listId}.ownerEmail` and `sharedWith` (map of uid → email) represent
*current* access, not history. Lists have no lifecycle or expiry — they're
deleted only by explicit owner action (`firestore.rules`:
`allow delete: if ... resource.data.ownerId == request.auth.uid`) — and the
app's core use case (a household's recurring shopping list) is long-lived by
design. A pure snapshot approach here would mean a list shared once, years
ago, keeps showing the sharer's raw email in `ShareListModal` forever,
undermining the actual goal of issue #178 for exactly the lists most likely
to matter.

So these fields stop being denormalized at all:

- List creation stops writing `ownerEmail`.
- Sharing stops writing email as `sharedWith`'s map value (rules only ever
  read its keys/diff, never its value — confirmed safe to change).
- `ShareListModal`, `ListOfLists`, `ListDetailsPage` switch to a live
  `getDoc(users/{uid})` lookup per relevant uid, reading current `nickname`
  at render time instead of a stored field. This also closes the
  underlying *stored*-data exposure, not just the rendered one — a member
  reading the raw list document directly no longer finds anyone's email in
  it, regardless of what the UI renders.
- `UserMenu.jsx` stops deriving `email.split("@")[0]` and renders
  `user.nickname` directly.

## Mock mode

`mockStore.js`'s seeded accounts (`alice@example.com`, `bob@example.com`,
`admin@example.com`) get nicknames matching their existing local-part
convention (`alice`, `bob`, `admin`), so existing dev/test flows are
undisturbed. The mock store implements the same semantics as the real rules:
reject a claim if the normalized key is taken, and treat an account with no
`nickname` as gated — so the full signup/gate/edit flow is exercisable
under `dev:mock` and Playwright without a real Firestore project.

## Testing

Per this repo's standing practice (every feature needs tests):

- **Unit/component:** nickname format validation; uniqueness rejection
  (including near-duplicate normalization, e.g. "Miro" vs "míro"); the
  blocking gate modal (renders iff `nickname` absent, nothing else mounts);
  `ProfilePage`'s edit card (batched swap: old reservation freed, new one
  claimed); the `ListRow`/`NotesModal` fallback rendering
  (`entry.nickname ?? derived-from-email`) for old-format entries.
- **E2E:** a new signup chooses a nickname before reaching the app; an
  existing seeded account without one hits the gate on login;
  `ShareListModal` reflects a member's current nickname live, including one
  set after the share happened.
- **No Firestore rules-emulator tests** — this repo has no existing
  precedent for testing `firestore.rules` directly; uniqueness/permission
  behavior is covered indirectly through `mockStore`-backed
  component/e2e tests, consistent with how the rest of the app's rules are
  covered (or not) today.

## Rollout

Nothing in this design rewrites an existing Firestore document. It's a
schema addition (`nickname` field, `nicknames` collection), new app code,
and a rules change — the same risk profile as any other feature PR. Ships
as a **normal deploy**: lint + build CI, merge, auto-deploy on push to
`main`, no maintenance window, no `backup:firestore` run. PR #179's
backup/restore tooling remains available and rehearsed for a genuinely
destructive future migration, but this feature doesn't need it.

`package.json` version bump included in the same PR, per standing practice.
