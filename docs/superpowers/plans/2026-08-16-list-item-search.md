# List-Item Search (Active + Done) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a user search the items (both Active and Done sections) of the currently open list, via a search icon in the list header that toggles a search input.

**Architecture:** A new pure filtering helper (`filterItemGroups`) reduces the existing category-grouped arrays down to matching entries/whole categories, applied in `ListOfItems` only while a `searchQuery` prop is non-empty. `ListDetailsPage` owns the search UI-only state (matching its existing convention of owning all UI state) and passes the query down as a prop — no new context, no Firestore changes.

**Tech Stack:** React 18, styled-components, react-i18next, Vitest + Testing Library, Playwright.

## Global Constraints

- No new Firestore reads, no schema change, no rules change (per spec).
- Reuse `foldForSearch` (`src/utils/textNormalize.js`) for query normalization — do not write a second normalizer.
- Match scope: item text OR owning category's name (per spec, consistent with catalog search).
- Filtering stays in-place (keeps category grouping) — do not flatten to a list like catalog search does.
- Collapsed categories/sections auto-expand while searching, non-destructively (never mutate `closedCategories`/`openSections` state to do this — compute the open state at render time instead, so clearing the search needs no restore step).
- Version bump included in the same PR as the change (project standing practice).
- Spec: `docs/superpowers/specs/2026-08-16-list-item-search-design.md`

---

## Task 1: `filterItemGroups` pure helper

**Files:**
- Create: `src/components/lists/filterItemGroups.js`
- Test: `src/components/lists/filterItemGroups.test.js`

**Interfaces:**
- Consumes: `foldForSearch(s: string) => string` from `src/utils/textNormalize.js` (already exists — trims, lowercases, NFD-folds diacritics).
- Produces: `filterItemGroups(groups, query) => groups` — a default export. `groups` is the array shape `groupListItemsByCategory` (in `src/components/lists/groupListItemsByCategory.js`) already returns: `{ categoryName: string, categoryId: string | undefined, entries: { id: string, item: { listItemText: string, ... } }[] }[]`. Returns the same shape, filtered: each group's `entries` reduced to those whose own `item.listItemText` matches the (normalized) query, UNLESS the group's own `categoryName` matches — in which case all of that group's `entries` are kept untouched. Groups left with zero entries are dropped entirely. Order of surviving groups/entries is preserved from the input (no re-sorting — `groupListItemsByCategory` already sorted them).

- [ ] **Step 1: Write the failing test**

Create `src/components/lists/filterItemGroups.test.js`:

```js
import { describe, expect, it } from "vitest";
import filterItemGroups from "./filterItemGroups";

const GROUPS = [
  {
    categoryName: "Mliečne",
    categoryId: "cat-1",
    entries: [
      { id: "1", item: { listItemText: "Mlieko" } },
      { id: "2", item: { listItemText: "Jogurt" } },
    ],
  },
  {
    categoryName: "Pekáreň",
    categoryId: "cat-2",
    entries: [{ id: "3", item: { listItemText: "Chlieb" } }],
  },
];

describe("filterItemGroups", () => {
  it("keeps only entries whose own text matches the query", () => {
    expect(filterItemGroups(GROUPS, "jog")).toEqual([
      {
        categoryName: "Mliečne",
        categoryId: "cat-1",
        entries: [{ id: "2", item: { listItemText: "Jogurt" } }],
      },
    ]);
  });

  it("keeps every entry in a group whose category name matches, even if an entry's own text doesn't", () => {
    expect(filterItemGroups(GROUPS, "mliec")).toEqual([GROUPS[0]]);
  });

  it("is case- and diacritic-insensitive", () => {
    expect(filterItemGroups(GROUPS, "JOGURT")).toEqual([
      {
        categoryName: "Mliečne",
        categoryId: "cat-1",
        entries: [{ id: "2", item: { listItemText: "Jogurt" } }],
      },
    ]);
    expect(filterItemGroups(GROUPS, "pekaren")).toEqual([GROUPS[1]]);
  });

  it("drops groups left with zero matching entries", () => {
    expect(filterItemGroups(GROUPS, "chlieb")).toEqual([GROUPS[1]]);
  });

  it("returns every group untouched for an empty query", () => {
    expect(filterItemGroups(GROUPS, "")).toEqual(GROUPS);
  });

  it("returns an empty array when no group matches at all", () => {
    expect(filterItemGroups(GROUPS, "neexistuje")).toEqual([]);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run src/components/lists/filterItemGroups.test.js`
Expected: FAIL — `Cannot find module './filterItemGroups'` (or similar resolve error), since the module doesn't exist yet.

- [ ] **Step 3: Write the implementation**

Create `src/components/lists/filterItemGroups.js`:

```js
import { foldForSearch } from "../../utils/textNormalize";

export default function filterItemGroups(groups, query) {
  const normalizedQuery = foldForSearch(query);
  return groups
    .map(({ categoryName, categoryId, entries }) => {
      const categoryMatches = foldForSearch(categoryName).includes(
        normalizedQuery,
      );
      const filteredEntries = categoryMatches
        ? entries
        : entries.filter(({ item }) =>
            foldForSearch(item.listItemText).includes(normalizedQuery),
          );
      return { categoryName, categoryId, entries: filteredEntries };
    })
    .filter((group) => group.entries.length > 0);
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run src/components/lists/filterItemGroups.test.js`
Expected: PASS — all 6 tests green.

- [ ] **Step 5: Commit**

```bash
git add src/components/lists/filterItemGroups.js src/components/lists/filterItemGroups.test.js
git commit -m "feat: add filterItemGroups helper for in-place list-item search"
```

---

## Task 2: Wire search filtering into `ListOfItems`

**Files:**
- Modify: `src/components/lists/ListOfItems.jsx`
- Modify: `src/components/lists/ListOfItems.test.jsx`
- Modify: `src/locales/sk.json`
- Modify: `src/locales/en.json`

**Interfaces:**
- Consumes: `filterItemGroups(groups, query)` from Task 1 (`src/components/lists/filterItemGroups.js`).
- Produces: `ListOfItems` gains a new prop `searchQuery` (string, default `""`). Task 3 will pass this prop down from `ListDetailsPage`. No other prop names change.

### Step 1: Add the `item.noSearchResults` i18n key

- [ ] In `src/locales/sk.json`, after the `"item.clearDonePartialFailure"` line (currently line 49), add:

```json
  "item.noSearchResults": "Žiadne položky nezodpovedajú hľadaniu",
```

- [ ] In `src/locales/en.json`, after the `"item.clearDonePartialFailure"` line (currently line 49), add:

```json
  "item.noSearchResults": "No items match your search",
```

### Step 2: Write the failing component tests

- [ ] First, extract a reusable element-builder in `src/components/lists/ListOfItems.test.jsx` so later tests can `rerender` with new props (needed to test that closing search restores prior collapse state on the *same* mounted instance — collapse state is internal component state that a fresh `render()` would reset). Replace the existing helper (currently lines 13-40):

Find:
```js
function renderListOfItems(props = {}) {
  const onOpenCatalogPicker = vi.fn();
  const { container } = render(
    <ThemeProvider theme={theme}>
      <ListOfItems
        loadingListItems={false}
        currentListName="Nákup"
        listItems={LIST_ITEMS}
        categories={[]}
        currentUserId="test-uid"
        clicked={() => {}}
        markdone={() => {}}
        onDelete={() => {}}
        isDeleteModalVisible={false}
        listItemDeletingKey={null}
        confirmDelete={() => {}}
        cancelDelete={() => {}}
        isCreateListItemButtonHidden={false}
        onCreateButtonClick={() => {}}
        isListModalVisible={false}
        onOpenCatalogPicker={onOpenCatalogPicker}
        onAddItemToCategory={() => {}}
        {...props}
      />
    </ThemeProvider>,
  );
  return { onOpenCatalogPicker, container };
}
```

Replace with:
```js
function buildListOfItems(props = {}) {
  return (
    <ThemeProvider theme={theme}>
      <ListOfItems
        loadingListItems={false}
        currentListName="Nákup"
        listItems={LIST_ITEMS}
        categories={[]}
        currentUserId="test-uid"
        clicked={() => {}}
        markdone={() => {}}
        onDelete={() => {}}
        isDeleteModalVisible={false}
        listItemDeletingKey={null}
        confirmDelete={() => {}}
        cancelDelete={() => {}}
        isCreateListItemButtonHidden={false}
        onCreateButtonClick={() => {}}
        isListModalVisible={false}
        onOpenCatalogPicker={() => {}}
        onAddItemToCategory={() => {}}
        {...props}
      />
    </ThemeProvider>
  );
}

function renderListOfItems(props = {}) {
  const onOpenCatalogPicker = vi.fn();
  const { container, rerender } = render(
    buildListOfItems({ onOpenCatalogPicker, ...props }),
  );
  return { onOpenCatalogPicker, container, rerender };
}
```

This is a behavior-preserving refactor: every existing test that destructures `{ onOpenCatalogPicker }` or `{ container }` keeps working unchanged; `rerender` is simply a new, additive return value.

- [ ] Run the full existing suite to confirm the refactor didn't break anything before adding new tests: `npx vitest run src/components/lists/ListOfItems.test.jsx`. Expected: PASS, same test count as before.

- [ ] Append a new describe block at the end of `src/components/lists/ListOfItems.test.jsx` (after the file's last line, currently line 1085):

```js

describe("ListOfItems search", () => {
  const CATEGORIES = [
    { id: "cat-1", name: "Mliečne", createdBy: "test-uid", isSystem: false },
    { id: "cat-2", name: "Pekáreň", createdBy: "test-uid", isSystem: false },
  ];
  const LIST_ITEMS_MIXED = {
    item1: {
      listItemText: "Mlieko",
      listItemDone: false,
      categoryId: "cat-1",
    },
    item2: {
      listItemText: "Chlieb",
      listItemDone: false,
      categoryId: "cat-2",
    },
    item3: { listItemText: "Jogurt", listItemDone: true, categoryId: "cat-1" },
  };

  it("filters both Active and Done groups to items whose text matches the query", () => {
    renderListOfItems({
      listItems: LIST_ITEMS_MIXED,
      categories: CATEGORIES,
      searchQuery: "jog",
    });

    expect(screen.getByText("Jogurt")).toBeInTheDocument();
    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
    expect(screen.queryByText("Chlieb")).not.toBeInTheDocument();
  });

  it("keeps every item in a category whose name matches, even if the item's own text doesn't", () => {
    renderListOfItems({
      listItems: LIST_ITEMS_MIXED,
      categories: CATEGORIES,
      searchQuery: "mliec",
    });

    expect(screen.getByText("Mlieko")).toBeInTheDocument();
    expect(screen.getByText("Jogurt")).toBeInTheDocument();
    expect(screen.queryByText("Chlieb")).not.toBeInTheDocument();
  });

  it("auto-expands a category the user had collapsed, and restores the collapse once the search is cleared", async () => {
    const { rerender } = renderListOfItems({
      listItems: LIST_ITEMS_MIXED,
      categories: CATEGORIES,
    });

    await userEvent.click(screen.getByText("Pekáreň (1)"));
    expect(screen.queryByText("Chlieb")).not.toBeInTheDocument();

    rerender(
      buildListOfItems({
        listItems: LIST_ITEMS_MIXED,
        categories: CATEGORIES,
        searchQuery: "chlieb",
      }),
    );
    expect(screen.getByText("Chlieb")).toBeInTheDocument();

    rerender(
      buildListOfItems({
        listItems: LIST_ITEMS_MIXED,
        categories: CATEGORIES,
        searchQuery: "",
      }),
    );
    expect(screen.queryByText("Chlieb")).not.toBeInTheDocument();
  });

  it("shows a no-results message when nothing matches", () => {
    renderListOfItems({
      listItems: LIST_ITEMS_MIXED,
      categories: CATEGORIES,
      searchQuery: "neexistuje",
    });

    expect(
      screen.getByText("Žiadne položky nezodpovedajú hľadaniu"),
    ).toBeInTheDocument();
  });

  it("hides the collapse-all and clear-done icons while searching", () => {
    const doneItems = {
      item1: {
        listItemText: "Mlieko",
        listItemDone: false,
        categoryId: "cat-1",
      },
      item2: {
        listItemText: "Jogurt",
        listItemDone: true,
        categoryId: "cat-1",
        createdBy: "test-uid",
      },
    };
    renderListOfItems({
      listItems: doneItems,
      categories: CATEGORIES,
      currentUserId: "test-uid",
      isListOwner: true,
      searchQuery: "jog",
    });

    expect(
      screen.queryByRole("button", {
        name: /zbaliť všetky kategórie|rozbaliť všetky kategórie/,
      }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Vymazať dokončené položky" }),
    ).not.toBeInTheDocument();
  });

  it("shows the filtered count, not the section total, in the section heading while searching", () => {
    renderListOfItems({
      listItems: LIST_ITEMS_MIXED,
      categories: CATEGORIES,
      searchQuery: "jog",
    });

    expect(screen.getByText("Hotové (1)")).toBeInTheDocument();
    expect(screen.queryByText(/^Aktívne/)).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `npx vitest run src/components/lists/ListOfItems.test.jsx`
Expected: FAIL — the new `describe("ListOfItems search", ...)` tests fail because `ListOfItems` doesn't accept/use a `searchQuery` prop yet (items aren't filtered, "Hotové (1)" isn't rendered with a filtered count, etc). The refactor-only change from Step 2's first edit should NOT cause any failures on its own — if it does, stop and fix the refactor before continuing.

### Step 4: Implement the filtering in `ListOfItems.jsx`

- [ ] Add the import (after the existing `groupListItemsByCategory` import, currently line 17):

Find:
```js
import groupListItemsByCategory from "./groupListItemsByCategory";
```

Replace with:
```js
import groupListItemsByCategory from "./groupListItemsByCategory";
import filterItemGroups from "./filterItemGroups";
```

- [ ] Add the `searchQuery` prop and compute `isSearching` (currently lines 132-139):

Find:
```js
  onClearDone,
  isClearDoneModalVisible,
  clearDoneCount,
  clearDoneUncataloguedNames = [],
  confirmClearDone,
  cancelClearDone,
}) {
  const { t } = useTranslation();
```

Replace with:
```js
  onClearDone,
  isClearDoneModalVisible,
  clearDoneCount,
  clearDoneUncataloguedNames = [],
  confirmClearDone,
  cancelClearDone,
  searchQuery = "",
}) {
  const { t } = useTranslation();
  const isSearching = searchQuery.trim().length > 0;
```

- [ ] Apply filtering and compute filtered counts (currently lines 197-207):

Find:
```js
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
```

Replace with:
```js
      const uncategorizedLabel = t("catalog.uncategorized");
      const rawActiveGroups = groupListItemsByCategory(
        activeItems,
        categories,
        uncategorizedLabel,
      );
      const rawDoneGroups = groupListItemsByCategory(
        doneItems,
        categories,
        uncategorizedLabel,
      );
      const activeGroups = isSearching
        ? filterItemGroups(rawActiveGroups, searchQuery)
        : rawActiveGroups;
      const doneGroups = isSearching
        ? filterItemGroups(rawDoneGroups, searchQuery)
        : rawDoneGroups;
      const activeItemCount = isSearching
        ? activeGroups.reduce((sum, g) => sum + g.entries.length, 0)
        : Object.keys(activeItems).length;
      const doneItemCount = isSearching
        ? doneGroups.reduce((sum, g) => sum + g.entries.length, 0)
        : Object.keys(doneItems).length;
```

- [ ] Auto-expand categories while searching (currently line 212):

Find:
```js
          const key = `${sectionKey}:${categoryName}`;
          const isOpen = !closedCategories.has(key);
```

Replace with:
```js
          const key = `${sectionKey}:${categoryName}`;
          const isOpen = isSearching || !closedCategories.has(key);
```

- [ ] Auto-expand sections and hide collapse-all/clear-done icons while searching (currently lines 279-329, the whole `renderSectionBanner` function):

Find:
```js
      const renderSectionBanner = (
        sectionKey,
        accent,
        label,
        groups,
        itemCount,
        deletableIds,
      ) => {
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
            {openSections[sectionKey] && (
              <>
                <IconButton
                  icon={CollapseAllIcon}
                  open={!allCollapsed}
                  accent={accent}
                  altName={t(
                    allCollapsed
                      ? "item.expandAllCategories"
                      : "item.collapseAllCategories",
                    { section: label },
                  )}
                  clicked={() => toggleAllInSection(sectionKey, categoryNames)}
                />
                {sectionKey === "done" && deletableIds.length > 0 && (
                  <IconButton
                    icon={DeleteIcon}
                    accent={accent}
                    altName={t("item.clearDone")}
                    clicked={() => onClearDone(deletableIds)}
                  />
                )}
              </>
            )}
          </SectionBanner>
        );
      };
```

Replace with:
```js
      const renderSectionBanner = (
        sectionKey,
        accent,
        label,
        groups,
        itemCount,
        deletableIds,
      ) => {
        const categoryNames = groups.map((group) => group.categoryName);
        const allCollapsed = categoryNames.every((name) =>
          closedCategories.has(`${sectionKey}:${name}`),
        );
        const sectionOpen = isSearching || openSections[sectionKey];
        return (
          <SectionBanner $accent={accent}>
            <SectionToggleButton
              type="button"
              $accent={accent}
              $open={sectionOpen}
              onClick={() => toggleSection(sectionKey)}
              aria-expanded={sectionOpen}
            >
              <ChevronIcon />
              {`${label} (${itemCount})`}
            </SectionToggleButton>
            {!isSearching && openSections[sectionKey] && (
              <>
                <IconButton
                  icon={CollapseAllIcon}
                  open={!allCollapsed}
                  accent={accent}
                  altName={t(
                    allCollapsed
                      ? "item.expandAllCategories"
                      : "item.collapseAllCategories",
                    { section: label },
                  )}
                  clicked={() => toggleAllInSection(sectionKey, categoryNames)}
                />
                {sectionKey === "done" && deletableIds.length > 0 && (
                  <IconButton
                    icon={DeleteIcon}
                    accent={accent}
                    altName={t("item.clearDone")}
                    clicked={() => onClearDone(deletableIds)}
                  />
                )}
              </>
            )}
          </SectionBanner>
        );
      };
```

- [ ] Wire the filtered counts into the banner calls, force sections open while searching, and add the no-results message (currently lines 331-380, the return block):

Find:
```js
      return (
        <div>
          <DeleteModal
            visible={isDeleteModalVisible}
            confirm={confirmDelete}
            cancel={cancelDelete}
            listItemDeleting={listItems[listItemDeletingKey]}
          />
          <DeleteModal
            visible={isClearDoneModalVisible}
            confirm={confirmClearDone}
            cancel={cancelClearDone}
            caption={t("item.clearDoneCaption")}
            countLabel={t("item.clearDoneCountLabel", {
              count: clearDoneCount,
            })}
            warning={
              clearDoneUncataloguedNames.length > 0
                ? t("item.clearDoneWarning", {
                    items: clearDoneUncataloguedNames.join(", "),
                  })
                : undefined
            }
          />
          {triggerRow}
          {activeGroups.length > 0 &&
            renderSectionBanner(
              "active",
              "ink",
              t("item.activeHeading"),
              activeGroups,
              Object.keys(activeItems).length,
              [],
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
                deletableDoneIds,
              )}
              {openSections.done && renderGroups(doneGroups, "done")}
            </>
          )}
        </div>
      );
```

Replace with:
```js
      return (
        <div>
          <DeleteModal
            visible={isDeleteModalVisible}
            confirm={confirmDelete}
            cancel={cancelDelete}
            listItemDeleting={listItems[listItemDeletingKey]}
          />
          <DeleteModal
            visible={isClearDoneModalVisible}
            confirm={confirmClearDone}
            cancel={cancelClearDone}
            caption={t("item.clearDoneCaption")}
            countLabel={t("item.clearDoneCountLabel", {
              count: clearDoneCount,
            })}
            warning={
              clearDoneUncataloguedNames.length > 0
                ? t("item.clearDoneWarning", {
                    items: clearDoneUncataloguedNames.join(", "),
                  })
                : undefined
            }
          />
          {triggerRow}
          {isSearching &&
            activeGroups.length === 0 &&
            doneGroups.length === 0 && (
              <EmptyMessage>{t("item.noSearchResults")}</EmptyMessage>
            )}
          {activeGroups.length > 0 &&
            renderSectionBanner(
              "active",
              "ink",
              t("item.activeHeading"),
              activeGroups,
              activeItemCount,
              [],
            )}
          {(isSearching || openSections.active) &&
            renderGroups(activeGroups, "active")}
          {doneGroups.length > 0 && (
            <>
              {renderSectionBanner(
                "done",
                "fresh",
                t("item.doneHeading"),
                doneGroups,
                doneItemCount,
                deletableDoneIds,
              )}
              {(isSearching || openSections.done) &&
                renderGroups(doneGroups, "done")}
            </>
          )}
        </div>
      );
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npx vitest run src/components/lists/ListOfItems.test.jsx`
Expected: PASS — all tests, old and new, green.

- [ ] **Step 6: Run the full unit suite and lint**

Run: `npm test`
Expected: PASS, no regressions elsewhere.

Run: `npm run lint`
Expected: 0 errors (pre-existing unrelated warnings in other files are fine — do not fix those).

- [ ] **Step 7: Commit**

```bash
git add src/components/lists/ListOfItems.jsx src/components/lists/ListOfItems.test.jsx src/locales/sk.json src/locales/en.json
git commit -m "feat: filter Active/Done items in place by a searchQuery prop on ListOfItems"
```

---

## Task 3: Header search toggle in `ListDetailsPage`

**Files:**
- Modify: `src/components/ui/icons.jsx`
- Modify: `src/components/ui/Input.jsx`
- Modify: `src/pages/ListDetailsPage.jsx`
- Modify: `src/pages/ListDetailsPage.test.jsx`
- Modify: `src/locales/sk.json`
- Modify: `src/locales/en.json`

**Interfaces:**
- Consumes: `ListOfItems`'s `searchQuery` prop (Task 2).
- Produces: no new exports consumed by later tasks — this is the top of the chain (the header is the entry point a user interacts with).

### Step 1: Add the `SearchIcon`

- [ ] Append to the end of `src/components/ui/icons.jsx` (after the `CheckMark` function, currently ending at line 255):

```js

export function SearchIcon(props) {
  return (
    <svg {...base} {...props}>
      <circle cx="8.5" cy="8.5" r="5" stroke="currentColor" strokeWidth="1.6" />
      <path
        d="M16 16l-3.8-3.8"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}
```

No test needed — icons aren't unit-tested individually in this codebase (there is no `icons.test.jsx`); it's exercised indirectly through the header tests below.

### Step 2: Add `autoFocus` support to `Input`

- [ ] Modify `src/components/ui/Input.jsx`:

Find:
```jsx
function Input({ type, placeholder, value, inputChanged }) {
  return (
    <InputElement
      type={type}
      placeholder={placeholder}
      value={value}
      onChange={inputChanged}
    />
  );
}
```

Replace with:
```jsx
function Input({ type, placeholder, value, inputChanged, autoFocus }) {
  return (
    <InputElement
      type={type}
      placeholder={placeholder}
      value={value}
      onChange={inputChanged}
      // eslint-disable-next-line jsx-a11y/no-autofocus
      autoFocus={autoFocus}
    />
  );
}
```

### Step 3: Add the `list.search` / `list.searchPlaceholder` i18n keys

- [ ] In `src/locales/sk.json`, after the `"list.backToAll"` line (currently line 62), add:

```json
  "list.search": "Hľadať v zozname",
  "list.searchPlaceholder": "Hľadať položku...",
```

- [ ] In `src/locales/en.json`, after the `"list.backToAll"` line (currently line 62), add:

```json
  "list.search": "Search list",
  "list.searchPlaceholder": "Search items...",
```

### Step 4: Write the failing header tests

- [ ] Add a new describe block to `src/pages/ListDetailsPage.test.jsx`, right after the existing `"shows share, delete and edit icons for the owner"` test (currently ending at line 257, right before `describe("ListDetailsPage list deletion", ...)` at line 259):

```js

  describe("ListDetailsPage list search", () => {
    function setup(items) {
      useAuth.mockReturnValue({
        user: { uid: "user-1", email: "alice@example.com" },
      });
      useLists.mockReturnValue({
        ...baseLists,
        lists: { list1: LIST },
        items,
        findListBySlug: findListBySlugFor({ list1: LIST }),
      });
      useCatalog.mockReturnValue(baseCatalog);
      useNavigate.mockReturnValue(vi.fn());
      renderAt("/list-editor/user-1/nakup");
    }

    it("swaps the list name heading for a search input, and hides edit/share/delete, when the search icon is clicked", async () => {
      setup({ item1: { listItemText: "Mlieko", listItemDone: false } });

      expect(
        screen.getByText("Nákup", { selector: "h1" }),
      ).toBeInTheDocument();

      await userEvent.click(screen.getByLabelText("Hľadať v zozname"));

      expect(
        screen.queryByText("Nákup", { selector: "h1" }),
      ).not.toBeInTheDocument();
      expect(
        screen.getByPlaceholderText("Hľadať položku..."),
      ).toBeInTheDocument();
      expect(
        screen.queryByLabelText("Zdieľať zoznam"),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByLabelText("Zmazať zoznam"),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByLabelText("Upraviť názov zoznamu"),
      ).not.toBeInTheDocument();
    });

    it("filters the item list as the user types in the search input", async () => {
      setup({
        item1: { listItemText: "Mlieko", listItemDone: false },
        item2: { listItemText: "Chlieb", listItemDone: false },
      });

      await userEvent.click(screen.getByLabelText("Hľadať v zozname"));
      await userEvent.type(
        screen.getByPlaceholderText("Hľadať položku..."),
        "chl",
      );

      expect(screen.getByText("Chlieb")).toBeInTheDocument();
      expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
    });

    it("closes the search and restores the heading, clearing the query, when the search icon is clicked again", async () => {
      setup({
        item1: { listItemText: "Mlieko", listItemDone: false },
        item2: { listItemText: "Chlieb", listItemDone: false },
      });

      await userEvent.click(screen.getByLabelText("Hľadať v zozname"));
      await userEvent.type(
        screen.getByPlaceholderText("Hľadať položku..."),
        "chl",
      );
      await userEvent.click(screen.getByLabelText("Hľadať v zozname"));

      expect(
        screen.getByText("Nákup", { selector: "h1" }),
      ).toBeInTheDocument();
      expect(screen.getByText("Mlieko")).toBeInTheDocument();
      expect(screen.getByText("Chlieb")).toBeInTheDocument();
    });
  });
```

This describe block is nested inside the existing `describe("ListDetailsPage valid list", ...)` block (it uses that outer block's `LIST` constant, matching the sibling `describe("ListDetailsPage list deletion", ...)` block right after it) — indent it accordingly (two extra spaces, as shown).

- [ ] **Step 5: Run the test to verify it fails**

Run: `npx vitest run src/pages/ListDetailsPage.test.jsx`
Expected: FAIL — no element with label "Hľadať v zozname" exists yet.

### Step 6: Implement the header toggle in `ListDetailsPage.jsx`

- [ ] Update the icon/component imports (currently lines 22-29):

Find:
```js
import IconButton from "../components/ui/IconButton";
import Spinner from "../components/ui/Spinner";
import {
  BackIcon,
  DeleteIcon,
  EditIcon,
  ShareIcon,
} from "../components/ui/icons";
```

Replace with:
```js
import IconButton from "../components/ui/IconButton";
import Input from "../components/ui/Input";
import Spinner from "../components/ui/Spinner";
import {
  BackIcon,
  DeleteIcon,
  EditIcon,
  SearchIcon,
  ShareIcon,
} from "../components/ui/icons";
```

- [ ] Add a styled wrapper for the search input so it fills the header row the same way `ListNameHeading` does (currently lines 62-67, right after `OwnerTag`):

Find:
```js
const OwnerTag = styled.span`
  font-size: 0.78rem;
  font-weight: 400;
  color: ${(props) => props.theme.colors.textMuted};
  margin-left: 4px;
`;
```

Replace with:
```js
const OwnerTag = styled.span`
  font-size: 0.78rem;
  font-weight: 400;
  color: ${(props) => props.theme.colors.textMuted};
  margin-left: 4px;
`;

const SearchInputWrapper = styled.div`
  flex: 1;
  min-width: 0;
`;
```

- [ ] Add the new state, right after `clearingDoneIds` (currently line 241):

Find:
```js
  const [clearingDoneIds, setClearingDoneIds] = useState(null);
```

Replace with:
```js
  const [clearingDoneIds, setClearingDoneIds] = useState(null);
  const [isSearchingList, setIsSearchingList] = useState(false);
  const [listSearchQuery, setListSearchQuery] = useState("");
```

- [ ] Add the toggle handler, right after `handleRemoveShare` and before the `// ---- Render ----` comment (currently lines 612-619):

Find:
```js
  const handleRemoveShare = async (listId, uid) => {
    try {
      await removeShare(listId, uid);
    } catch (err) {
      setLocalError(err.message);
    }
  };

  // ---- Render ----
```

Replace with:
```js
  const handleRemoveShare = async (listId, uid) => {
    try {
      await removeShare(listId, uid);
    } catch (err) {
      setLocalError(err.message);
    }
  };

  // ---- List search ----

  const toggleListSearch = () => {
    if (isSearchingList) {
      setIsSearchingList(false);
      setListSearchQuery("");
    } else {
      setIsSearchingList(true);
    }
  };

  // ---- Render ----
```

- [ ] Update the `HeaderRow` JSX (currently lines 634-667):

Find:
```jsx
      <HeaderRow>
        <IconButton
          icon={BackIcon}
          altName={t("list.backToAll")}
          clicked={() => navigate("/list-editor")}
        />
        <ListNameHeading>
          {list.listName}
          {!isCurrentListOwner && ownerNicknames[list.ownerId] && (
            <OwnerTag>({ownerNicknames[list.ownerId]})</OwnerTag>
          )}
        </ListNameHeading>
        {isCurrentListOwner && (
          <IconButton
            icon={EditIcon}
            altName={t("list.renameTitle")}
            clicked={listUpdateClickHandler}
          />
        )}
        {isCurrentListOwner && (
          <IconButton
            icon={ShareIcon}
            altName={t("list.share")}
            clicked={() => setIsSharing(true)}
          />
        )}
        {isCurrentListOwner && (
          <IconButton
            icon={DeleteIcon}
            altName={t("list.delete")}
            clicked={listDeleteClickHandler}
          />
        )}
      </HeaderRow>
```

Replace with:
```jsx
      <HeaderRow>
        <IconButton
          icon={BackIcon}
          altName={t("list.backToAll")}
          clicked={() => navigate("/list-editor")}
        />
        {isSearchingList ? (
          <SearchInputWrapper>
            <Input
              type="search"
              placeholder={t("list.searchPlaceholder")}
              value={listSearchQuery}
              inputChanged={(e) => setListSearchQuery(e.target.value)}
              autoFocus
            />
          </SearchInputWrapper>
        ) : (
          <ListNameHeading>
            {list.listName}
            {!isCurrentListOwner && ownerNicknames[list.ownerId] && (
              <OwnerTag>({ownerNicknames[list.ownerId]})</OwnerTag>
            )}
          </ListNameHeading>
        )}
        <IconButton
          icon={SearchIcon}
          altName={t("list.search")}
          clicked={toggleListSearch}
        />
        {!isSearchingList && isCurrentListOwner && (
          <IconButton
            icon={EditIcon}
            altName={t("list.renameTitle")}
            clicked={listUpdateClickHandler}
          />
        )}
        {!isSearchingList && isCurrentListOwner && (
          <IconButton
            icon={ShareIcon}
            altName={t("list.share")}
            clicked={() => setIsSharing(true)}
          />
        )}
        {!isSearchingList && isCurrentListOwner && (
          <IconButton
            icon={DeleteIcon}
            altName={t("list.delete")}
            clicked={listDeleteClickHandler}
          />
        )}
      </HeaderRow>
```

- [ ] Pass the query down to `ListOfItems` (currently lines 827-830):

Find:
```jsx
      <ListOfItems
        currentListName={list.listName}
        listItems={items}
        categories={categories}
```

Replace with:
```jsx
      <ListOfItems
        currentListName={list.listName}
        searchQuery={listSearchQuery}
        listItems={items}
        categories={categories}
```

- [ ] **Step 7: Run the tests to verify they pass**

Run: `npx vitest run src/pages/ListDetailsPage.test.jsx`
Expected: PASS — all tests, old and new, green.

- [ ] **Step 8: Run the full unit suite and lint**

Run: `npm test`
Expected: PASS, no regressions.

Run: `npm run lint`
Expected: 0 errors.

- [ ] **Step 9: Commit**

```bash
git add src/components/ui/icons.jsx src/components/ui/Input.jsx src/pages/ListDetailsPage.jsx src/pages/ListDetailsPage.test.jsx src/locales/sk.json src/locales/en.json
git commit -m "feat: add header search toggle to ListDetailsPage, wired to ListOfItems"
```

---

## Task 4: E2E coverage, version bump, final verification

**Files:**
- Create: `e2e/list-item-search.spec.js`
- Modify: `package.json`

**Interfaces:**
- Consumes: the full feature from Tasks 1-3, exercised against `dev:mock` seed data (`src/services/mockStore.js`) — specifically the "Nákup" list (owned by Alice), which seeds: `Chlieb` (active, categoryId → "Pekáreň"), `Vajcia` (active, no category → groups under "Nezaradené"), `Mlieko` (done, no category → groups under "Nezaradené").
- Produces: nothing consumed by later tasks — this is the last task.

- [ ] **Step 1: Write the e2e spec**

Create `e2e/list-item-search.spec.js`:

```js
import { test, expect } from "@playwright/test";
import { ALICE, login } from "./helpers.js";

test.describe("list item search", () => {
  test("filters items by text and by category name, and restores prior collapse state on clear", async ({
    page,
  }) => {
    await login(page, ALICE);
    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    // Collapse the "Pekáreň" category (contains Chlieb) before searching.
    await page.getByRole("button", { name: /^Pekáreň/ }).click();
    await expect(page.getByText("Chlieb", { exact: true })).toHaveCount(0);

    await page.getByRole("button", { name: "Hľadať v zozname" }).click();
    await page.getByPlaceholder("Hľadať položku...").fill("Vajcia");

    await expect(page.getByText("Vajcia", { exact: true })).toBeVisible();
    await expect(page.getByText("Chlieb", { exact: true })).toHaveCount(0);
    await expect(page.getByText("Mlieko", { exact: true })).toHaveCount(0);

    // Searching by category name surfaces every item in it, including the
    // manually collapsed "Pekáreň" category.
    await page.getByPlaceholder("Hľadať položku...").fill("Pekáreň");
    await expect(page.getByText("Chlieb", { exact: true })).toBeVisible();
    await expect(page.getByText("Vajcia", { exact: true })).toHaveCount(0);

    // Closing search (same icon) clears the query and restores the prior
    // manual collapse of "Pekáreň".
    await page.getByRole("button", { name: "Hľadať v zozname" }).click();

    await expect(page.getByText("Vajcia", { exact: true })).toBeVisible();
    await expect(page.getByText("Chlieb", { exact: true })).toHaveCount(0);
  });
});
```

- [ ] **Step 2: Run the e2e spec**

Run: `npx playwright test e2e/list-item-search.spec.js`
Expected: PASS (both desktop and mobile projects).

If it fails, check the dev:mock server output in the test's error context first (`playwright-report/` or the inline trace) before changing assertions — a failure here most likely means a real behavior gap in Task 2/3, not a wrong test.

### Step 3: Version bump

- [ ] Check the current version in `package.json`, then bump the patch number by one (e.g. if it reads `"version": "0.22.54"`, change it to `"0.22.55"`). Read the file first to get the exact current value — do not assume it matches this plan's examples, since other PRs may have merged since this plan was written.

### Step 4: Final full verification

- [ ] Run: `npm test`
Expected: PASS, full suite.

- [ ] Run: `npm run lint`
Expected: 0 errors.

- [ ] Run: `npx playwright test`
Expected: PASS, full suite (no regressions in unrelated specs).

- [ ] **Step 5: Commit**

```bash
git add e2e/list-item-search.spec.js package.json
git commit -m "test: add e2e coverage for list-item search; bump version"
```

---

## Self-Review Notes

- **Spec coverage:** Header UI toggle (Task 3) ✓, filtering logic + match scope + auto-expand + hidden icons + filtered counts + no-results (Task 2) ✓, i18n keys `list.search`/`list.searchPlaceholder`/`item.noSearchResults` (Tasks 2-3) ✓, unit test for `filterItemGroups` (Task 1) ✓, component tests for both files (Tasks 2-3) ✓, e2e (Task 4) ✓, version bump (Task 4) ✓, no schema/Firestore changes (nothing in any task touches `firestore.rules` or adds a Firestore call) ✓.
- **Placeholder scan:** none found — every step has literal, complete code.
- **Type consistency:** `searchQuery` prop name and default (`""`) match between Task 2's `ListOfItems` and Task 3's `ListDetailsPage` passthrough. `filterItemGroups(groups, query)` signature matches between Task 1's implementation/test and Task 2's two call sites.
