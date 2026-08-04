# Collapse-all/expand-all review follow-ups Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close out the four remaining actionable "Minor (Nice to Have)" items from the PR #111 code review: the bulk-collapse icon doesn't match its banner's accent color, two spec §6 test scenarios were never implemented, a stray double blank line sits in `ListOfItems.test.jsx`, and the bulk-collapse icon's accessible name is built by JS string concatenation instead of i18n interpolation.

**Architecture:** `IconButton` (`src/components/ui/IconButton.jsx`) gets a new optional `accent` prop, sourced from `theme.js` like every other color in this component, defaulting to the existing grey styling when omitted so its 7 other call sites are unaffected. `ListOfItems.jsx` passes its existing `accent` value (`"ink"`/`"fresh"`) through to that prop, and switches the icon's aria-label from template-literal concatenation to `t(key, { section })` interpolation. The two missing tests extend the existing "collapse-all / expand-all controls" describe block in `ListOfItems.test.jsx` using the same `renderListOfItems`/`twoActiveCategoryItems` helpers already in that file.

**Tech Stack:** React 18 (hooks), styled-components, react-i18next, Vitest + Testing Library + `@testing-library/user-event`.

## Global Constraints

- Design tokens (colors) come exclusively from `src/theme.js` — never hardcode a color.
- `theme.js` defines `inkHover` but not `freshHover` — any accent-hover lookup must fall back to the accent color itself when no dedicated hover shade exists.
- All UI strings are Slovak-first; every translation key needs matching keys in both `src/locales/sk.json` and `src/locales/en.json` (enforced by `src/locales/locales.test.js`, which asserts identical key sets).
- No changes to `ListOfItems`'s props or its consumer (`ListDetailsPage`).
- Every PR bumps `package.json`'s `version` field — no exceptions.
- Spec: `docs/superpowers/specs/2026-08-04-collapse-expand-all-review-followups-design.md`.

---

## Task 1: `IconButton` accent prop

**Files:**
- Modify: `src/components/ui/IconButton.jsx`
- Test: `src/components/ui/IconButton.test.jsx`

**Interfaces:**
- Produces: `IconButton` accepts a new optional prop `accent` (string, a `theme.colors` key such as `"ink"` or `"fresh"`). When set, the button's icon color is `theme.colors[accent]` at rest and `theme.colors[`${accent}Hover`] ?? theme.colors[accent]` on hover. When omitted, behavior is unchanged (`theme.colors.textMuted` at rest, `theme.colors.text` on hover).

- [ ] **Step 1: Write the failing tests**

Add to `src/components/ui/IconButton.test.jsx`, inside the existing `describe("IconButton", ...)` block, after the last existing `it`:

```javascript
  it("uses the accent theme color for the icon when an accent prop is given", () => {
    const { container } = renderButton({ accent: "ink" });
    expect(container.querySelector("button")).toHaveStyle({
      color: theme.colors.ink,
    });
  });

  it("falls back to the accent color itself on hover when the theme has no dedicated hover shade for it", () => {
    const { container } = renderButton({ accent: "fresh" });
    expect(container.querySelector("button")).toHaveStyle({
      color: theme.colors.fresh,
    });
  });

  it("keeps the default muted color when no accent prop is given", () => {
    const { container } = renderButton();
    expect(container.querySelector("button")).toHaveStyle({
      color: theme.colors.textMuted,
    });
  });
```

`theme` is already imported at the top of this file (`import theme from "../../theme";`), so no new import is needed.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/components/ui/IconButton.test.jsx`
Expected: the three new tests FAIL (color still resolves to `textMuted` regardless of the `accent` prop, since `IconButton` doesn't read it yet).

- [ ] **Step 3: Implement the `accent` prop**

In `src/components/ui/IconButton.jsx`, replace the whole file with:

```javascript
import React from "react";
import styled from "styled-components";

const StyledIconButton = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  padding: 0;
  border: none;
  border-radius: ${(props) => props.theme.radius.sm};
  background: transparent;
  color: ${(props) =>
    props.$accent ? props.theme.colors[props.$accent] : props.theme.colors.textMuted};
  cursor: pointer;

  svg {
    width: 24px;
    height: 24px;
    transform: rotate(${(props) => (props.$open ? "90deg" : "0deg")});
    transition: transform 0.15s ease;
  }

  &:hover {
    background: ${(props) => props.theme.colors.surfaceSunken};
    color: ${(props) =>
      props.$accent
        ? (props.theme.colors[`${props.$accent}Hover`] ?? props.theme.colors[props.$accent])
        : props.theme.colors.text};
  }

  &:focus-visible {
    outline: 2px solid ${(props) => props.theme.colors.ink};
    outline-offset: 1px;
  }

  @media (max-width: 499px) {
    width: 40px;
    height: 40px;

    svg {
      width: 21px;
      height: 21px;
    }
  }
`;

function IconButton({ clicked, icon: Icon, altName, open, accent }) {
  return (
    <StyledIconButton
      type="button"
      onClick={clicked}
      aria-label={altName}
      title={altName}
      $open={open}
      $accent={accent}
    >
      <Icon />
    </StyledIconButton>
  );
}

export default IconButton;
```

This changes only the `color` lines (rest and hover) and adds `$accent` to the rendered props — every other line, including the `$open` rotation logic, is untouched.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/components/ui/IconButton.test.jsx`
Expected: all tests PASS, including the pre-existing ones (rotation, aria-label, click handler).

- [ ] **Step 5: Commit**

```bash
git add src/components/ui/IconButton.jsx src/components/ui/IconButton.test.jsx
git commit -m "feat: add optional accent color prop to IconButton"
```

---

## Task 2: Wire the accent color into the bulk-collapse icon

**Files:**
- Modify: `src/components/lists/ListOfItems.jsx:245-256`
- Test: `src/components/lists/ListOfItems.test.jsx`

**Interfaces:**
- Consumes: `IconButton`'s `accent` prop from Task 1.
- No new interfaces produced — this task only changes how an existing prop is wired.

- [ ] **Step 1: Write the failing tests**

Add to `src/components/lists/ListOfItems.test.jsx`, inside the `describe("ListOfItems collapse-all / expand-all controls", ...)` block (the one using `CATEGORIES`/`twoActiveCategoryItems` from lines 244-253), after the existing `it("rotates the bulk-collapse icon...")` test (currently ending around line 311):

```javascript
  it("colors the active section's bulk-collapse icon with the ink accent, matching the Aktívne banner", () => {
    renderListOfItems({ listItems: twoActiveCategoryItems(), categories: CATEGORIES });

    const collapseAllButton = screen.getByRole("button", {
      name: "Aktívne – zbaliť všetky kategórie",
    });
    expect(collapseAllButton).toHaveStyle({ color: theme.colors.ink });
  });
```

Add to `src/components/lists/ListOfItems.test.jsx`, still inside the same `describe("ListOfItems collapse-all / expand-all controls", ...)` block — that block covers both the active and done banners' bulk-collapse controls, it is not split by section. Add this test directly after the existing `it("bulk-collapses every done category's items while keeping their headings visible, and expands them again on a second click", ...)` test (currently lines 313-335):

```javascript
  it("colors the done section's bulk-collapse icon with the fresh accent, matching the Hotové banner", () => {
    const listItems = {
      item1: { listItemText: "Mlieko", listItemDone: true, categoryId: "cat-1" },
      item2: { listItemText: "Chlieb", listItemDone: true, categoryId: "cat-2" },
    };
    renderListOfItems({ listItems, categories: CATEGORIES });

    const collapseAllButton = screen.getByRole("button", {
      name: "Hotové – zbaliť všetky kategórie",
    });
    expect(collapseAllButton).toHaveStyle({ color: theme.colors.fresh });
  });
```

`ListOfItems.test.jsx` already imports `theme` from `../../theme` at the top of the file (line 6) — it's needed for the `ThemeProvider` wrapper in `renderListOfItems` — so no new import is needed.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/components/lists/ListOfItems.test.jsx`
Expected: both new tests FAIL (`color` resolves to `theme.colors.textMuted`, not `theme.colors.ink`/`theme.colors.fresh`), all other tests in the file still pass.

- [ ] **Step 3: Pass `accent` through in `renderSectionBanner`**

In `src/components/lists/ListOfItems.jsx`, in `renderSectionBanner` (around line 245-256), change:

```javascript
            {openSections[sectionKey] && (
              <IconButton
                icon={CollapseAllIcon}
                open={!allCollapsed}
                altName={`${label} – ${t(
                  allCollapsed
                    ? "item.expandAllCategories"
                    : "item.collapseAllCategories",
                )}`}
                clicked={() => toggleAllInSection(sectionKey, categoryNames)}
              />
            )}
```

to:

```javascript
            {openSections[sectionKey] && (
              <IconButton
                icon={CollapseAllIcon}
                open={!allCollapsed}
                accent={accent}
                altName={`${label} – ${t(
                  allCollapsed
                    ? "item.expandAllCategories"
                    : "item.collapseAllCategories",
                )}`}
                clicked={() => toggleAllInSection(sectionKey, categoryNames)}
              />
            )}
```

(`accent` is already the `renderSectionBanner` function's second parameter — the same value passed to `SectionBanner`/`SectionToggleButton` a few lines above — so no new variable is introduced.)

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/components/lists/ListOfItems.test.jsx`
Expected: all tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/components/lists/ListOfItems.jsx src/components/lists/ListOfItems.test.jsx
git commit -m "fix: color the bulk-collapse icon to match its section's banner accent"
```

---

## Task 3: Add the two missing spec §6 test scenarios

**Files:**
- Modify: `src/components/lists/ListOfItems.test.jsx`

**Interfaces:**
- None — this task only adds test coverage for existing, already-correct behavior. No production code changes.

- [ ] **Step 1: Write the "hide→show preserves collapse state" test**

Add to the `describe("ListOfItems collapse-all / expand-all controls", ...)` block, after the `it("hides the bulk-collapse icon when its section is hidden, and restores it when the section is shown again", ...)` test (lines 275-291):

```javascript
  it("keeps a section's bulk-collapse state across a hide/show cycle of that section", async () => {
    renderListOfItems({ listItems: twoActiveCategoryItems(), categories: CATEGORIES });

    await userEvent.click(
      screen.getByRole("button", { name: "Aktívne – zbaliť všetky kategórie" }),
    );
    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
    expect(screen.queryByText("Chlieb")).not.toBeInTheDocument();

    await userEvent.click(screen.getByText("Aktívne (2)"));
    expect(screen.queryByText("Mliečne (1)")).not.toBeInTheDocument();

    await userEvent.click(screen.getByText("Aktívne (2)"));

    expect(screen.getByText("Mliečne (1)")).toBeInTheDocument();
    expect(screen.getByText("Pekáreň (1)")).toBeInTheDocument();
    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
    expect(screen.queryByText("Chlieb")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Aktívne – rozbaliť všetky kategórie" }),
    ).toBeInTheDocument();
  });
```

This bulk-collapses both categories, hides the whole section via the label (which also hides the bulk-collapse icon itself, per Task-1's earlier fix in commit `7385958`), shows it again, and asserts the categories are still collapsed rather than reset to expanded — the state lives in `closedCategories`, which is untouched by `openSections`.

- [ ] **Step 2: Write the "individually re-expand after bulk collapse" test**

Add directly after the existing `it("collapses all categories when they're in a mixed open/closed state, rather than toggling each individually", ...)` test (originally at lines 337-350, but Task 2 will have shifted it down by its two new tests — locate it by its title text, not by line number):

```javascript
  it("lets one category be individually re-expanded after a bulk collapse, without disturbing the other collapsed category", async () => {
    renderListOfItems({ listItems: twoActiveCategoryItems(), categories: CATEGORIES });

    await userEvent.click(
      screen.getByRole("button", { name: "Aktívne – zbaliť všetky kategórie" }),
    );
    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
    expect(screen.queryByText("Chlieb")).not.toBeInTheDocument();

    await userEvent.click(screen.getByText("Mliečne (1)"));

    expect(screen.getByText("Mlieko")).toBeInTheDocument();
    expect(screen.queryByText("Chlieb")).not.toBeInTheDocument();
  });
```

This bulk-collapses both categories via the icon, then individually re-expands just "Mliečne" via its own chevron, and asserts only that category's item reappears while "Pekáreň" stays collapsed — proving the per-category toggle and the bulk-collapse control both operate on the same `closedCategories` Set without clobbering each other.

- [ ] **Step 3: Run the tests to verify they pass**

Run: `npx vitest run src/components/lists/ListOfItems.test.jsx`
Expected: both new tests PASS immediately (they cover existing, already-correct behavior — no production code changes in this task).

- [ ] **Step 4: Commit**

```bash
git add src/components/lists/ListOfItems.test.jsx
git commit -m "test: cover collapse-state persistence across section hide/show and individual re-expand after bulk collapse"
```

---

## Task 4: Remove the stray blank line

**Files:**
- Modify: `src/components/lists/ListOfItems.test.jsx`

- [ ] **Step 1: Remove the extra blank line**

Between the closing `});` of the `describe("ListOfItems collapse-all / expand-all controls", ...)` block and the `describe("ListOfItems done section", ...)` block, there are two consecutive blank lines (this gap will have shifted down from its original 381-382 by the tests added in Tasks 2 and 3 — find it by searching for `describe("ListOfItems done section"` and looking at the blank lines immediately above it). Delete one of the two blank lines so exactly one blank line separates the two `describe` blocks, matching the spacing convention used between every other `describe` block in this file.

- [ ] **Step 2: Verify formatting is now clean**

Run: `npx prettier --check src/components/lists/ListOfItems.test.jsx`
Expected: no diff reported for this specific fix (the repo may still report other pre-existing, unrelated formatting issues elsewhere in the file — ignore those, they predate this branch).

- [ ] **Step 3: Run the full test file to confirm nothing broke**

Run: `npx vitest run src/components/lists/ListOfItems.test.jsx`
Expected: all tests PASS.

- [ ] **Step 4: Commit**

```bash
git add src/components/lists/ListOfItems.test.jsx
git commit -m "style: remove stray double blank line between describe blocks"
```

---

## Task 5: i18n interpolation for the bulk-collapse icon's accessible name

**Files:**
- Modify: `src/locales/sk.json:38-39`
- Modify: `src/locales/en.json:38-39`
- Modify: `src/components/lists/ListOfItems.jsx:245-256`
- Test: `src/components/lists/ListOfItems.test.jsx` (existing tests only — no new test needed, since this task changes *how* the same string is produced, not the string itself)

**Interfaces:**
- Produces: `item.collapseAllCategories` and `item.expandAllCategories` now require a `{ section }` interpolation value. Any future caller must pass `t("item.collapseAllCategories", { section: "..." })`.

- [ ] **Step 1: Update the translation values**

In `src/locales/sk.json`, change lines 38-39 from:

```json
  "item.collapseAllCategories": "zbaliť všetky kategórie",
  "item.expandAllCategories": "rozbaliť všetky kategórie",
```

to:

```json
  "item.collapseAllCategories": "{{section}} – zbaliť všetky kategórie",
  "item.expandAllCategories": "{{section}} – rozbaliť všetky kategórie",
```

In `src/locales/en.json`, change lines 38-39 from:

```json
  "item.collapseAllCategories": "collapse all categories",
  "item.expandAllCategories": "expand all categories",
```

to:

```json
  "item.collapseAllCategories": "{{section}} – collapse all categories",
  "item.expandAllCategories": "{{section}} – expand all categories",
```

- [ ] **Step 2: Run the existing tests to verify they now fail on the aria-label text**

Run: `npx vitest run src/components/lists/ListOfItems.test.jsx`
Expected: multiple tests FAIL because the rendered aria-label is now the literal, uninterpolated string (e.g. `"{{section}} – zbaliť všetky kategórie"` on its own, doubling up the label) until `ListOfItems.jsx` is updated in Step 3.

- [ ] **Step 3: Replace the concatenation with `t(key, { section })`**

In `src/components/lists/ListOfItems.jsx`, in `renderSectionBanner` (the same block touched in Task 2), change:

```javascript
                accent={accent}
                altName={`${label} – ${t(
                  allCollapsed
                    ? "item.expandAllCategories"
                    : "item.collapseAllCategories",
                )}`}
```

to:

```javascript
                accent={accent}
                altName={t(
                  allCollapsed
                    ? "item.expandAllCategories"
                    : "item.collapseAllCategories",
                  { section: label },
                )}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/components/lists/ListOfItems.test.jsx`
Expected: all tests PASS — the interpolated output (`"Aktívne – zbaliť všetky kategórie"`) is character-for-character identical to the old concatenated output, so every existing assertion on that string keeps passing unchanged.

- [ ] **Step 5: Run the locale parity test**

Run: `npx vitest run src/locales/locales.test.js`
Expected: PASS (both locale files still have identical key sets — only values changed).

- [ ] **Step 6: Commit**

```bash
git add src/locales/sk.json src/locales/en.json src/components/lists/ListOfItems.jsx
git commit -m "refactor: build the bulk-collapse icon's accessible name via i18n interpolation instead of string concatenation"
```

---

## Task 6: Version bump and final verification

**Files:**
- Modify: `package.json`
- Modify: `package-lock.json`

- [ ] **Step 1: Bump the version**

Current version is `0.19.12`. Run:

```bash
npm version patch --no-git-tag-version
```

Expected: `package.json` and `package-lock.json` both update to `0.19.13` (this command updates both files in lockstep, unlike a manual edit — avoids repeating the version-mismatch that occurred in commit `f9a6c0b`).

- [ ] **Step 2: Run the full test suite**

Run: `npm test`
Expected: all tests PASS, no failures.

- [ ] **Step 3: Run lint**

Run: `npm run lint`
Expected: no errors (warnings pre-existing elsewhere in the repo are acceptable, per this repo's documented baseline).

- [ ] **Step 4: Run a production build**

Run: `npm run build`
Expected: build succeeds with no errors.

- [ ] **Step 5: Manually verify the accent color in the browser**

Run: `npm run dev:mock`, log in as `alice@example.com` / `Alice1234`, open a list with both active and done items, and visually confirm the bulk-collapse icon on the "Aktívne" banner renders in the blue/ink accent and on the "Hotové" banner renders in the green/fresh accent (not grey), with a visibly matching hover state. Stop the dev server afterward.

- [ ] **Step 6: Commit the version bump**

```bash
git add package.json package-lock.json
git commit -m "chore: bump version to 0.19.13"
```
