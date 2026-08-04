# Collapse-all / expand-all controls for the active and DONE sections

Date: 2026-08-04

## Context

[2026-08-04-collapsible-category-headings-design.md](2026-08-04-collapsible-category-headings-design.md) (issue [#106](https://github.com/miroberes/conakupitV2/issues/106), PR [#110](https://github.com/miroberes/conakupitV2/pull/110), merged) made every category heading independently collapsible and made the DONE banner ("Hotové (N)") itself a toggle that hides/shows the whole DONE section — every category heading and item inside it — in one click.

After using it, two gaps showed up:

1. There's no equivalent banner for the active section, so there's no one-click way to hide/show the whole active section the way DONE already can.
2. The DONE banner's one click does two things at once (hides the category headers *and* their items) with no way to just bulk-collapse every category's items while keeping the headers visible as landmarks — useful on a long list where you want to see category names but not scroll past every item.

This spec adds an "Aktívne" banner mirroring "Hotové", and splits each banner's job into two independent controls per section.

## Scope

In scope:

- A new "Aktívne (N)" banner above the active section's category groups, shown whenever there's at least one active item. Visually mirrors "Hotové (N)" (same row structure, own accent color) and, like it, is a click-to-hide/show-the-whole-section toggle.
- A second, distinct control on both the "Aktívne" and "Hotové" banners: an icon button that bulk-collapses or bulk-expands every category's *items* within that section only. Category headings are never hidden by this control — only by the banner's own hide/show toggle.
- The two controls per banner are independent and compose freely with each other and with each category's own per-category chevron.

Out of scope:

- Persisting any collapse/expand state across reload or between sessions (unchanged from PR #110 — everything still starts fully expanded on mount).
- Any change to `ListOfItems`'s props or its consumers (`ListDetailsPage`).
- A "collapse all" control at the per-category level (categories already collapse individually via their existing chevron).

## Design

### 1. State

Replace the single `doneSectionOpen` boolean with a small map covering both sections, and keep `closedCategories` as-is:

```js
const [closedCategories, setClosedCategories] = useState(() => new Set());
const [openSections, setOpenSections] = useState({ active: true, done: true });
```

`openSections[sectionKey]` governs whether that section's banner-and-below is rendered at all (the existing "hide whole section" behavior, now available for both sections). `closedCategories` keeps its existing meaning and key shape (`` `${sectionKey}:${categoryName}` ``) and is untouched by `openSections` — a category's collapsed/expanded state survives its section being hidden and shown again.

```js
const toggleSection = (sectionKey) =>
  setOpenSections((prev) => ({ ...prev, [sectionKey]: !prev[sectionKey] }));

const toggleAllInSection = (sectionKey, categoryNames) =>
  setClosedCategories((prev) => {
    const keys = categoryNames.map((name) => `${sectionKey}:${name}`);
    const allClosed = keys.every((key) => prev.has(key));
    const next = new Set(prev);
    keys.forEach((key) => (allClosed ? next.delete(key) : next.add(key)));
    return next;
  });
```

`toggleAllInSection` collapses all categories in the section unless every one of them is already collapsed, in which case it expands all — a standard collapse-all/expand-all toggle, not a per-category flip.

### 2. Shared `SectionToggleButton`

`DoneHeading` is renamed/generalized to `SectionToggleButton`, taking an `$accent` prop (`"fresh"` or `"ink"`) instead of hardcoding the green done colors, so the same component serves both banners:

```jsx
const SectionToggleButton = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  width: 100%;
  margin-top: 4px;
  padding: 4px 4px 4px 12px;
  font-size: 0.8rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  background: ${(props) => props.theme.colors[`${props.$accent}Tint`]};
  border-top: 1px solid ${(props) => props.theme.colors[props.$accent]};
  color: ${(props) => props.theme.colors[props.$accent]};
`;

const SectionLabelButton = styled.button`
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 1;
  background: none;
  border: none;
  padding: 6px 0;
  cursor: pointer;
  font: inherit;
  text-align: left;
  color: inherit;

  svg {
    width: 14px;
    height: 14px;
    flex-shrink: 0;
    transform: rotate(${(props) => (props.$open ? "90deg" : "0deg")});
    transition: transform 0.15s ease;
  }
`;
```

The outer `SectionToggleButton` is now a plain row (`div`), not itself a button, because it hosts two independently clickable children: `SectionLabelButton` (chevron + `${label} (${count})`, click = `toggleSection`) and the new bulk-collapse `IconButton` (click = `toggleAllInSection`).

Active section's banner uses `$accent="ink"`; DONE keeps `$accent="fresh"`. Both colors already exist per-scheme in `theme.js` (`ink`/`inkTint`, `fresh`/`freshTint`), so no new tokens are needed.

### 3. New `CollapseAllIcon`

Added to `icons.jsx`, a double-chevron (two stacked `ChevronIcon`-style paths) using the same rotate-on-`$open` convention as `ChevronIcon`, so it visually reads as "the multi-item version" of the existing chevron:

```jsx
export function CollapseAllIcon(props) {
  return (
    <svg {...base} {...props}>
      <path d="M7 3l6 5-6 5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M7 9l6 5-6 5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
```

### 4. Wiring in `getContentComponents`

```jsx
const renderSectionBanner = (sectionKey, accent, label, groups, allItemsCount) => {
  const isOpen = openSections[sectionKey];
  const categoryNames = groups.map((g) => g.categoryName);
  const allCollapsed = categoryNames.every((name) =>
    closedCategories.has(`${sectionKey}:${name}`),
  );
  return (
    <SectionToggleButton $accent={accent}>
      <SectionLabelButton
        type="button"
        $open={isOpen}
        onClick={() => toggleSection(sectionKey)}
        aria-expanded={isOpen}
      >
        <ChevronIcon />
        {`${label} (${allItemsCount})`}
      </SectionLabelButton>
      <IconButton
        icon={CollapseAllIcon}
        altName={t(allCollapsed ? "item.expandAllCategories" : "item.collapseAllCategories")}
        clicked={() => toggleAllInSection(sectionKey, categoryNames)}
      />
    </SectionToggleButton>
  );
};
```

Called as:

```jsx
{activeGroups.length > 0 &&
  renderSectionBanner("active", "ink", t("item.activeHeading"), activeGroups, Object.keys(activeItems).length)}
{openSections.active && renderGroups(activeGroups, "active")}

{doneGroups.length > 0 && (
  <>
    {renderSectionBanner("done", "fresh", t("item.doneHeading"), doneGroups, Object.keys(doneItems).length)}
    {openSections.done && renderGroups(doneGroups, "done")}
  </>
)}
```

`triggerRow` stays above the active banner, unaffected by `openSections.active`.

`renderGroups` itself is unchanged from PR #110 — it already renders every category heading unconditionally and gates only the items on `closedCategories`, which is exactly the behavior the new bulk-collapse control needs.

### 5. i18n

New keys in `src/locales/sk.json` / `en.json`:

- `item.activeHeading`: `"Aktívne"` / `"Active"`
- `item.collapseAllCategories`: `"zbaliť všetky kategórie"` / `"collapse all categories"`
- `item.expandAllCategories`: `"rozbaliť všetky kategórie"` / `"expand all categories"`

### 6. Testing

Extend `ListOfItems.test.jsx`:

- "Aktívne (N)" banner renders when there are active items, with the correct count.
- Clicking the "Aktívne (N)" label hides the whole active section (headers and items); clicking again restores it — mirrors the existing DONE test for this behavior.
- Clicking the new bulk-collapse icon on the active banner hides every active category's items while every active category heading stays visible; clicking again (now "expand all") restores all items.
- Same two behaviors (label = hide whole section, icon = bulk-collapse items only) asserted for the DONE banner. The pre-existing test that expects category headings to disappear when "Hotové" is clicked is unaffected — the label click's hide-whole-section behavior is unchanged, so that test still passes as-is.
- Bulk-collapse-all treats a mixed state (some categories open, some closed) as "collapse all" first, not as a per-category flip.
- The bulk-collapse icon's accessible name flips between "collapse all" / "expand all" as state changes.
- Individually collapsing one category via its own chevron, then using the section's bulk-collapse icon, and then re-expanding that one category individually, all behave independently and don't clobber each other's state.
