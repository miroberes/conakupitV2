# Handoff: catalog category correctness (issue #90)

Date: 2026-08-02

## State

No fix branch created yet. No implementation code written for either issue
described below. `docs/superpowers/plans/2026-08-02-catalog-cross-user-privacy.md`
holds the detailed design for root cause #1 (see below) — read it before
touching that area, don't re-derive it.

Existing PR #92 (branch `test/issue-90-chip-category-regression`, open,
pushed) only adds a regression test for the two already-correct behaviors
issue #90 originally asked about. **Its description currently wrongly claims
"Closes #90 (no behavior change needed)"** — needs correcting before merge,
since the real bug (below) means #90 is not resolved.

## What issue #90 asked for

[github.com/miroberes/conakupitV2/issues/90](https://github.com/miroberes/conakupitV2/issues/90):
verify that (a) items show under their chosen category after adding, and (b)
chip suggestions only prefill the item name. Mock-data investigation found
both already satisfied — but live testing (reported by the user) surfaced a
real bug: most chip-added items silently land in "Nezaradené" with no
category prompt.

## Root cause #1 (fix designed, NOT implemented): cross-user catalog leak

`catalogItems`/`catalogCategories` are Firestore collections readable by any
authenticated user (`firestore.rules` — `allow read: if request.auth !=
null`, no ownership scoping). `subscribeToCatalog`/`subscribeToCategories`
(`src/services/catalog.real.js`) fetch entire unfiltered collections, so one
user's private catalog leaks into another's chip suggestions and
`isInCatalog` check. Reproduced against mock data: Alice sees Bob's
"Sviečka" (his private "Iné" category item) as a chip suggestion; clicking
it adds the item with no prompt, and it lands in Nezaradené (the
category-*grouping* logic, `groupListItemsByCategory.js`, already correctly
restricts matches to own/system categories — so the item fails to match and
falls back to uncategorized). Two different scoping rules, out of sync.

**Designed fix** (full detail in
`docs/superpowers/plans/2026-08-02-catalog-cross-user-privacy.md`):
scope catalog reads per-user, with no schema change and no data migration:

- Categories already have `isSystem` — scope reads to `createdBy == me OR
  isSystem == true`, both in `firestore.rules` and the client query (merge
  two `where` queries).
- Items need **no new field**. An item's existing `categoryId` already
  points at its category; read authorization is derived via a `get()` join
  in the rules (same pattern as the existing `targetCategory()` helper used
  for create/update), and the client queries
  `where("categoryId", "in", <ids of categories I can see>)`, where that id
  list comes from the already-scoped categories subscription. The item's
  own `createdBy` field stays untouched — it's unrelated, used only for
  edit/delete write permission.
- `CatalogContext.jsx`'s subscription effect needs restructuring so the
  items subscription depends on (re-subscribes from) the categories
  subscription's output.
- An earlier draft of this design mistakenly proposed denormalizing an
  `isSystem` field onto items plus a backfill migration script — **that was
  wrong and was corrected during design; do not resurrect it.** The
  category-join approach needs no migration at all.

## Root cause #2 (identified by user, NOT designed yet): items never store their own category

While reviewing the schema together, the user identified a deeper design
issue: `lists/{listId}/items/{itemId}` documents have only 4 fields
(`createdAt`, `createdBy`, `listItemDone`, `listItemText`) — **no
`categoryId`**. A list item's category is never stored; it's re-derived at
render time by fuzzy-matching `listItemText` against the separate
`catalogItems` collection (`groupListItemsByCategory.js` →
`findMatchingCatalogItem`). This is indirect, and arguably not what issue
#90 literally asked for ("a dialog asks for a category to assign to the
item" implies the item itself should carry that assignment).

**User's explicit instruction: design/solve this (categoryId stored on the
item at creation time) FIRST. Only after that is settled should the
catalog-read-scoping fix (root cause #1) be implemented.** They may want the
two combined, or want the item-level redesign to reshape how the scoping fix
is done — don't assume independence without checking.

Open questions to work through when designing this (raised, not resolved,
during this session):

- Migration for existing production list items (no `categoryId` today) —
  backfill from the current text-match result, or leave existing items
  uncategorized until next touched?
- Real behavior change to confirm is wanted: today, reassigning a catalog
  item's category retroactively recategorizes *every* list item with
  matching text, across every list. With a stored per-item `categoryId`,
  reassigning would only affect the one item acted on.
- Does text-matching (`groupListItemsByCategory.js`) get fully replaced, or
  kept as a fallback/migration aid for old items?
- Where/when does the user choose the category in the add-item flow — same
  `SaveToCatalogModal` moment as today, or a new UI step?
- Chip suggestions (issue #90's second half): if an item is added via a chip
  referencing an existing catalog entry, does `categoryId` get set
  immediately from that catalog entry's category, or does it still go
  through a save/prompt step?

Note: root cause #1's fix (catalog read-scoping) already fully resolves the
concrete reported symptom (Sviečka → Nezaradené) on its own — it is not
*required* by root cause #2, but the user wants #2 sequenced first anyway.

## Next step

Do not start implementation of either fix. Next session should:

1. Brainstorm/design the categoryId-on-item change with the user — likely
   warrants `superpowers:brainstorming` given the open questions above.
2. Once that design is settled, revisit whether/how it changes the
   already-designed catalog-read-scoping fix.
3. Only then write an implementation plan and execute.

## Standing constraints for this repo (from memory, still apply)

- Never commit to `main` directly.
- Never merge PRs myself.
- Every PR bumps `package.json` version.
- Every feature needs tests.
- Fix PR #92's description before it's merged (see State section above).
