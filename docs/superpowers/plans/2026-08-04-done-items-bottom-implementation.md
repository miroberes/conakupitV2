# Done Items to the Bottom Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Split `ListOfItems`'s rendering into an active-items section (unchanged) and a done-items section below it, both grouped by category and sorted alphabetically, with the done section preceded by a distinct "DONE" banner.

**Architecture:** `ListOfItems.jsx` splits its `listItems` dict into two dicts by `listItemDone`, calls the existing (unmodified) `groupListItemsByCategory` once per dict, and renders both group sets through one shared local render function. A new `DoneHeading` styled component (reusing the theme's `fresh`/`freshTint` colors already used for the checked checkbox) marks the boundary.

**Tech Stack:** React 18, styled-components, react-i18next, Vitest + Testing Library.

## Global Constraints

- `groupListItemsByCategory.js` and its existing tests are not modified — only called twice instead of once.
- No new color tokens — reuse `theme.colors.fresh` / `theme.colors.freshTint`.
- No count in the DONE banner or category sub-headings (neither active nor done headings show counts today).
- DONE banner never renders when there are zero done items.
- Every PR bumps `package.json`'s version.
- New branch + PR — never commit to `main` directly.

---

### Task 1: Add the `item.doneHeading` translation key

**Files:**
- Modify: `src/locales/sk.json:35` (after `item.historyUndone`)
- Modify: `src/locales/en.json:35` (after `item.historyUndone`)

**Interfaces:**
- Consumes: nothing.
- Produces: translation key `item.doneHeading`, resolving to `"Hotové"` (sk) / `"Done"` (en) — consumed by Task 2's `DoneHeading` via `t("item.doneHeading")`.

- [ ] **Step 1: Add the key to `sk.json`**

In `src/locales/sk.json`, change:

```json
  "item.historyDone": "{{email}} – dokončené {{time}}",
  "item.historyUndone": "{{email}} – vrátené {{time}}",
```

to:

```json
  "item.historyDone": "{{email}} – dokončené {{time}}",
  "item.historyUndone": "{{email}} – vrátené {{time}}",
  "item.doneHeading": "Hotové",
```

- [ ] **Step 2: Add the key to `en.json`**

In `src/locales/en.json`, change:

```json
  "item.historyDone": "{{email}} – done {{time}}",
  "item.historyUndone": "{{email}} – undone {{time}}",
```

to:

```json
  "item.historyDone": "{{email}} – done {{time}}",
  "item.historyUndone": "{{email}} – undone {{time}}",
  "item.doneHeading": "Done",
```

- [ ] **Step 3: Commit**

```bash
git add src/locales/sk.json src/locales/en.json
git commit -m "i18n: add item.doneHeading translation key"
```

---

### Task 2: Split active/done rendering in `ListOfItems`, with tests

**Files:**
- Modify: `src/components/lists/ListOfItems.jsx:32-39` (styled components), `:84-132` (`getContentComponents`)
- Test: `src/components/lists/ListOfItems.test.jsx`

**Interfaces:**
- Consumes: `item.doneHeading` translation key (Task 1); `groupListItemsByCategory(items, categories, uncategorizedLabel)` — existing signature, unchanged, returns `[{ categoryName, entries: [{ id, item }] }]`.
- Produces: no new exports — this is a leaf UI component. `ListOfItems`'s existing prop contract is unchanged.

- [ ] **Step 1: Write the failing tests**

Append to `src/components/lists/ListOfItems.test.jsx` (after the existing `describe("ListOfItems category grouping", ...)` block, before `describe("ListOfItems reassignment", ...)`):

```jsx
describe("ListOfItems done section", () => {
  const CATEGORIES = [
    { id: "cat-1", name: "Mliečne", createdBy: "test-uid", isSystem: false },
    { id: "cat-2", name: "Pekáreň", createdBy: "test-uid", isSystem: false },
  ];

  it("renders no DONE banner when nothing is done", () => {
    const listItems = {
      item1: { listItemText: "Mlieko", listItemDone: false, categoryId: "cat-1" },
    };

    renderListOfItems({ listItems, categories: CATEGORIES });

    expect(screen.queryByText("Hotové")).not.toBeInTheDocument();
  });

  it("moves a done item below the DONE banner, after the active items", () => {
    const listItems = {
      item1: { listItemText: "Chlieb", listItemDone: false, categoryId: "cat-2" },
      item2: { listItemText: "Mlieko", listItemDone: true, categoryId: "cat-1" },
    };

    const { container } = renderListOfItems({ listItems, categories: CATEGORIES });

    const positions = ["Pekáreň", "Hotové", "Mliečne"].map((text) =>
      container.textContent.indexOf(text),
    );

    positions.forEach((pos) => expect(pos).toBeGreaterThanOrEqual(0));
    expect(positions[0]).toBeLessThan(positions[1]);
    expect(positions[1]).toBeLessThan(positions[2]);
  });

  it("groups done items by category, sorted alphabetically among themselves", () => {
    const listItems = {
      item1: { listItemText: "Chlieb", listItemDone: true, categoryId: "cat-2" },
      item2: { listItemText: "Mlieko", listItemDone: true, categoryId: "cat-1" },
    };

    const { container } = renderListOfItems({ listItems, categories: CATEGORIES });

    const positions = ["Hotové", "Mliečne", "Pekáreň"].map((text) =>
      container.textContent.indexOf(text),
    );

    positions.forEach((pos, i) => {
      expect(pos).toBeGreaterThanOrEqual(0);
      if (i > 0) expect(pos).toBeGreaterThan(positions[i - 1]);
    });
  });

  it("buckets a done item with no categoryId under the uncategorized heading, within the DONE section", () => {
    const listItems = {
      item1: { listItemText: "Banán", listItemDone: true },
    };

    const { container } = renderListOfItems({ listItems, categories: CATEGORIES });

    const positions = ["Hotové", "Nezaradené"].map((text) =>
      container.textContent.indexOf(text),
    );
    expect(positions[0]).toBeGreaterThanOrEqual(0);
    expect(positions[1]).toBeGreaterThan(positions[0]);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/components/lists/ListOfItems.test.jsx`
Expected: the 3 new ordering/bucketing tests FAIL (no "Hotové" text exists yet, so `indexOf` returns `-1` and the `toBeGreaterThanOrEqual(0)` assertions fail); the "renders no DONE banner" test passes trivially (nothing to fail on yet) — that's fine, it's asserting current behavior extends correctly.

- [ ] **Step 3: Add the `DoneHeading` styled component**

In `src/components/lists/ListOfItems.jsx`, change:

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
const CategoryHeading = styled.div`
  padding: 10px 12px 4px;
  font-size: 0.8rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: ${(props) => props.theme.colors.textMuted};
`;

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

- [ ] **Step 4: Split items and render active/done sections**

In `src/components/lists/ListOfItems.jsx`, change the body of `getContentComponents` (everything from `const groups = ...` through the closing `);` of the `return`) from:

```jsx
      const groups = groupListItemsByCategory(
        listItems,
        categories,
        t("catalog.uncategorized"),
      );

      return (
        <div>
          <DeleteModal
            visible={isDeleteModalVisible}
            confirm={confirmDelete}
            cancel={cancelDelete}
            listItemDeleting={listItems[listItemDeletingKey]}
          />
          {triggerRow}
          {groups.map(({ categoryName, entries }) => (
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
          ))}
        </div>
      );
```

to:

```jsx
      const [activeItems, doneItems] = Object.entries(listItems).reduce(
        ([active, done], [id, item]) => {
          (item.listItemDone ? done : active)[id] = item;
          return [active, done];
        },
        [{}, {}],
      );
      const uncategorizedLabel = t("catalog.uncategorized");
      const activeGroups = groupListItemsByCategory(
        activeItems,
        categories,
        uncategorizedLabel,
      );
      const doneGroups = groupListItemsByCategory(
        doneItems,
        categories,
        uncategorizedLabel,
      );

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

      return (
        <div>
          <DeleteModal
            visible={isDeleteModalVisible}
            confirm={confirmDelete}
            cancel={cancelDelete}
            listItemDeleting={listItems[listItemDeletingKey]}
          />
          {triggerRow}
          {renderGroups(activeGroups)}
          {doneGroups.length > 0 && (
            <>
              <DoneHeading>{t("item.doneHeading")}</DoneHeading>
              {renderGroups(doneGroups)}
            </>
          )}
        </div>
      );
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npx vitest run src/components/lists/ListOfItems.test.jsx`
Expected: all tests in the file PASS, including the 4 new ones and every pre-existing test (category grouping, reassignment, ownership gating, empty state, ordering).

- [ ] **Step 6: Commit**

```bash
git add src/components/lists/ListOfItems.jsx src/components/lists/ListOfItems.test.jsx
git commit -m "feat: move done items to a separate, categorized section at the bottom"
```

---

### Task 3: Version bump, full verification, and PR

**Files:**
- Modify: `package.json` (version field)

**Interfaces:**
- Consumes: the completed Task 1 + Task 2 changes.
- Produces: nothing further downstream — this is the final task.

- [ ] **Step 1: Bump the version**

Read `package.json`'s current `"version"` field and bump the patch number by 1 (e.g. `0.19.8` → `0.19.9` — check the actual current value first, since PR #107 or others may have merged since this plan was written).

- [ ] **Step 2: Run the full check sequence**

```bash
npm run lint
npm test -- --run src/
npm run build
```

Expected: lint clean, all `src/` unit/component tests pass, build succeeds. (Do not run bare `npm test -- --run` without the `src/` path filter — this repo's `.claude/worktrees/` directory contains stray Playwright specs that vitest will otherwise try to execute and fail on; that's pre-existing and unrelated to this change.)

- [ ] **Step 3: Commit the version bump**

```bash
git add package.json
git commit -m "chore: bump version"
```

- [ ] **Step 4: Push and open the PR**

```bash
git push -u origin <branch-name>
gh pr create --repo miroberes/conakupitV2 \
  --title "Move done items to a categorized section at the bottom (#106)" \
  --body "Implements the approved design in docs/superpowers/specs/2026-08-04-done-items-bottom-design.md (PR #108). Fixes #106."
```

Do not merge — only the repo owner merges PRs.

## Self-Review Notes

- **Spec coverage:** §1 (splitting/rendering) → Task 2 Step 4; §2 (`DoneHeading` styling) → Task 2 Step 3; §3 (i18n) → Task 1; §4 (testing) → Task 2 Steps 1–2. All four spec sections have a task.
- **Placeholder scan:** no TBD/TODO; every step has literal code, not a description of code.
- **Type/name consistency:** `activeGroups`/`doneGroups`/`renderGroups`/`uncategorizedLabel` are named identically wherever referenced across Task 2's steps; `item.doneHeading` matches between Task 1's i18n keys and Task 2 Step 4's `t("item.doneHeading")` call and the test's literal `"Hotové"` string.
