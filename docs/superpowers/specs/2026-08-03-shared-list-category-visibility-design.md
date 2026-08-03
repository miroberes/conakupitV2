# Shared-list category visibility for non-owner members (issue #90, continued)

Date: 2026-08-03

## Context

PR #93 (`fix/catalog-categoryid-and-privacy-90`, merged to `main` as `c7a5e54`)
shipped per-item `categoryId` and scoped `catalogCategories`/`catalogItems`
reads to `createdBy == me || isSystem == true`, closing the cross-user catalog
leak issue #90 originally found. That fix introduced a new, previously
undiscussed gap: a non-owner member of a shared list can never read the
owner's private (non-system) categories at all, so any item the owner
categorized under one of her own categories renders as "Nezaradené" for every
other list member, even though it's correctly categorized for the owner.

Reproduced live against `main` (not the stale branch this investigation
started on — see below) using two independent Playwright sessions against a
seeded item whose `categoryId` points at Alice's private "Pekáreň" category,
on the "Nákup" list she shares with Bob: Alice sees it under "Pekáreň", Bob
sees the identical item under "Nezaradené".

Note on how this was found: the investigating session's checked-out branch
(`test/issue-90-chip-category-regression`) was ~30 commits behind
`origin/main` and had not merged PR #93 yet, so an initial pass mistakenly
analyzed pre-#93 code as if it were current. Always diff a working branch
against `origin/main` before treating its code as ground truth in a repo with
many long-lived feature branches.

## Scope

In scope:

- Making a shared list's non-owner members able to see the *category name*
  the owner assigned to items on that list, kept live (renames/deletes
  reflected automatically, no permanent staleness).
- `catalogCategories` Firestore rule change and matching client query change.
- A small client-side mechanism to compute and self-report list-membership
  overlap (`listMateUids`), since Firestore's per-user write permission model
  means one user cannot write to another user's profile document.

Out of scope (explicitly decided during design):

- `catalogItems` visibility is **unchanged** — still scoped to
  `createdBy == me || isSystem`. Chip suggestions and the "already in
  catalog" check stay owner/system-only; sharing a list does not expose the
  owner's catalog *contents* to other members, only category *names* on
  items already visible to them.
- No Cloud Function. The design was explicitly steered away from
  introducing Cloud Functions to a project that currently has none, and away
  from per-item/per-category cascade writes (denormalizing a category name
  copy onto every item, or a viewer-allowlist onto every category) as more
  moving parts than necessary once the self-reported-listmate mechanism was
  found to work without either.
- No change to `groupListItemsByCategory.js` — it already does a direct
  `categoryId` lookup; the fix only changes what's *in* the `categories`
  array a given client legitimately receives.

## Why this can't be a pure security-rule fix

Firestore rules can only pivot via `get()`/`exists()` on paths derived from
the resource's own fields, the request path, or `request.auth` — they cannot
run a reverse existence-query like "does some item, on some list I'm a
member of, reference this category?" over an unrelated collection. Any fix
that keeps `catalogCategories` documents privacy-scoped while surfacing them
to some non-creator readers requires *some* denormalized authorization
signal stored somewhere rules can read directly, no matter how "live" the
end-user experience looks.

## Design: self-reported `listMateUids`

Every user already legitimately reads the full `members` array of every list
they belong to, via the existing `lists` subscription
(`members array-contains uid`). So instead of one user writing to another's
profile (not permitted — `users/{uid}` update is restricted to
`request.auth.uid == uid`), **each user computes and writes their own
`listMateUids`** from data they already have:

```
users/{uid}
  email: string
  listMateUids: string[]   ← NEW. Union of `members` across every list this
                              user currently belongs to, minus their own uid.
```

No rule change needed for this write — the existing `users/{uid}` update
rule already permits it (it only blocks changes to `role`).

`firestore.rules`, `catalogCategories` read rule gains one clause:

```
allow read: if request.auth != null &&
  (resource.data.createdBy == request.auth.uid
   || resource.data.isSystem == true
   || request.auth.uid in
      get(/databases/$(database)/documents/users/$(resource.data.createdBy))
        .data.get('listMateUids', []));
```

(`get()` inside a rule is not subject to the target document's own read
rule, so this works regardless of the `users/{uid}` read rule's shape — moot
anyway since that collection is already fully readable to any authenticated
user today.)

### Firestore query/rule-evaluation budget

The new rule clause does a `get()` per candidate document when Bob's
categories query runs — the same class of constraint commit `29953c9`
already hit and worked around (chunking category ids within the rules
evaluation budget for `catalogItems`). `listMateUids` is expected to stay
small for a personal shopping-list app (one entry per person ever sharing a
list with you), but if it grows large enough to matter, the `createdBy in
[...]` clause and its rule evaluation may need the same chunking treatment
that commit applied. Not pre-emptively built here — flagged so it's not a
surprise if a future list has an unusually large sharing graph.

Client-side, `CatalogContext`'s categories query extends from
`createdBy == me OR isSystem` to also include
`createdBy in [...myListMateUids] OR isSystem` (merged queries, same pattern
already used for the own/system split). With Alice's category now
legitimately present in Bob's `categories` array, the existing
`groupListItemsByCategory` lookup (`item.categoryId && categoryById.get(...)`)
just resolves it — genuinely live: a rename or delete by Alice is reflected
to Bob on the next snapshot, no cascade write required anywhere.

### Where the recompute happens

A small effect in `AuthContext` (it only depends on `user`, not on
list-selection state). `AuthProvider` sits *above* `ListsProvider` in
`main.jsx`'s provider tree (`AuthProvider > CatalogProvider > ListsProvider`),
so it cannot consume `ListsContext`'s state directly — a React context can
only be read by its own descendants. `AuthContext` therefore opens its own
`subscribeToLists(user.uid, ...)` listener, independent of the one
`ListsContext` already holds for the list-of-lists UI:

1. On every change to that subscription's data, compute
   `Array.from(new Set(Object.values(lists).flatMap(l => l.members))).filter(uid => uid !== user.uid)`.
2. Compare against the last value written (tracked in a ref); only update
   local state and call `updateListMateUids(uid, listMateUids)` when it
   actually changed, to avoid a write (and a `CatalogContext` re-subscription)
   on every unrelated list update (e.g. an item being ticked off).

This does mean two independent `onSnapshot` listeners on the same
`lists where members array-contains uid` query for the lifetime of a
session — negligible overhead for a personal shopping-list app's data
volumes, and avoided reordering the provider tree (which would have coupled
`CatalogContext` to `ListsContext` for an unrelated reason) or duplicating
the derivation logic across two contexts.

## User-experience walkthrough

Using the Alice/Bob/"Nákup" scenario:

- **Alice shares "Nákup" with Bob.** She's the one performing the share, so
  her own client is open at that moment; her `lists` subscription reflects
  Bob's membership immediately, and her `listMateUids` recompute happens
  right away. Her category names are visible to Bob as soon as he opens the
  list.
- **Bob adds and categorizes his own item** under one of *his own* private
  categories. For that category name to be visible to Alice (or anyone else
  on the list), the rule needs *Bob's* `listMateUids` to include the reader
  — and that field is only (re)computed by Bob's own client. If Bob hasn't
  opened the app since being added to the list, his `listMateUids` may not
  yet include the other members, and his category would show as
  Nezaradené to them until he next opens it.
- **Alice renames or deletes a category.** Since Bob's client reads the live
  document, the next `onSnapshot` update reflects the change immediately —
  no cascade write anywhere.
- **Alice removes Bob from the list** (or deletes it). Her `listMateUids`
  recompute drops Bob's uid (if this was their only shared list); Bob's next
  read of that category is denied by the rule, and it drops out of his
  local `categories` array, falling back to Nezaradené for any item that
  still references it.

### Known limitation (documented, not fixed)

The asymmetry above — the passive invitee (not the one who clicked
"share") needs their own client to have run at least once since being added,
for *their own* categories to become visible to others on that list — is an
inherent consequence of Firestore's per-user write permission model, not a
bug. It's a shopping-list app; a few-second-to-next-login staleness window
for a corner of category display was judged acceptable rather than worth a
Cloud Function or a rules trick to eliminate.

## Mock parity

`src/services/mockStore.js`'s `subscribeToCategories(uid, onNext)` extends
its filter from `createdBy === uid || isSystem` to also include categories
whose `createdBy` is one of `uid`'s current listmates — computed inline from
`listsById` on each call rather than requiring a stored `listMateUids` field
on the mock user record, since the mock store has synchronous access to the
full lists map already and doesn't need the self-report workaround real
Firestore's write-permission model forces. This means the mock does not
reproduce the staleness edge case above — that's a real-Firestore-only
artifact, not worth simulating.

## Testing

- Unit: the `listMateUids` recompute effect — list added/removed from the
  user's membership set, verify the derived array and that `updateDoc` is
  only called when the value actually changes.
- `groupListItemsByCategory`: no new tests needed, behavior is unchanged.
- Manual/rules verification: Bob can read Alice's category once they're
  listmates, cannot before, cannot after Bob is removed from every list they
  shared.
- Playwright e2e: extend `list-category-grouping.spec.js` — a non-owner
  shared-list member sees an owner-categorized item under its real category
  name (not Nezaradené). Note: `dev:mock` gives each browser
  context/tab its own independent in-memory store, so a genuine
  cross-session "owner renames it live, non-owner's already-open tab
  updates" scenario can't be exercised through Playwright against this mock
  architecture — that reactivity is covered at the mockStore unit level
  instead (the same topic-based code path, exercised directly within one JS
  context).

## Migration

None. `listMateUids` is computed and self-written the first time each user's
client runs post-deploy; absent/empty is treated the same as "no listmates"
(falls back to today's owner/system-only visibility) until that first
recompute happens.
