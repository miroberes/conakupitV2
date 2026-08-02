# Fix: cross-user catalog leak causing chip-added items to land in "Nezaradené" (issue #90)

## Context

Issue #90 asked to verify that (a) items show under their chosen category after
adding, and (b) chip suggestions only prefill the item name (no other metadata
carries over). Initial investigation against mock data found both already
satisfied, and a regression test was added (branch
`test/issue-90-chip-category-regression`, PR #92) — **but that PR's claim that
#90 is fully resolved is now wrong** and its description needs correcting.

While preparing to verify live, the user reported the real symptom: on the
live app, most chip-added items silently land in "Nezaradené" with no
category prompt. Reproduced against the mock backend (screenshot captured):
logging in as Alice and clicking a "Sviečka" suggestion chip — an item that
only exists in Bob's private catalog under his "Iné" category — adds the item
with no save-to-catalog prompt, and it lands in Nezaradené instead of "Iné".

**Root cause**: `catalogItems` and `catalogCategories` are Firestore
collections readable by *any* authenticated user
(`firestore.rules:78-114` — `allow read: if request.auth != null;`, no
ownership scoping), and `subscribeToCatalog`/`subscribeToCategories`
(`src/services/catalog.real.js:13-31`) fetch the entire unfiltered
collections. So Bob's private catalog leaks into Alice's chip suggestions
(`filterCatalogItems`, `ListEditorForm.jsx:78-84`) and into her
`isInCatalog` check (`CatalogContext.jsx:61-68`, which is why no prompt
appears — the app thinks the text is "already catalogued"). But the
*grouping* logic (`findMatchingCatalogItem`, `groupListItemsByCategory.js:12-19`)
correctly restricts category matches to `category.isSystem || category.createdBy
=== currentUserId` — so the item fails to match any category for Alice and
falls back to "Nezaradené". Two different scoping rules, out of sync — that's
the bug.

Chosen direction (confirmed with user): **scope catalog reads per-user** —
categories/items are only ever fetched if they're the current user's own or
belong to a system category. This closes both the UX bug and the underlying
privacy leak (today any logged-in user can read everyone's entire personal
shopping catalog) in one change.

**Design correction from an earlier draft of this plan**: items don't need
any new field. An item's existing `categoryId` already points at its
category, and the category already carries `isSystem`/`createdBy`. So
authorization for an item is entirely determined by its category — no
schema change, no denormalization, no migration needed. Categories are
scoped directly (they already have `isSystem`); items are scoped by looking
up their category (a `get()` join, the same pattern already used elsewhere
in `firestore.rules` for item create/update) and by querying
`where("categoryId", "in", <ids of categories I can see>)` on the client,
where that id list comes from the already-scoped categories subscription.

**Sequencing note (2026-08-02): do not implement this yet.** While reviewing
this design, the user identified a deeper, separate issue — list items never
store their own `categoryId` at all (category is derived at render time via
text-matching against the catalog). They want that redesigned first; see
`docs/superpowers/handoffs/2026-08-02-catalog-category-correctness-handoff.md`
for the full handoff and sequencing instruction before picking this back up.

## Implementation

### 1. Firestore rules (`firestore.rules`)

- `catalogCategories` — tighten read (no schema change, field already
  exists): `allow read: if request.auth != null && (resource.data.createdBy
  == request.auth.uid || resource.data.isSystem == true);`
- `catalogItems` — add a `currentCategory()` helper alongside the existing
  `targetCategory()` (which is keyed off `request.resource.data.categoryId`
  for writes) that instead resolves `resource.data.categoryId` (the
  document's *existing* category, for reads):
  ```
  function currentCategory() {
    return get(/databases/$(database)/documents/catalogCategories/$(resource.data.categoryId)).data;
  }
  allow read: if request.auth != null &&
    (currentCategory().createdBy == request.auth.uid || currentCategory().isSystem == true);
  ```
- `create`/`update`/`delete` rules for both collections are **unchanged** —
  they already correctly restrict who can write where via `targetCategory()`
  and ownership checks.

### 2. Scope the subscriptions (no write-path changes at all)

- `src/services/catalog.real.js`:
  - `subscribeToCategories(uid, onNext, onError)` — merge two `where`
    queries (`createdBy == uid`, `isSystem == true`), dedupe by doc id,
    emit once both have delivered their first snapshot. (Same merge pattern
    as originally planned — categories needed no rethinking.)
  - `subscribeToCatalog(categoryIds, onNext, onError)` — **new signature**,
    takes the list of visible category ids (not a uid) and queries
    `where("categoryId", "in", categoryIds)`, chunked into groups of ≤30 for
    Firestore's `in` limit (merge results if more than one chunk — will
    essentially never trigger for this app's scale, but handle it so it
    doesn't silently break if it ever does). Empty `categoryIds` → emit `[]`
    immediately, no listener.
- `src/services/mockStore.js` (and `catalog.mock.js` passthrough): mirror
  the same two signatures — `subscribeToCategories(uid, onNext)` filters by
  `createdBy === uid || isSystem`; `subscribeToCatalog(categoryIds, onNext)`
  filters by `categoryIds.includes(item.categoryId)`. Pure filtering logic,
  synchronous, no schema change to seeded data.
- `saveToCatalog`, `moveCatalogItemToCategory`, `updateCatalogItem` (real,
  mock, and `CatalogContext.jsx`) — **untouched**. Ownership was already
  correctly enforced at write time; this fix is read-only in scope.

### 3. Wire the categories → items dependency in `CatalogContext.jsx`

The items subscription now depends on the categories subscription's output
(the visible category ids), so the effect (currently ~line 32) needs
restructuring from "two independent subscriptions" to "subscribe to
categories; on every categories update, re-subscribe to items with the
derived id list":

```js
useEffect(() => {
  if (!user) {
    setCatalogItems([]);
    setCategories([]);
    setLoadingCatalog(false);
    return undefined;
  }
  setLoadingCatalog(true);
  let unsubscribeItems = () => {};

  const unsubscribeCategories = subscribeToCategories(
    user.uid,
    (categoryData) => {
      setCategories(categoryData);
      unsubscribeItems();
      unsubscribeItems = subscribeToCatalog(
        categoryData.map((c) => c.id),
        (itemData) => { setCatalogItems(itemData); setLoadingCatalog(false); },
        (err) => { setCatalogError(err.message); setLoadingCatalog(false); },
      );
    },
    (err) => { setCatalogError(err.message); setLoadingCatalog(false); },
  );

  return () => { unsubscribeCategories(); unsubscribeItems(); };
}, [user]);
```

No other function in `CatalogContext.jsx` needs to change (confirmed no
other call sites for `subscribeToCatalog`/`subscribeToCategories` exist).

### 4. Test updates

- `src/contexts/CatalogContext.test.jsx`: the mock setup for
  `subscribeToCatalog`/`subscribeToCategories` needs to reflect the new
  chained relationship — tests must emit categories before items become
  emittable (capturing the items `onNext` now happens inside the categories
  callback, not at mount). This is the biggest test-rewiring cost, but it's
  mechanical once the chain above is in place.
- `src/services/mockStore.test.js`: update `subscribeToCatalog` call sites
  to pass explicit category id arrays (tests already know seeded category
  ids) instead of nothing. Rewrite the seed-data assertions (currently
  ~lines 68-90) that assert the *old, buggy* unfiltered behavior — flip them
  to assert proper scoping: alice's subscription (categories then items)
  excludes bob's "Sviečka"/"Iné", bob's excludes alice's, both would include
  any `isSystem: true` category's items.
- New e2e regression test (extend `e2e/list-category-grouping.spec.js` or a
  new `e2e/catalog-privacy.spec.js`): logged in as Alice, typing "Svie" shows
  no suggestion chip at all (Bob's item no longer visible to her); typing the
  full text "Sviečka" and submitting triggers the normal save-to-catalog
  category prompt instead of silently landing in Nezaradené.
- Run the full existing suite — particularly `e2e/catalog-manage.spec.js`
  and `e2e/catalog-picker-counts.spec.js` (already assert alice/bob/admin
  only see their own + system categories, currently via UI-level filtering
  only) — assertions should hold unchanged since the visible outcome doesn't
  change, only where the filtering happens.

### 5. Rollout

No data migration needed. Ship as a normal PR: new queries + tightened
rules together. Your CI (`.github/workflows/deploy.yml`) deploys hosting and
firestore rules together on merge to `main`, so there's no way to stage
"code first, rules later" through the normal pipeline anyway — a stale
already-open tab could see a transient catalog read error until it reloads
the new bundle, which is low-risk for this app's scale. Flagging it, not
proposing a manual staged deploy unless you want one.

### 6. PR hygiene

- Fix PR #92's description: remove the "Closes #90 (no behavior change
  needed)" claim — that PR only covers the already-working half of #90; it
  should reference this follow-up instead of claiming resolution.
- New branch off `main` (e.g. `fix/catalog-cross-user-privacy-90`) for this
  fix, separate from PR #92. Version bump included in the same PR, per
  existing convention.

## Verification

- `npm test` — unit suite green, including rewritten `mockStore.test.js` and
  `CatalogContext.test.jsx`.
- `npm run test:e2e` — full suite green, including new/updated tests proving
  Alice no longer sees Bob's catalog and gets a proper category prompt.
- `npm run lint` clean.
- Manual mock-mode repro of the original bug (Alice + "Svie" chip) confirms
  fixed behavior before touching production.
- Firestore rules changes reviewed carefully before merge (they gate real
  production access), but no live-data mutation is involved — no separate
  migration confirmation step needed.
