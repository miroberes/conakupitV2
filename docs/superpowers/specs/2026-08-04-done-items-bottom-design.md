# Move done items to the bottom of the list, grouped and headed

Date: 2026-08-04

## Context

GitHub issue [#106](https://github.com/miroberes/conakupitV2/issues/106): "done items should be shown on the bottom of the list, categorized, in alphabetic order, separated by a DONE header." Today, `ListOfItems` groups every item — active and done — together by category via `groupListItemsByCategory`, sorted alphabetically by category name then item text (see [2026-08-01-list-category-grouping-design.md](2026-08-01-list-category-grouping-design.md)). A done item keeps its position within its category; it only changes appearance (strikethrough, muted color, via `ListItem`). This spec repositions done items to a separate section at the bottom, without changing how grouping/sorting itself works.

## Scope

In scope:

- Active items render exactly as today: grouped by category, categories sorted alphabetically, items within a category sorted alphabetically.
- Done items are pulled out into a second section below the active items, rendered the same way — grouped by category (same category sort/heading style), items alphabetical within each category — preceded by a single visually distinct "DONE" banner for the whole section.
- The DONE banner only renders when at least one item is done; no empty banner.
- Toggling an item done/undone moves it between sections on the next render (no animation — out of scope).
- `groupListItemsByCategory.js` is unchanged; it's called twice (once per bucket) from `ListOfItems` instead of once.

Out of scope:

- Any collapse/expand affordance for the DONE section — it always renders in full when non-empty.
- An item count in the DONE banner or in category sub-headings (neither active nor done headings show counts today; staying consistent).
- Any change to how an item's category is determined, or to the reassign-category flow.

## Design

### 1. `ListOfItems.jsx` — splitting and rendering

Inside `getContentComponents`, split the `listItems` dict into two by `listItemDone` before grouping:

```js
const [activeItems, doneItems] = Object.entries(listItems).reduce(
  ([active, done], [id, item]) => {
    (item.listItemDone ? done : active)[id] = item;
    return [active, done];
  },
  [{}, {}],
);

const activeGroups = groupListItemsByCategory(activeItems, categories, uncategorizedLabel);
const doneGroups = groupListItemsByCategory(doneItems, categories, uncategorizedLabel);
```

Factor the existing per-group JSX (category heading + mapped `ListRow`s) out of the current `groups.map(...)` into a local closure, `renderGroups(groups)`, since it's now used twice:

```jsx
const renderGroups = (groups) =>
  groups.map(({ categoryName, entries }) => (
    <div key={categoryName}>
      <CategoryHeading>{categoryName}</CategoryHeading>
      {entries.map(({ id, item }) => {
        /* unchanged ListRow block */
      })}
    </div>
  ));
```

Render: `{renderGroups(activeGroups)}`, then, only `{doneGroups.length > 0 && (<><DoneHeading>...</DoneHeading>{renderGroups(doneGroups)}</>)}`. Everything else in `getContentComponents` (the `DeleteModal`, `triggerRow`, the empty-list branch) is unchanged — the empty-list check still looks at the full `listItems`, not just active ones, so a list containing only done items still shows the normal item view (with an empty active section and a populated DONE section), not the "list is empty" message.

### 2. `DoneHeading` styled component

New styled component in `ListOfItems.jsx`, next to the existing `CategoryHeading`, reusing the `fresh`/`freshTint` theme colors already used for the checked checkbox (`Checkbox.jsx`) so "done" reads consistently everywhere in the app rather than introducing a new color:

```js
const DoneHeading = styled.div`
  margin-top: 4px;
  padding: 10px 12px;
  font-size: 0.8rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: ${(props) => props.theme.colors.fresh};
  background: ${(props) => props.theme.colors.freshTint};
  border-top: 1px solid ${(props) => props.theme.colors.fresh};
`;
```

Category sub-headings inside the DONE section reuse the plain `CategoryHeading` unchanged — the banner alone establishes the section break; making every nested heading green as well would be redundant.

### 3. i18n

New key in `src/locales/sk.json` / `en.json`, alongside the other `item.*` keys: `item.doneHeading` → `"Hotové"` / `"Done"`.

### 4. Testing

Extend `src/components/lists/ListOfItems.test.jsx` with a new `describe("ListOfItems done section")`:

- An active and a done item (different categories) render with the done one's category heading appearing after the DONE banner, and the active one's category heading appearing before it — assert via `container.textContent.indexOf(...)` ordering, same technique the existing ordering test already uses.
- Done items are still split into their own category groups and sorted alphabetically among themselves (two done items, two categories, both category headings present, in alphabetical order, both after the DONE banner).
- No `item.doneHeading` text renders when no items are done.
- An item with no `categoryId` that is done still buckets under the uncategorized heading, within the DONE section (not the active one).

No changes needed to `groupListItemsByCategory.test.js` — its contract (grouping a single dict) doesn't change.
