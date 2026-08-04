# Collapse-all/expand-all review follow-ups

Date: 2026-08-04

## Context

[2026-08-04-collapse-expand-all-design.md](2026-08-04-collapse-expand-all-design.md) (issue [#106](https://github.com/miroberes/conakupitV2/issues/106), PR [#111](https://github.com/miroberes/conakupitV2/pull/111)) added the "Aktívne"/"Hotové" banners and their bulk-collapse icon controls. Code review on that PR surfaced a "Minor (Nice to Have)" list; two items were already fixed directly (icon rotation + hiding the control when its section is hidden, in commit `7385958`). This spec covers the remaining four:

1. The bulk-collapse icon is grey (`IconButton`'s hardcoded `textMuted`) on both the blue "Aktívne" tint and the green "Hotové" tint, instead of matching the banner's accent color.
2. Spec §6 names two test scenarios that were never implemented: collapse state surviving a section hide→show cycle, and the third step of the independence scenario (individually re-expanding one category after a bulk collapse).
3. A stray double blank line in `ListOfItems.test.jsx` between two `describe` blocks.
4. The bulk-collapse icon's accessible name is built by JS template-literal concatenation (`` `${label} – ${t(...)}` ``) instead of i18n interpolation.

## Scope

In scope: the four items above, each independently fixable, no behavior change to the feature itself.

Out of scope: everything else in the review's "Minor" list, which the review itself marked as no-action-needed (naming divergence is deliberate; the add-item-while-hidden behavior is "arguably correct"; the package-lock churn is already resolved as a side effect of the version bump in `7385958`, which brought `package.json` and `package-lock.json` to the same `0.19.12`).

## Design

### 1. Icon accent color

Add an optional `accent` prop to `IconButton` (`src/components/ui/IconButton.jsx`). When provided, it's a theme color key (e.g. `"ink"`, `"fresh"`) and the icon color comes from `theme.colors[accent]` at rest. `theme.js` only defines an `inkHover` shade (no `freshHover`), so the hover color falls back to the accent itself when no dedicated hover shade exists: `theme.colors[`${accent}Hover`] ?? theme.colors[accent]`. The hover background stays `theme.colors.surfaceSunken` (unchanged) — only the icon color, not the background, needs to track the accent to fix the review's "third color" complaint. When `accent` is omitted, behavior is byte-for-byte unchanged — the other 7 `IconButton` call sites (delete/edit buttons in modals, list rows, etc.) pass no `accent` and keep their current grey styling.

`ListOfItems.jsx`'s `renderSectionBanner` already receives an `accent` value ("ink" for active, "fresh" for done — the same key passed to `SectionBanner`/`SectionToggleButton`). Pass that same value through to the `IconButton` as `accent={accent}`.

### 2. Missing spec §6 tests

Add two tests to the "ListOfItems collapse-all / expand-all controls" describe block in `ListOfItems.test.jsx`:

- **Hide→show preserves collapse state**: bulk-collapse the active section's categories via the icon, hide the whole section by clicking the "Aktívne (N)" label, show it again with a second click, and assert the categories are still bulk-collapsed (headings visible, items still hidden) rather than reset to expanded.
- **Independence step 3**: extend the existing "collapses all categories when they're in a mixed open/closed state" test with a third step — after the bulk-collapse, individually re-expand one category via its own chevron, and assert only that category's items reappear while the other category (still under the bulk-collapse) stays hidden.

### 3. Stray blank line

Remove the extra blank line between the "ListOfItems collapse-all / expand-all controls" and "ListOfItems done section" describe blocks in `ListOfItems.test.jsx`.

### 4. i18n accessible name

Change the values of `item.collapseAllCategories` and `item.expandAllCategories` in `src/locales/sk.json` and `src/locales/en.json` to include the section name via interpolation, matching the existing `t(key, { name })` pattern used elsewhere in the codebase (e.g. `list.duplicateName`):

- sk: `"{{section}} – zbaliť všetky kategórie"` / `"{{section}} – rozbaliť všetky kategórie"`
- en: `"{{section}} – collapse all categories"` / `"{{section}} – expand all categories"`

In `ListOfItems.jsx`, replace the template-literal concatenation with `t(allCollapsed ? "item.expandAllCategories" : "item.collapseAllCategories", { section: label })`. No other call site uses these two keys, so the value change is safe.

## Testing

- New unit tests for items 1 and 2 above (`IconButton.test.jsx` for the accent prop, `ListOfItems.test.jsx` for the two missing scenarios).
- Existing `ListOfItems.test.jsx` assertions that check the aria-label string (e.g. `"Aktívne – zbaliť všetky kategórie"`) continue to pass unchanged, since the interpolated output is identical to the current concatenated output.
- `npm run lint` and `npm test` must pass; `npm run format` should produce no diff on the touched files.

## Out of scope follow-ups

None — this closes out the review's remaining actionable items.
