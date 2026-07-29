# Alphanumeric sorting of "Moje zoznamy"

Date: 2026-07-28

## Context

`ListOfLists.jsx` currently renders lists via `Object.entries(lists).map(...)`, in whatever order the `lists` object's keys happen to be in. That order isn't guaranteed: `lists.real.js`'s Firestore query has no `orderBy`, and `mockStore.js` iterates its internal Map in creation order. Lists can visually reorder between reloads with no relationship to what the user would expect. Filed as issue #13.

The goal: order lists alphanumerically by name, so a user who prefixes lists with numbers ("1. Nákup", "2. Práca", "10. Dovolenka") gets them in natural numeric order, not lexicographic order.

## Scope

In scope:

- Sorting the list of lists shown in `ListOfLists.jsx` by `listData.listName`.

Out of scope (explicitly deferred):

- Any change to `lists.real.js`, `mockStore.js`, or `ListsContext.jsx` — they continue to pass through whatever order the backend delivers, unchanged.
- Manual/drag reordering of lists (a different feature, not requested here).
- Sorting of anything other than the list-of-lists screen (item order within a list, catalog order, etc. are untouched).

## Design

### Where the sort lives

The sort is implemented once, at render time, in `src/components/lists/ListOfLists.jsx` — the only place that currently does `Object.entries(lists).map(...)`. Nothing upstream (`ListsContext.jsx`, `lists.real.js`, `mockStore.js`) changes. This means real mode and mock mode are guaranteed to display lists in the same order, since there's exactly one sort implementation in the whole app, not two that could drift out of sync (the plan's earlier mock/real parity gaps — dropped `onError` params — were exactly this kind of duplicated-logic drift).

### Comparator

```js
const sortedEntries = Object.entries(lists).sort(([, a], [, b]) =>
  a.listName.localeCompare(b.listName, "sk", {
    numeric: true,
    sensitivity: "accent",
  }),
);
```

- `numeric: true` — natural sort, so "Zoznam 2" sorts before "Zoznam 10" (plain lexicographic comparison would put "10" before "2").
- Locale pinned to `"sk"` (Slovak) rather than left to the browser's default locale, since the app's UI is Slovak-only — this keeps ordering of Slovak-specific letters (č, š, ž, ď, ľ, ť, ň — each a distinct letter in Slovak collation, not a diacritic variant of its base letter) consistent regardless of what locale the visiting browser happens to be set to.
- `sensitivity: "accent"` — case-insensitive ("nákup" and "Nákup" sort identically), while still respecting accents as meaningful (verified empirically: Slovak collation already treats consonants like č/š/ž as distinct base letters regardless of this setting; the setting only affects whether vowel-accent pairs like "a"/"á" tie or not — "accent" keeps them distinct, matching genuine Slovak alphabetical order).

`sortedEntries` replaces the current `Object.entries(lists)` call at the map site; everything else in the render (current-list highlighting, icons, etc.) is unaffected since it only depends on which `[listId, listData]` pair is being rendered, not the order of iteration.

### Testing

`src/components/lists/ListOfLists.test.jsx` already exists — extend it with a test asserting render order for a `lists` object containing: mixed-case names, a name with a Slovak accented letter, and numbered-prefix names (e.g. "Zoznam 2" vs "Zoznam 10"), confirming the DOM order matches the expected natural/case-insensitive order rather than the input object's key order.
