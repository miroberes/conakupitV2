# Collapse-all / expand-all controls Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an "Aktívne" banner for the active section (mirroring the existing "Hotové" DONE banner), and give both banners a second, independent bulk collapse-all/expand-all control that toggles every category's items in that section while keeping category headings visible.

**Architecture:** All changes live in `src/components/lists/ListOfItems.jsx`. Replace the single `doneSectionOpen` boolean with an `openSections` map covering both sections (drives each banner's existing full-hide-the-whole-section click). Add a `toggleAllInSection` helper that bulk-flips entries in the existing `closedCategories` Set (drives the new per-category bulk collapse, independent of `openSections`). Split the DONE banner's styled component into an outer row (`SectionBanner`) holding two independent children: the existing label/chevron button (`SectionToggleButton`) and a new `IconButton` for the bulk action.

**Tech Stack:** React 18 (hooks), styled-components, react-i18next, Vitest + Testing Library + `@testing-library/user-event`.

## Global Constraints

- All UI strings are Slovak-first; every new user-facing string needs matching keys in both `src/locales/sk.json` and `src/locales/en.json` (enforced by `src/locales/locales.test.js`, which asserts identical key sets).
- Design tokens (colors) come exclusively from `src/theme.js` — never hardcode a color. Use `props.theme.colors.ink` / `props.theme.colors.inkTint` for the active accent and `props.theme.colors.fresh` / `props.theme.colors.freshTint` for the done accent (both already defined per light/dark scheme).
- No persistence of any collapse/expand state (not localStorage, not Firestore) — state is local to `ListOfItems` and resets to fully-expanded on every mount, unchanged from the existing behavior.
- No changes to `ListOfItems`'s props or its consumer (`ListDetailsPage`).
- Every PR bumps `package.json`'s `version` field (see Task 4) — no exceptions.
- Spec: `docs/superpowers/specs/2026-08-04-collapse-expand-all-design.md`.

---

## Task 1: Add the `CollapseAllIcon` and new translation keys

**Files:**
- Modify: `src/components/ui/icons.jsx`
- Modify: `src/locales/sk.json:36`
- Modify: `src/locales/en.json:36`
- Test: `src/locales/locales.test.js` (existing test, no changes needed — it already asserts key parity)

**Interfaces:**
- Produces: `CollapseAllIcon` (React component, same call signature as every other icon in `icons.jsx`: `(props) => <svg ...>`), importable as `import { CollapseAllIcon } from "../ui/icons"`.
- Produces: translation keys `item.activeHeading`, `item.collapseAllCategories`, `item.expandAllCategories` in both locale files.

- [ ] **Step 1: Add the key to `sk.json` only, and confirm the parity test catches the mismatch**

Edit `src/locales/sk.json`, immediately after line 36 (`"item.doneHeading": "Hotové",`), insert:

```json
  "item.activeHeading": "Aktívne",
```

- [ ] **Step 2: Run the locale test and verify it fails**

Run: `npx vitest run src/locales/locales.test.js`
Expected: FAIL — `en` and `sk` key sets differ (`sk` has `item.activeHeading`, `en` doesn't).

- [ ] **Step 3: Add the matching key to `en.json`, plus the two collapse-all/expand-all keys to both files**

Edit `src/locales/en.json`, immediately after line 36 (`"item.doneHeading": "Done",`), insert:

```json
  "item.activeHeading": "Active",
```

Then, in **both** `src/locales/sk.json` and `src/locales/en.json`, immediately after the `item.activeHeading` line just added, insert:

`sk.json`:
```json
  "item.collapseAllCategories": "zbaliť všetky kategórie",
  "item.expandAllCategories": "rozbaliť všetky kategórie",
```

`en.json`:
```json
  "item.collapseAllCategories": "collapse all categories",
  "item.expandAllCategories": "expand all categories",
```

- [ ] **Step 4: Run the locale test and verify it passes**

Run: `npx vitest run src/locales/locales.test.js`
Expected: PASS

- [ ] **Step 5: Add the `CollapseAllIcon` component**

Edit `src/components/ui/icons.jsx`. Immediately after the `ChevronIcon` function (after line 130, before `export function CatalogIcon`), insert:

```jsx
export function CollapseAllIcon(props) {
  return (
    <svg {...base} {...props}>
      <path
        d="M7 3l6 5-6 5"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M7 9l6 5-6 5"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
```

This mirrors `ChevronIcon`'s exact stroke style, doubled, so it reads as "the multi-item version" of the existing chevron. It's exercised indirectly by the tests in Task 3 (rendered inside an `IconButton`); no standalone icon test exists elsewhere in this codebase (see `src/components/ui/IconButton.test.jsx` for the pattern — icons are tested through the components that use them).

- [ ] **Step 6: Run the full test suite and lint to confirm nothing broke**

Run: `npm test && npm run lint`
Expected: All PASS.

- [ ] **Step 7: Commit**

```bash
git add src/components/ui/icons.jsx src/locales/sk.json src/locales/en.json
git commit -m "$(cat <<'EOF'
feat: add CollapseAllIcon and translation keys for section collapse-all controls

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01QKhrhWqSrvDL6iKSRtW86j
EOF
)"
```

---

## Task 2: Add the "Aktívne" banner (full-hide toggle, mirroring "Hotové")

**Files:**
- Modify: `src/components/lists/ListOfItems.jsx`
- Test: `src/components/lists/ListOfItems.test.jsx`

**Interfaces:**
- Consumes: `t("item.activeHeading")` (from Task 1); existing `groupListItemsByCategory`, `ChevronIcon`, `IconButton` imports; existing `closedCategories`/`toggleCategory`/`renderGroups` (unchanged).
- Produces: `openSections` state (`{ active: boolean, done: boolean }`), replacing `doneSectionOpen`/`setDoneSectionOpen`. `toggleSection(sectionKey: "active" | "done")`. `SectionToggleButton` styled component (replaces `DoneHeading`), taking `$accent: "ink" | "fresh"` and `$open: boolean` props. `renderSectionBanner(sectionKey, accent, label, itemCount)` — returns the clickable banner JSX. These names are reused and extended by Task 3.

- [ ] **Step 1: Write the failing tests**

Add this new `describe` block to `src/components/lists/ListOfItems.test.jsx`, immediately after the closing `});` of the `"ListOfItems category collapse"` block (after line 196, before `describe("ListOfItems done section"...)`:

```js
describe("ListOfItems active section banner", () => {
  const CATEGORIES = [
    { id: "cat-1", name: "Mliečne", createdBy: "test-uid", isSystem: false },
    { id: "cat-2", name: "Pekáreň", createdBy: "test-uid", isSystem: false },
  ];

  it("renders the Aktívne banner with the active item count", () => {
    const listItems = {
      item1: { listItemText: "Mlieko", listItemDone: false, categoryId: "cat-1" },
      item2: { listItemText: "Chlieb", listItemDone: false, categoryId: "cat-2" },
    };

    renderListOfItems({ listItems, categories: CATEGORIES });

    expect(screen.getByText("Aktívne (2)")).toBeInTheDocument();
  });

  it("hides the Aktívne banner when there are no active items", () => {
    const listItems = {
      item1: { listItemText: "Mlieko", listItemDone: true, categoryId: "cat-1" },
    };

    renderListOfItems({ listItems, categories: CATEGORIES });

    expect(screen.queryByText(/^Aktívne/)).not.toBeInTheDocument();
  });

  it("hides the whole active section, including category headings, when the Aktívne banner is clicked, and restores it on a second click", async () => {
    const listItems = {
      item1: { listItemText: "Mlieko", listItemDone: false, categoryId: "cat-1" },
    };

    renderListOfItems({ listItems, categories: CATEGORIES });

    expect(screen.getByText("Mlieko")).toBeInTheDocument();

    await userEvent.click(screen.getByText("Aktívne (1)"));
    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
    expect(screen.queryByText("Mliečne (1)")).not.toBeInTheDocument();

    await userEvent.click(screen.getByText("Aktívne (1)"));
    expect(screen.getByText("Mlieko")).toBeInTheDocument();
    expect(screen.getByText("Mliečne (1)")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run the test file and verify the new tests fail**

Run: `npx vitest run src/components/lists/ListOfItems.test.jsx`
Expected: FAIL — no element with text "Aktívne (2)" etc. (the other, pre-existing tests in this file should still pass).

- [ ] **Step 3: Replace `DoneHeading` with `SectionToggleButton` in `ListOfItems.jsx`**

Replace the `DoneHeading` styled component (lines 58-84):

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
  background: ${(props) => props.theme.colors.freshTint};
  border: none;
  border-top: 1px solid ${(props) => props.theme.colors.fresh};
  cursor: pointer;
  font: inherit;
  text-align: left;
  color: ${(props) => props.theme.colors.fresh};

  svg {
    width: 14px;
    height: 14px;
    flex-shrink: 0;
    transform: rotate(${(props) => (props.$open ? "90deg" : "0deg")});
    transition: transform 0.15s ease;
  }
`;
```

with:

```jsx
const SectionToggleButton = styled.button`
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
  background: ${(props) => props.theme.colors[`${props.$accent}Tint`]};
  border: none;
  border-top: 1px solid ${(props) => props.theme.colors[props.$accent]};
  cursor: pointer;
  font: inherit;
  text-align: left;
  color: ${(props) => props.theme.colors[props.$accent]};

  svg {
    width: 14px;
    height: 14px;
    flex-shrink: 0;
    transform: rotate(${(props) => (props.$open ? "90deg" : "0deg")});
    transition: transform 0.15s ease;
  }
`;
```

- [ ] **Step 4: Replace the `doneSectionOpen` state with `openSections`**

Replace (line 111):

```jsx
  const [doneSectionOpen, setDoneSectionOpen] = useState(true);
```

with:

```jsx
  const [openSections, setOpenSections] = useState({ active: true, done: true });

  const toggleSection = (sectionKey) =>
    setOpenSections((prev) => ({ ...prev, [sectionKey]: !prev[sectionKey] }));
```

- [ ] **Step 5: Add `renderSectionBanner` and wire up both banners**

Inside `getContentComponents`, immediately after the `renderGroups` function definition (after line 203, before the `return (` on line 205), insert:

```jsx
      const renderSectionBanner = (sectionKey, accent, label, itemCount) => (
        <SectionToggleButton
          type="button"
          $accent={accent}
          $open={openSections[sectionKey]}
          onClick={() => toggleSection(sectionKey)}
          aria-expanded={openSections[sectionKey]}
        >
          <ChevronIcon />
          {`${label} (${itemCount})`}
        </SectionToggleButton>
      );
```

Then replace the `return (` block's body (lines 205-230):

```jsx
      return (
        <div>
          <DeleteModal
            visible={isDeleteModalVisible}
            confirm={confirmDelete}
            cancel={cancelDelete}
            listItemDeleting={listItems[listItemDeletingKey]}
          />
          {triggerRow}
          {renderGroups(activeGroups, "active")}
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
        </div>
      );
```

with:

```jsx
      return (
        <div>
          <DeleteModal
            visible={isDeleteModalVisible}
            confirm={confirmDelete}
            cancel={cancelDelete}
            listItemDeleting={listItems[listItemDeletingKey]}
          />
          {triggerRow}
          {activeGroups.length > 0 &&
            renderSectionBanner(
              "active",
              "ink",
              t("item.activeHeading"),
              Object.keys(activeItems).length,
            )}
          {openSections.active && renderGroups(activeGroups, "active")}
          {doneGroups.length > 0 && (
            <>
              {renderSectionBanner(
                "done",
                "fresh",
                t("item.doneHeading"),
                Object.keys(doneItems).length,
              )}
              {openSections.done && renderGroups(doneGroups, "done")}
            </>
          )}
        </div>
      );
```

- [ ] **Step 6: Run the test file and verify all tests pass, including the pre-existing DONE banner test**

Run: `npx vitest run src/components/lists/ListOfItems.test.jsx`
Expected: PASS — all tests, including the 3 new ones and the pre-existing `"ListOfItems done section"` tests (the `"hides every done category and its items when the DONE banner is clicked..."` test must still pass unmodified — its behavior is unchanged, only the underlying component was renamed/generalized).

- [ ] **Step 7: Run the full suite, lint, and build**

Run: `npm test && npm run lint && npm run build`
Expected: All PASS.

- [ ] **Step 8: Commit**

```bash
git add src/components/lists/ListOfItems.jsx src/components/lists/ListOfItems.test.jsx
git commit -m "$(cat <<'EOF'
feat: add an Aktívne banner for the active section, mirroring Hotové

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01QKhrhWqSrvDL6iKSRtW86j
EOF
)"
```

---

## Task 3: Add the bulk collapse-all / expand-all icon button to both banners

**Files:**
- Modify: `src/components/lists/ListOfItems.jsx`
- Test: `src/components/lists/ListOfItems.test.jsx`

**Interfaces:**
- Consumes: `CollapseAllIcon` (from Task 1), `IconButton` (already imported), `closedCategories`/`setClosedCategories` (existing), `openSections`/`SectionToggleButton`/`renderSectionBanner` (from Task 2).
- Produces: `toggleAllInSection(sectionKey, categoryNames)`. `SectionBanner` styled component (new outer row wrapper). `renderSectionBanner` signature changes from `(sectionKey, accent, label, itemCount)` to `(sectionKey, accent, label, groups, itemCount)`.

- [ ] **Step 1: Write the failing tests**

Add this new `describe` block to `src/components/lists/ListOfItems.test.jsx`, immediately after the closing `});` of the `"ListOfItems active section banner"` block added in Task 2 (before `describe("ListOfItems done section"...)`:

```js
describe("ListOfItems collapse-all / expand-all controls", () => {
  const CATEGORIES = [
    { id: "cat-1", name: "Mliečne", createdBy: "test-uid", isSystem: false },
    { id: "cat-2", name: "Pekáreň", createdBy: "test-uid", isSystem: false },
  ];

  const twoActiveCategoryItems = () => ({
    item1: { listItemText: "Mlieko", listItemDone: false, categoryId: "cat-1" },
    item2: { listItemText: "Chlieb", listItemDone: false, categoryId: "cat-2" },
  });

  it("bulk-collapses every active category's items while keeping their headings visible, and expands them again on a second click", async () => {
    renderListOfItems({ listItems: twoActiveCategoryItems(), categories: CATEGORIES });

    await userEvent.click(
      screen.getByRole("button", { name: "Aktívne – zbaliť všetky kategórie" }),
    );

    expect(screen.getByText("Mliečne (1)")).toBeInTheDocument();
    expect(screen.getByText("Pekáreň (1)")).toBeInTheDocument();
    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
    expect(screen.queryByText("Chlieb")).not.toBeInTheDocument();

    await userEvent.click(
      screen.getByRole("button", { name: "Aktívne – rozbaliť všetky kategórie" }),
    );

    expect(screen.getByText("Mlieko")).toBeInTheDocument();
    expect(screen.getByText("Chlieb")).toBeInTheDocument();
  });

  it("bulk-collapses every done category's items while keeping their headings visible, and expands them again on a second click", async () => {
    const listItems = {
      item1: { listItemText: "Mlieko", listItemDone: true, categoryId: "cat-1" },
      item2: { listItemText: "Chlieb", listItemDone: true, categoryId: "cat-2" },
    };
    renderListOfItems({ listItems, categories: CATEGORIES });

    await userEvent.click(
      screen.getByRole("button", { name: "Hotové – zbaliť všetky kategórie" }),
    );

    expect(screen.getByText("Mliečne (1)")).toBeInTheDocument();
    expect(screen.getByText("Pekáreň (1)")).toBeInTheDocument();
    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
    expect(screen.queryByText("Chlieb")).not.toBeInTheDocument();

    await userEvent.click(
      screen.getByRole("button", { name: "Hotové – rozbaliť všetky kategórie" }),
    );

    expect(screen.getByText("Mlieko")).toBeInTheDocument();
    expect(screen.getByText("Chlieb")).toBeInTheDocument();
  });

  it("collapses all categories when they're in a mixed open/closed state, rather than toggling each individually", async () => {
    renderListOfItems({ listItems: twoActiveCategoryItems(), categories: CATEGORIES });

    await userEvent.click(screen.getByText("Mliečne (1)"));
    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
    expect(screen.getByText("Chlieb")).toBeInTheDocument();

    await userEvent.click(
      screen.getByRole("button", { name: "Aktívne – zbaliť všetky kategórie" }),
    );

    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
    expect(screen.queryByText("Chlieb")).not.toBeInTheDocument();
  });

  it("keeps the active and done sections' collapse-all controls independent", async () => {
    const listItems = {
      item1: { listItemText: "Mlieko", listItemDone: false, categoryId: "cat-1" },
      item2: { listItemText: "Jogurt", listItemDone: true, categoryId: "cat-1" },
    };
    renderListOfItems({ listItems, categories: CATEGORIES });

    await userEvent.click(
      screen.getByRole("button", { name: "Aktívne – zbaliť všetky kategórie" }),
    );

    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
    expect(screen.getByText("Jogurt")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Hotové – zbaliť všetky kategórie" }),
    ).toBeInTheDocument();
  });

  it("does not hide category headings when bulk-collapsing, unlike the section banner's own hide-whole-section toggle", async () => {
    renderListOfItems({ listItems: twoActiveCategoryItems(), categories: CATEGORIES });

    await userEvent.click(
      screen.getByRole("button", { name: "Aktívne – zbaliť všetky kategórie" }),
    );

    expect(screen.getByText("Mliečne (1)")).toBeInTheDocument();
    expect(screen.getByText("Pekáreň (1)")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run the test file and verify the new tests fail**

Run: `npx vitest run src/components/lists/ListOfItems.test.jsx`
Expected: FAIL — no button with accessible name "Aktívne – zbaliť všetky kategórie" exists yet (all pre-existing tests, including Task 2's, should still pass).

- [ ] **Step 3: Import `CollapseAllIcon`**

In `src/components/lists/ListOfItems.jsx`, replace line 10:

```jsx
import { CatalogIcon, ChevronIcon } from "../ui/icons";
```

with:

```jsx
import { CatalogIcon, ChevronIcon, CollapseAllIcon } from "../ui/icons";
```

- [ ] **Step 4: Split `SectionToggleButton`'s background/border into a new `SectionBanner` wrapper**

Replace the `SectionToggleButton` styled component added in Task 2:

```jsx
const SectionToggleButton = styled.button`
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
  background: ${(props) => props.theme.colors[`${props.$accent}Tint`]};
  border: none;
  border-top: 1px solid ${(props) => props.theme.colors[props.$accent]};
  cursor: pointer;
  font: inherit;
  text-align: left;
  color: ${(props) => props.theme.colors[props.$accent]};

  svg {
    width: 14px;
    height: 14px;
    flex-shrink: 0;
    transform: rotate(${(props) => (props.$open ? "90deg" : "0deg")});
    transition: transform 0.15s ease;
  }
`;
```

with:

```jsx
const SectionBanner = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  width: 100%;
  margin-top: 4px;
  padding: 4px 4px 4px 12px;
  background: ${(props) => props.theme.colors[`${props.$accent}Tint`]};
  border-top: 1px solid ${(props) => props.theme.colors[props.$accent]};
`;

const SectionToggleButton = styled.button`
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 1;
  min-width: 0;
  background: none;
  border: none;
  padding: 6px 0;
  cursor: pointer;
  font: inherit;
  text-align: left;
  font-size: 0.8rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: ${(props) => props.theme.colors[props.$accent]};

  svg {
    width: 14px;
    height: 14px;
    flex-shrink: 0;
    transform: rotate(${(props) => (props.$open ? "90deg" : "0deg")});
    transition: transform 0.15s ease;
  }
`;
```

- [ ] **Step 5: Add `toggleAllInSection` next to `toggleSection`**

Replace (added in Task 2):

```jsx
  const toggleSection = (sectionKey) =>
    setOpenSections((prev) => ({ ...prev, [sectionKey]: !prev[sectionKey] }));
```

with:

```jsx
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

- [ ] **Step 6: Update `renderSectionBanner` to take `groups` and render the bulk-collapse `IconButton`**

Replace the `renderSectionBanner` function added in Task 2:

```jsx
      const renderSectionBanner = (sectionKey, accent, label, itemCount) => (
        <SectionToggleButton
          type="button"
          $accent={accent}
          $open={openSections[sectionKey]}
          onClick={() => toggleSection(sectionKey)}
          aria-expanded={openSections[sectionKey]}
        >
          <ChevronIcon />
          {`${label} (${itemCount})`}
        </SectionToggleButton>
      );
```

with:

```jsx
      const renderSectionBanner = (sectionKey, accent, label, groups, itemCount) => {
        const categoryNames = groups.map((group) => group.categoryName);
        const allCollapsed = categoryNames.every((name) =>
          closedCategories.has(`${sectionKey}:${name}`),
        );
        return (
          <SectionBanner $accent={accent}>
            <SectionToggleButton
              type="button"
              $accent={accent}
              $open={openSections[sectionKey]}
              onClick={() => toggleSection(sectionKey)}
              aria-expanded={openSections[sectionKey]}
            >
              <ChevronIcon />
              {`${label} (${itemCount})`}
            </SectionToggleButton>
            <IconButton
              icon={CollapseAllIcon}
              altName={`${label} – ${t(
                allCollapsed
                  ? "item.expandAllCategories"
                  : "item.collapseAllCategories",
              )}`}
              clicked={() => toggleAllInSection(sectionKey, categoryNames)}
            />
          </SectionBanner>
        );
      };
```

(The `–` is an en dash, matching the visible separator used elsewhere in this file's translated strings, e.g. `item.historyDone`.)

- [ ] **Step 7: Update both call sites to pass `groups`**

Replace:

```jsx
          {activeGroups.length > 0 &&
            renderSectionBanner(
              "active",
              "ink",
              t("item.activeHeading"),
              Object.keys(activeItems).length,
            )}
          {openSections.active && renderGroups(activeGroups, "active")}
          {doneGroups.length > 0 && (
            <>
              {renderSectionBanner(
                "done",
                "fresh",
                t("item.doneHeading"),
                Object.keys(doneItems).length,
              )}
              {openSections.done && renderGroups(doneGroups, "done")}
            </>
          )}
```

with:

```jsx
          {activeGroups.length > 0 &&
            renderSectionBanner(
              "active",
              "ink",
              t("item.activeHeading"),
              activeGroups,
              Object.keys(activeItems).length,
            )}
          {openSections.active && renderGroups(activeGroups, "active")}
          {doneGroups.length > 0 && (
            <>
              {renderSectionBanner(
                "done",
                "fresh",
                t("item.doneHeading"),
                doneGroups,
                Object.keys(doneItems).length,
              )}
              {openSections.done && renderGroups(doneGroups, "done")}
            </>
          )}
```

- [ ] **Step 8: Run the test file and verify all tests pass**

Run: `npx vitest run src/components/lists/ListOfItems.test.jsx`
Expected: PASS — every test in the file, including all 6 new ones and everything from Tasks 1-2.

- [ ] **Step 9: Run the full suite, lint, and build**

Run: `npm test && npm run lint && npm run build`
Expected: All PASS.

- [ ] **Step 10: Commit**

```bash
git add src/components/lists/ListOfItems.jsx src/components/lists/ListOfItems.test.jsx
git commit -m "$(cat <<'EOF'
feat: add bulk collapse-all/expand-all controls to the active and done banners

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01QKhrhWqSrvDL6iKSRtW86j
EOF
)"
```

---

## Task 4: Version bump and final verification

**Files:**
- Modify: `package.json:3`

**Interfaces:**
- None (no code interfaces — this task only bumps the version field and re-verifies the whole suite).

- [ ] **Step 1: Bump the version**

Edit `package.json` line 3, replacing:

```json
  "version": "0.19.10",
```

with:

```json
  "version": "0.19.11",
```

- [ ] **Step 2: Run the full verification suite**

Run: `npm test && npm run lint && npm run build`
Expected: All PASS.

- [ ] **Step 3: Commit**

```bash
git add package.json
git commit -m "$(cat <<'EOF'
chore: bump version

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01QKhrhWqSrvDL6iKSRtW86j
EOF
)"
```

- [ ] **Step 4: Push the branch and open a PR**

```bash
git push -u origin feat/issue-106-collapse-expand-all
gh pr create --title "Collapse-all/expand-all controls for active and done sections (#106)" --body "$(cat <<'EOF'
## Summary
- Adds an "Aktívne" banner for the active section, mirroring the existing "Hotové" DONE banner (own item count, same click-to-hide-the-whole-section behavior).
- Adds a second, independent control on both banners: a bulk collapse-all/expand-all icon button that toggles every category's items in that section while keeping category headings visible — distinct from the banner's existing full-hide toggle.
- Design spec: `docs/superpowers/specs/2026-08-04-collapse-expand-all-design.md`
- Implementation plan: `docs/superpowers/plans/2026-08-04-collapse-expand-all-implementation.md`

## Test plan
- [x] `npm run lint`
- [x] `npm test`
- [x] `npm run build`

🤖 Generated with [Claude Code](https://claude.com/claude-code)

https://claude.ai/code/session_01QKhrhWqSrvDL6iKSRtW86j
EOF
)"
```

Report the PR URL back to the user. Do not merge — per project convention, only the human merges.
