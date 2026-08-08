# Account deletion — design

Issue: [#96](https://github.com/miroberes/conakupitV2/issues/96) — "user needs to be able to
delete his account with all his data"

## Problem

There is currently no way for a user to delete their account. No UI entry point, no service
function, no Firestore rule permitting deletion of `users/{uid}`, and no rule permitting a
non-owner list member to remove themselves from `members`/`sharedWith`.

## Scope of deletion

| Data | Action |
|---|---|
| Lists the user **owns** | Cascade-delete (list + items + notes), reusing the existing `deleteList` cascade logic |
| Lists the user is a **member of** (owned by someone else) | Remove the user from `members` and `sharedWith` ("leave list") |
| The user's own (non-system) catalog categories, and the catalog items in them | Cascade-delete, reusing the existing `deleteCategory` logic |
| Notes the user authored | Deleted as part of the list/item cascades above (item deletion already cascades to its notes; a note authored in someone else's still-existing item is deleted individually) |
| `users/{uid}` profile doc | Deleted entirely — no tombstone record is kept |
| Firebase Auth account | Deleted last, after all Firestore writes succeed |

**Explicitly out of scope**: `doneBy`/`undoneBy` history entries and `notesViewedBy` map keys
the user left on items they don't own, inside lists owned by other people. Those arrays record
shared list activity, not the departing user's own data, and reaching into lists the user
doesn't own to rewrite them would require new write permissions into other people's lists for
a purely cosmetic gain. Once `users/{uid}` is gone, `item.createdBy`/`doneBy`/`undoneBy` uids
that no longer resolve to a profile are rendered as a generic "removed user" label (see
Display changes) — so the residual uid is present in the data but not shown as a live identity.

## Execution model

Client-only, no Cloud Functions — this project has no Cloud Functions infrastructure today,
and introducing one (Blaze billing, `functions/` dir, new deploy step) for this one flow isn't
worth the added infra. Instead, `deleteAccount()` is built to be safely re-run to completion:

1. **Manifest** (read-only, non-destructive): derive fresh every time the Danger Zone is
   opened, and every resume — owned lists (`ownerId === uid`), member-only lists
   (`members.includes(uid) && ownerId !== uid`), and own non-system catalog categories. Powers
   both the confirmation screen's preview and every resume attempt. No manifest is persisted;
   recomputing it is cheap and keeps the whole flow idempotent.

2. **Commit marker**: on confirm, set `users/{uid}.accountDeletionRequestedAt` (serverTimestamp).
   From this point on, the Profile page always renders the in-progress/resume view for this
   account instead of the normal profile — whether this is the first attempt or a resume after
   a crash or lost connection.

3. **Cascade**: for each item in the manifest, attempt its deletion/removal independently
   (`Promise.allSettled`, not `Promise.all`) — one failing list must not block the others.
   Firestore deletes/updates here are naturally idempotent: deleting an already-gone doc
   succeeds, and a list already left won't reappear in the next manifest query. **Resuming is
   just re-running steps 1–3** — nothing else needs to be tracked.

4. **If anything failed**: stop before the final steps. `accountDeletionRequestedAt` stays set.
   Show which items failed with a "Retry" action that re-invokes the same flow from step 1.

5. **Once the manifest comes back empty**: delete `users/{uid}`, then re-authenticate (password
   re-entry, satisfying Firebase's recent-login requirement for self-deletion) and call
   `deleteUser()`.

6. **If `deleteUser()` throws** (expired token, network drop, etc.) after `users/{uid}` was
   already deleted: catch it, and re-write `users/{uid}` with `{ accountDeletionRequestedAt,
   allDataDeleted: true, dataDeletedAt: serverTimestamp() }` — no email, no other field. Surface
   the error to the user. This is the *only* case where the profile doc is deliberately
   re-created after being deleted, and it carries no personal data, just a flag and a
   timestamp — the data deletion itself succeeded; only the separate, final auth-account-removal
   step failed, and `dataDeletedAt` records when that successful data deletion happened, not
   the failure.

   Login's `upsertUserProfile(uid, email)` (`AuthContext.jsx`) uses `setDoc(..., { merge: true
   })`, so if the user logs back in while this marker exists, `email` gets merged back in
   alongside `allDataDeleted`/`dataDeletedAt` — harmless, since the account is about to be
   deleted for good on the very next successful retry.

7. **On successful `deleteUser()`**: the client SDK signs the user out. Nothing is left behind
   in the normal (non-error) path.

## UI

### New `/profile` route

Reachable from `UserMenu`, which currently only has a bare "Logout" link — that becomes a
"Profile" link instead, with Logout moving inside the new page. Structured as distinct
sections/cards (Account info, then a Danger Zone) so future settings (e.g. password change)
can be added as new cards without restructuring the page.

- **Account info** card: shows the user's email.
- **Danger Zone** card: a "Delete account" button that expands an inline confirm panel
  (no separate modal/route) showing:
  - The live manifest preview: counts and names of lists that will be deleted, lists that will
    be left, and categories that will be deleted.
  - A password field (reauthentication + confirmation combined, same intent as the existing
    delete-list warning step).
  - A final "Delete my account" button, disabled until the password field is non-empty.

### In-progress / resume states

If `users/{uid}.accountDeletionRequestedAt` is set when the Profile page loads:

- If `allDataDeleted` is **not** set: show the in-progress view with the current manifest
  (should be shrinking toward empty) and a "Resume deletion" button.
- If `allDataDeleted` **is** set: show a distinct message, using the stored `dataDeletedAt` —
  "You deleted your account data on `<formatted date/time>`. Removing your login could not be
  completed due to an error — please confirm your password to finish removing your account." —
  with a password field and a "Finish deleting my account" button that re-authenticates and
  retries `deleteUser()` directly. This reuses the same `deleteAccount()` entry point; the
  manifest step naturally finds nothing left to do, so no separate code path is needed, only
  the copy differs. The wording is deliberately explicit on two points: the *error* applies
  only to the login-removal step, not the data deletion (which already succeeded), and the
  deletion was **self-triggered** ("you deleted", not "your data was deleted") — there is no
  admin or system-initiated deletion path in this design, so this screen can only ever be shown
  to the same user who requested their own deletion, and the copy should read that way rather
  than sounding like something happened to their account.

### Display changes for unresolvable uids

Wherever the UI currently resolves `item.createdBy` (or any `doneBy`/`undoneBy`/note-author
uid without a denormalized email) to a display name, add a fallback: if the profile lookup for
that uid comes back empty, render a "removed user" label (new locale key) instead of leaving a
blank or raw uid. Notes and `doneBy`/`undoneBy` entries already store `createdByEmail`/`email`
denormalized at write time, so this fallback only actually triggers for `item.createdBy`
lookups today, but it's implemented generically wherever such lookups already happen.

## Firestore rules changes

`firestore.rules`:

1. `match /users/{uid}` — add:
   ```
   allow delete: if request.auth != null && request.auth.uid == uid;
   ```

2. `match /lists/{listId}` — extend the existing `allow update` to also permit a non-owner
   member to remove *only themselves* from `members` and `sharedWith`:
   ```
   function isSelfLeave() {
     return request.resource.data.members == resource.data.members.removeAll([request.auth.uid])
       && !(request.auth.uid in request.resource.data.sharedWith)
       && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['members', 'sharedWith']);
   }

   allow update: if request.auth != null && request.auth.uid in resource.data.members
                 && (
                   !request.resource.data.diff(resource.data).affectedKeys().hasAny(['sharedWith', 'members', 'notesEnabled'])
                   || resource.data.ownerId == request.auth.uid
                   || isSelfLeave()
                 );
   ```

No changes needed for `catalogCategories`/`catalogItems` (existing owner/creator rules already
permit the account holder to delete their own) or for list `items`/`notes` (existing
cascade-delete via `deleteList`/`deleteItem` already uses `isListOwner() || isCreator()`, and
the account holder is always the creator of their own lists' items during their own-list
cascade).

## New/changed service functions

`src/services/lists.js` (+ `.real.js`/`.mock.js`):
- `leaveList(listId, uid, email)` — removes `uid` from `members` and deletes the `sharedWith[uid]`
  key.

`src/services/auth.js` (+ `.real.js`/`.mock.js`):
- `deleteUserProfile(uid)` — deletes `users/{uid}`.
- `markAccountDataDeleted(uid)` — writes `{ accountDeletionRequestedAt, allDataDeleted: true,
  dataDeletedAt: serverTimestamp() }`.
- `reauthenticate(email, password)` — wraps `reauthenticateWithCredential`.
- `deleteAuthUser()` — wraps the current user's `delete()`.

`deleteAccount()`, the manifest derivation, and progress/error state are added to
`AuthContext.jsx`, alongside the existing `login`/`signup`/`logout` — it already owns `user`,
`profile`, and `listMateUids`, all of which the manifest derivation needs.

## Version bump

Per project convention, bump `package.json` version in this PR.

## Testing

- Unit tests for `leaveList`, `deleteUserProfile`, `markAccountDataDeleted` in both mock and
  real service test files (matching existing `lists.real.test.js`/`catalog.real.test.js`
  patterns).
- Unit tests for the manifest derivation (owned vs. member-only vs. own-category splits).
- Component tests for the Profile page: Danger Zone preview rendering, confirm flow, the
  in-progress/resume view, and the `allDataDeleted` variant.
- Component test for the "removed user" fallback label wherever uid-to-email resolution
  happens for `item.createdBy`.
- e2e scenario (mock mode): a seeded user with an owned list, a shared list they're a member
  of (not owner), and a custom category deletes their account; assert the owned list and
  category are gone, the shared list still exists for its owner with the user removed from
  members, and the account can no longer log in.
- e2e or component test simulating a mid-cascade failure (one list delete rejected) and
  confirming Retry completes the remaining work without duplicating already-done steps.
