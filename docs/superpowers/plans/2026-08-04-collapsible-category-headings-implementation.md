# Collapsible Category Headings Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make every category heading in `ListOfItems` (both the active and DONE sections) and the DONE banner itself independently collapsible, with item counts, extending the not-yet-merged PR #109.

**Architecture:** Two pieces of local `useState` in `ListOfItems.jsx` — a `Set` of collapsed `"section:categoryName"` keys for per-category collapse, and a boolean for the DONE section's own master collapse. `CategoryHeading` and `DoneHeading` become `styled.button`s with a rotating `ChevronIcon`, mirroring the existing chevron pattern in `CategoryGroup.jsx`/`CatalogSection.jsx` (visual language only — this feature's state is not accordion-style, unlike those two).

**Tech Stack:** React 18, styled-components, react-i18next, Vitest + Testing Library.

## Global Constraints

- No accordion behavior — any number of categories, in either section, can be open at once.
- Default state on first render: everything expanded (identical to what PR #109 currently ships).
- No persistence (localStorage/Firestore) of collapse state — it's ephemeral local UI state.
- `groupListItemsByCategory.js` is not touched.
- No new i18n keys — `item.doneHeading` (already added in PR #109) is reused; counts are interpolated in code, not part of the translated string.
- This extends PR #109's existing branch (`worktree-issue-106-done-items-bottom`) — no new branch, no new PR. The final task pushes to update PR #109 in place.
- Every PR bumps `package.json`'s version.

---

### Task 1: Collapsible, counted category headings (both sections)

**Files:**
- Modify: `src/components/lists/ListOfItems.jsx:1` (imports), `:32-39` (styled component), `:75` (component body start), `:117-165` (`renderGroups` and its two call sites)
- Test: `src/components/lists/ListOfItems.test.jsx`

**Interfaces:**
- Consumes: nothing new from outside this file.
- Produces: `renderGroups(groups, sectionKey)` — new second parameter, a string (`"active"` or `"done"`) used to namespace collapse-state keys. Task 2 calls it the same way for the done section and reads this task's `closedCategories`/`toggleCategory` only indirectly (it doesn't touch them) — Task 2's own state (`doneSectionOpen`) is separate and gates whether `renderGroups(doneGroups, "done")` is called at all.

- [ ] **Step 1: Write the failing tests**

In `src/components/lists/ListOfItems.test.jsx`, first fix the 3 pre-existing assertions that hardcode a bare category name — they will break once headings show a count. In the `describe("ListOfItems category grouping", ...)` block, change:

```js
    expect(screen.getByText("Mliečne")).toBeInTheDocument();
    expect(screen.getByText("Pekáreň")).toBeInTheDocument();
```

to:

```js
    expect(screen.getByText("Mliečne (1)")).toBeInTheDocument();
    expect(screen.getByText("Pekáreň (1)")).toBeInTheDocument();
```

and change:

```js
    expect(screen.getByText("Nezaradené")).toBeInTheDocument();
```

to:

```js
    expect(screen.getByText("Nezaradené (1)")).toBeInTheDocument();
```

Then add a new describe block. Insert it right after the `describe("ListOfItems category grouping", ...)` block's closing `});` and before `describe("ListOfItems done section", ...)`:

```jsx
describe("ListOfItems category collapse", () => {
  const CATEGORIES = [
    { id: "cat-1", name: "Mliečne", createdBy: "test-uid", isSystem: false },
    { id: "cat-2", name: "Pekáreň", createdBy: "test-uid", isSystem: false },
  ];

  it("hides a category's items when its heading is clicked, and shows them again on a second click", async () => {
    const listItems = {
      item1: { listItemText: "Mlieko", listItemDone: false, categoryId: "cat-1" },
    };

    renderListOfItems({ listItems, categories: CATEGORIES });

    expect(screen.getByText("Mlieko")).toBeInTheDocument();

    await userEvent.click(screen.getByText("Mliečne (1)"));
    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();

    await userEvent.click(screen.getByText("Mliečne (1)"));
    expect(screen.getByText("Mlieko")).toBeInTheDocument();
  });

  it("collapses categories independently, not as an accordion", async () => {
    const listItems = {
      item1: { listItemText: "Mlieko", listItemDone: false, categoryId: "cat-1" },
      item2: { listItemText: "Chlieb", listItemDone: false, categoryId: "cat-2" },
    };

    renderListOfItems({ listItems, categories: CATEGORIES });

    await userEvent.click(screen.getByText("Mliečne (1)"));

    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
    expect(screen.getByText("Chlieb")).toBeInTheDocument();
  });

  it("keeps the active and DONE sections' collapse state independent for the same category name", async () => {
    const listItems = {
      item1: { listItemText: "Mlieko", listItemDone: false, categoryId: "cat-1" },
      item2: { listItemText: "Jogurt", listItemDone: true, categoryId: "cat-1" },
      item3: { listItemText: "Smotana", listItemDone: true, categoryId: "cat-1" },
    };

    renderListOfItems({ listItems, categories: CATEGORIES });

    await userEvent.click(screen.getByText("Mliečne (1)"));

    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
    expect(screen.getByText("Jogurt")).toBeInTheDocument();
    expect(screen.getByText("Smotana")).toBeInTheDocument();
  });
});
```

The third test relies on the active category ("Mliečne", 1 item: Mlieko) and the DONE category of the same name ("Mliečne", 2 items: Jogurt, Smotana) rendering as *different* text — `"Mliečne (1)"` vs `"Mliečne (2)"` — specifically so `getByText("Mliečne (1)")` unambiguously targets the active one.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/components/lists/ListOfItems.test.jsx`
Expected: FAIL — the 3 fixed assertions fail because the rendered text is still the bare category name (no count yet); the 3 new tests fail because `getByText("Mliečne (1)")` finds nothing (no count rendered) and/or the heading isn't a clickable element yet.

- [ ] **Step 3: Add the `useState` import and `ChevronIcon` import**

In `src/components/lists/ListOfItems.jsx`, change:

```jsx
import React from "react";
```

to:

```jsx
import React, { useState } from "react";
```

and change:

```jsx
import { CatalogIcon } from "../ui/icons";
```

to:

```jsx
import { CatalogIcon, ChevronIcon } from "../ui/icons";
```

- [ ] **Step 4: Replace `CategoryHeading` with `CategoryToggleButton`**

Change:

```jsx
const CategoryHeading = styled.div`
  padding: 10px 12px 4px;
  font-size: 0.8rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: ${(props) => props.theme.colors.textMuted};
`;
```

to:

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

- [ ] **Step 5: Add collapse state and the toggle handler**

Change:

```jsx
  const { t } = useTranslation();

  const triggerRow = !isCreateListItemButtonHidden && (
```

to:

```jsx
  const { t } = useTranslation();
  const [closedCategories, setClosedCategories] = useState(() => new Set());

  const toggleCategory = (key) =>
    setClosedCategories((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const triggerRow = !isCreateListItemButtonHidden && (
```

- [ ] **Step 6: Rewrite `renderGroups` to take a `sectionKey`, gate items on open state, and render the counted toggle button**

Change:

```jsx
      const renderGroups = (groups) =>
        groups.map(({ categoryName, entries }) => (
          <div key={categoryName}>
            <CategoryHeading>{categoryName}</CategoryHeading>
            {entries.map(({ id, item }) => {
              const canEditOrDelete =
                isListOwner || item.createdBy === currentUserId;
              return (
                <ListRow
                  key={id}
                  itemKey={id}
                  clicked={() => clicked(id)}
                  content={item.listItemText}
                  done={item.listItemDone}
                  onDelete={onDelete}
                  markdone={markdone}
                  canEditOrDelete={canEditOrDelete}
                  doneBy={item.doneBy}
                  undoneBy={item.undoneBy}
                  isSharedList={isSharedList}
                  canReassignCategory={canEditOrDelete}
                  categoryNames={categorySuggestionNames}
                  onReassignCategory={(newCategoryName) =>
                    onReassignItemCategory(id, item.listItemText, newCategoryName)
                  }
                />
              );
            })}
          </div>
        ));
```

to:

```jsx
      const renderGroups = (groups, sectionKey) =>
        groups.map(({ categoryName, entries }) => {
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
              {isOpen &&
                entries.map(({ id, item }) => {
                  const canEditOrDelete =
                    isListOwner || item.createdBy === currentUserId;
                  return (
                    <ListRow
                      key={id}
                      itemKey={id}
                      clicked={() => clicked(id)}
                      content={item.listItemText}
                      done={item.listItemDone}
                      onDelete={onDelete}
                      markdone={markdone}
                      canEditOrDelete={canEditOrDelete}
                      doneBy={item.doneBy}
                      undoneBy={item.undoneBy}
                      isSharedList={isSharedList}
                      canReassignCategory={canEditOrDelete}
                      categoryNames={categorySuggestionNames}
                      onReassignCategory={(newCategoryName) =>
                        onReassignItemCategory(id, item.listItemText, newCategoryName)
                      }
                    />
                  );
                })}
            </div>
          );
        });
```

- [ ] **Step 7: Update the two call sites to pass a `sectionKey`**

Change:

```jsx
          {triggerRow}
          {renderGroups(activeGroups)}
          {doneGroups.length > 0 && (
            <>
              <DoneHeading>{t("item.doneHeading")}</DoneHeading>
              {renderGroups(doneGroups)}
            </>
          )}
```

to:

```jsx
          {triggerRow}
          {renderGroups(activeGroups, "active")}
          {doneGroups.length > 0 && (
            <>
              <DoneHeading>{t("item.doneHeading")}</DoneHeading>
              {renderGroups(doneGroups, "done")}
            </>
          )}
```

(`DoneHeading` itself is untouched here — Task 2 makes it clickable.)

- [ ] **Step 8: Run the tests to verify they pass**

Run: `npx vitest run src/components/lists/ListOfItems.test.jsx`
Expected: all tests PASS, including the 3 fixed assertions, the 3 new collapse tests, and every pre-existing test in the file (catalog picker button, ordering, empty state, done section, reassignment, ownership gating).

- [ ] **Step 9: Commit**

```bash
git add src/components/lists/ListOfItems.jsx src/components/lists/ListOfItems.test.jsx
git commit -m "feat: make category headings collapsible and show item counts"
```

---

### Task 2: Collapsible DONE banner with total count

**Files:**
- Modify: `src/components/lists/ListOfItems.jsx:41-51` (styled component), the DONE-rendering block inside `getContentComponents`
- Test: `src/components/lists/ListOfItems.test.jsx`

**Interfaces:**
- Consumes: `renderGroups(groups, sectionKey)` from Task 1 (called as `renderGroups(doneGroups, "done")`); `doneItems` (already computed earlier in `getContentComponents` by the reduce from PR #109 — a plain object of done items keyed by id) for the total count via `Object.keys(doneItems).length`.
- Produces: nothing new consumed by later tasks — this is the last behavioral task.

- [ ] **Step 1: Write the failing tests**

In `src/components/lists/ListOfItems.test.jsx`, inside the existing `describe("ListOfItems done section", ...)` block, add these two tests right before its closing `});` (after the last existing test, `"buckets a done item with no categoryId under the uncategorized heading..."`):

```jsx
  it("shows the total done-item count in the DONE banner", () => {
    const listItems = {
      item1: { listItemText: "Chlieb", listItemDone: true, categoryId: "cat-2" },
      item2: { listItemText: "Mlieko", listItemDone: true, categoryId: "cat-1" },
    };

    renderListOfItems({ listItems, categories: CATEGORIES });

    expect(screen.getByText("Hotové (2)")).toBeInTheDocument();
  });

  it("hides every done category and its items when the DONE banner is clicked, and restores them on a second click", async () => {
    const listItems = {
      item1: { listItemText: "Chlieb", listItemDone: false, categoryId: "cat-2" },
      item2: { listItemText: "Mlieko", listItemDone: true, categoryId: "cat-1" },
    };

    renderListOfItems({ listItems, categories: CATEGORIES });

    expect(screen.getByText("Mlieko")).toBeInTheDocument();

    await userEvent.click(screen.getByText("Hotové (1)"));
    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
    expect(screen.queryByText("Mliečne (1)")).not.toBeInTheDocument();
    expect(screen.getByText("Chlieb")).toBeInTheDocument();

    await userEvent.click(screen.getByText("Hotové (1)"));
    expect(screen.getByText("Mlieko")).toBeInTheDocument();
  });
```

The second test's `categoryId: "cat-2"` (active, "Pekáreň") vs `"cat-1"` (done, "Mliečne") keeps the active and done category headings textually distinct, so asserting `"Chlieb"` (active, under "Pekáreň") stays visible while the whole DONE section collapses is unambiguous.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/components/lists/ListOfItems.test.jsx`
Expected: FAIL — `getByText("Hotové (2)")`/`getByText("Hotové (1)")` find nothing because the banner doesn't render a count yet, and it isn't clickable.

- [ ] **Step 3: Make `DoneHeading` a toggle button**

Change:

```jsx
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

to:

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

- [ ] **Step 4: Add `doneSectionOpen` state**

Change:

```jsx
  const [closedCategories, setClosedCategories] = useState(() => new Set());

  const toggleCategory = (key) =>
```

to:

```jsx
  const [closedCategories, setClosedCategories] = useState(() => new Set());
  const [doneSectionOpen, setDoneSectionOpen] = useState(true);

  const toggleCategory = (key) =>
```

- [ ] **Step 5: Wire the banner's click handler and gate the done groups on `doneSectionOpen`**

Change:

```jsx
          {doneGroups.length > 0 && (
            <>
              <DoneHeading>{t("item.doneHeading")}</DoneHeading>
              {renderGroups(doneGroups, "done")}
            </>
          )}
```

to:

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

- [ ] **Step 6: Run the tests to verify they pass**

Run: `npx vitest run src/components/lists/ListOfItems.test.jsx`
Expected: all tests PASS, including the 2 new ones and every test from Task 1 and the pre-existing suite.

- [ ] **Step 7: Run the full `src/` suite**

Run: `npx vitest run src/`
Expected: all test files pass (this file's changes don't touch any other component's props or exports).

- [ ] **Step 8: Commit**

```bash
git add src/components/lists/ListOfItems.jsx src/components/lists/ListOfItems.test.jsx
git commit -m "feat: make the DONE banner collapsible with a total count"
```

---

### Task 3: Version bump, full verification, update PR #109

**Files:**
- Modify: `package.json` (version field)

**Interfaces:**
- Consumes: the completed Task 1 + Task 2 changes.
- Produces: nothing further downstream — this is the final task.

- [ ] **Step 1: Bump the version**

Read `package.json`'s current `"version"` field and bump the patch number by 1.

- [ ] **Step 2: Run the full check sequence**

```bash
npm run lint
npx vitest run src/
npm run build
```

Expected: lint clean, all `src/` tests pass, build succeeds. (Do not run bare `npm test -- --run` without the `src/` path filter — this repo's `.claude/worktrees/` directory contains stray Playwright specs vitest will otherwise try to execute and fail on; unrelated pre-existing environment quirk.)

- [ ] **Step 3: Commit the version bump**

```bash
git add package.json
git commit -m "chore: bump version"
```

- [ ] **Step 4: Push — this updates the existing PR #109, no new PR needed**

```bash
git push
```

The branch `worktree-issue-106-done-items-bottom` already tracks `origin/worktree-issue-106-done-items-bottom` and already has an open PR (#109) against `main`, so a plain `git push` is sufficient — do not run `gh pr create`. Do not merge the PR — only the repo owner merges PRs.

## Self-Review Notes

- **Spec coverage:** §1 (state) → Task 1 Step 5 + Task 2 Step 4; §2 (`renderGroups`/`CategoryToggleButton`) → Task 1 Steps 4/6/7; §3 (`DoneHeading` toggle) → Task 2 Steps 3/5; §4 (i18n — no new keys) → nothing to do, confirmed no task introduces one; §5 (testing) → Task 1 Step 1, Task 2 Step 1. All spec sections covered.
- **Placeholder scan:** no TBD/TODO; every step has literal code.
- **Type/name consistency:** `closedCategories`/`toggleCategory`/`sectionKey`/`CategoryToggleButton` introduced in Task 1 are referenced identically in Task 2's diff (Task 2 only adds `doneSectionOpen`, doesn't touch `closedCategories`); `renderGroups(groups, sectionKey)`'s signature from Task 1 matches Task 2's `renderGroups(doneGroups, "done")` call exactly.
