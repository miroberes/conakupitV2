# Collapsible category headings, including the DONE section

Date: 2026-08-04

## Context

[2026-08-04-done-items-bottom-design.md](2026-08-04-done-items-bottom-design.md) (issue [#106](https://github.com/miroberes/conakupitV2/issues/106), PR [#109](https://github.com/miroberes/conakupitV2/pull/109), not yet merged) split `ListOfItems` into an active section and a DONE section, both grouped by category, with every group always fully expanded. After seeing it, the request grew: category headings — in both sections — and the DONE header itself should be collapsible, so a long list can be visually condensed. This spec extends PR #109's branch before it merges, rather than shipping the always-expanded version and revisiting it as a separate follow-up.

Two other places in the app already have a collapsible-heading pattern: `CategoryGroup.jsx` (per-category, used in the catalog picker/manage dialogs) and `CatalogSection.jsx` (a top-level section toggle). Both are **accordion-style and externally controlled** — their parent (`CatalogPickerModal`/`CatalogManageModal`) tracks a single `openCategoryId`/`openSection` and only one thing in each group can be open at a time. That doesn't fit here: the request is explicitly non-accordion (multiple categories open at once), so this spec introduces its own state shape in `ListOfItems` rather than reusing those two components' state management — it does reuse their chevron-rotate visual language.

## Scope

In scope:

- Every category heading, in both the active and DONE sections, becomes a clickable toggle (chevron + heading text) that shows/hides just that category's items. Independent per category and per section — collapsing "Mliečne" in the active section has no effect on a same-named "Mliečne" group in the DONE section, and collapsing one category never affects any other.
- The DONE banner itself becomes a clickable toggle that shows/hides everything below it (every DONE category group and its items) in one click, independent of the active section's state.
- Every category heading and the DONE banner display an item count, e.g. `Mliečne (3)` / `Hotové (5)`.
- Default state on first render (and on every fresh mount — this state is not persisted anywhere): everything expanded, identical to what PR #109 currently ships.
- All state is local UI state inside `ListOfItems` — no new props, no persistence (localStorage/Firestore), no change to `groupListItemsByCategory.js` or any data model.

Out of scope:

- Persisting collapse state across a page reload or between sessions.
- Any change to `ListOfItems`'s existing props/consumers (`ListDetailsPage`) — this is entirely internal to the component.
- The list-of-lists / list-details page shell itself is not collapsible — only the category-level headings inside a single list's item view, per the original request.

## Design

### 1. State

In `ListOfItems.jsx`, add two pieces of local state:

```js
const [closedCategories, setClosedCategories] = useState(() => new Set());
const [doneSectionOpen, setDoneSectionOpen] = useState(true);
```

`closedCategories` holds keys of the form `` `${sectionKey}:${categoryName}` `` (`sectionKey` is `"active"` or `"done"`) for every currently-collapsed category. Absence from the set means expanded — so newly-appearing categories (a freshly added item, a category that just went from empty to non-empty) are expanded by default with no extra bookkeeping.

```js
const toggleCategory = (key) =>
  setClosedCategories((prev) => {
    const next = new Set(prev);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    return next;
  });
```

### 2. `renderGroups` gains a section key and toggle rendering

`renderGroups(groups, sectionKey)` (previously just `renderGroups(groups)`) builds each category's key as `` `${sectionKey}:${categoryName}` `` and checks `closedCategories.has(key)` to decide whether to render that group's items. The heading itself always renders (so a collapsed category is still visible, just without its items).

`CategoryHeading` changes from a plain `styled.div` to a `styled.button` (call it `CategoryToggleButton`, mirroring `CatalogSection`'s `ToggleButton`), taking an `$open` prop that rotates its `ChevronIcon`:

```jsx
const CategoryToggleButton = styled.button`
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  background: none;
  border: none;
  padding: 10px 12px 4px;
  cursor: pointer;
  font: inherit;
  text-align: left;
  font-size: 0.8rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: ${(props) => props.theme.colors.textMuted};

  svg {
    width: 14px;
    height: 14px;
    flex-shrink: 0;
    transform: rotate(${(props) => (props.$open ? "90deg" : "0deg")});
    transition: transform 0.15s ease;
  }
`;
```

Usage inside `renderGroups`:

```jsx
const key = `${sectionKey}:${categoryName}`;
const isOpen = !closedCategories.has(key);
return (
  <div key={categoryName}>
    <CategoryToggleButton
      type="button"
      $open={isOpen}
      onClick={() => toggleCategory(key)}
      aria-expanded={isOpen}
    >
      <ChevronIcon />
      {`${categoryName} (${entries.length})`}
    </CategoryToggleButton>
    {isOpen && entries.map(/* unchanged ListRow block */)}
  </div>
);
```

### 3. `DoneHeading` becomes a toggle

Same treatment: `DoneHeading` changes from a `styled.div` to a `styled.button`, gains a `ChevronIcon` and an `$open`/`onClick`, keeps its existing `fresh`/`freshTint` coloring:

```jsx
const DoneHeading = styled.button`
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  margin-top: 4px;
  padding: 10px 12px;
  font-size: 0.8rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  background: none;
  border: none;
  cursor: pointer;
  font: inherit;
  text-align: left;
  color: ${(props) => props.theme.colors.fresh};
  background: ${(props) => props.theme.colors.freshTint};
  border-top: 1px solid ${(props) => props.theme.colors.fresh};

  svg {
    width: 14px;
    height: 14px;
    flex-shrink: 0;
    transform: rotate(${(props) => (props.$open ? "90deg" : "0deg")});
    transition: transform 0.15s ease;
  }
`;
```

Render logic in `getContentComponents`:

```jsx
{doneGroups.length > 0 && (
  <>
    <DoneHeading
      type="button"
      $open={doneSectionOpen}
      onClick={() => setDoneSectionOpen((prev) => !prev)}
      aria-expanded={doneSectionOpen}
    >
      <ChevronIcon />
      {`${t("item.doneHeading")} (${Object.keys(doneItems).length})`}
    </DoneHeading>
    {doneSectionOpen && renderGroups(doneGroups, "done")}
  </>
)}
```

`renderGroups(activeGroups, "active")` replaces the current unkeyed call for the active section.

### 4. i18n

No new keys — `item.doneHeading` (added in PR #109) is reused unchanged; the count is interpolated in code (`${...} (${count})`), not part of the translated string, matching how `CatalogSection`/`CategoryGroup` already format their counts.

### 5. Testing

Extend the `describe("ListOfItems done section", ...)` block (and add category-collapse coverage) in `ListOfItems.test.jsx`:

- A category heading shows its item count, e.g. `"Mliečne (2)"`.
- Clicking a category heading hides its items; clicking again shows them.
- Two categories can be independently open/closed — collapsing one doesn't affect the other's visible items (not accordion behavior).
- The same category name in the active and DONE sections toggles independently (collapse the active one, the DONE one stays expanded).
- The DONE header shows the total done-item count and, when clicked, hides every DONE category and its items in one action; clicking again restores them.
- Default render (no clicks) shows every category's items and the full DONE section, matching today's PR #109 behavior — extends the existing ordering tests rather than replacing them.
