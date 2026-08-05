# Add item directly from a category header (Issue #124) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a user click an add-item icon on any active-section category header (including "Nezaradené") to create a new item pre-targeted at that category, skipping the `AssignItemCategoryModal` prompt.

**Architecture:** `groupListItemsByCategory` gains a `categoryId` field per group. `ListOfItems` renders an `AddIcon` `IconButton` next to each active-section category header and calls a new `onAddItemToCategory(categoryId, categoryName)` prop. `ListDetailsPage` stores the clicked category in new `presetCategory` state, opens the existing `ListEditorForm` modal with the catalog-picker/autocomplete props hidden, and on submit resolves/creates the catalog entry (mirroring `handleConfirmCategoryAssignment`) before calling `createItem` directly — bypassing `pendingCategoryAssignment` entirely.

**Tech Stack:** React 18, styled-components, react-i18next, Vitest + Testing Library, Playwright e2e.

## Global Constraints

- All UI strings are in Slovak; new i18n keys go in both `src/locales/sk.json` and `src/locales/en.json`.
- Design tokens (colors, spacing) come from `src/theme.js` — never hardcode.
- Add-item affordance appears only on **active**-section category headers, never on done-section headers.
- While the preset-category form is open, hide the catalog-picker icon and catalog-item autocomplete (pass `undefined` for `onOpenCatalogPicker` / `onPickCatalogItem`).
- Duplicate-item and minimum-length validation are unchanged and still apply to preset-category submissions.
- This PR bumps `package.json`'s version (currently `0.21.1` — bump the patch segment to `0.21.2`) in the same commit as the feature change.

---

### Task 1: `groupListItemsByCategory` returns `categoryId` per group

**Files:**
- Modify: `src/components/lists/groupListItemsByCategory.js`
- Test: `src/components/lists/groupListItemsByCategory.test.js`

**Interfaces:**
- Produces: `groupListItemsByCategory(items, categories, uncategorizedLabel)` now returns `{ categoryName: string, categoryId: string | undefined, entries: Array<{id, item}> }[]` — the `categoryId` field is new; `categoryName` and `entries` are unchanged. `categoryId` is the real category's `id` for a resolved category, and `undefined` for the "Nezaradené" bucket (including items whose `categoryId` no longer resolves to any category).

- [ ] **Step 1: Write the failing tests**

Add these two tests to `src/components/lists/groupListItemsByCategory.test.js` (inside the existing `describe("groupListItemsByCategory", ...)` block, after the last test):

```js
  it("includes the resolved category's id in each group", () => {
    const items = {
      item1: {
        listItemText: "Mlieko",
        listItemDone: false,
        categoryId: "cat-1",
      },
    };

    const groups = groupListItemsByCategory(items, CATEGORIES, "Nezaradené");

    expect(groups[0].categoryId).toBe("cat-1");
  });

  it("returns undefined categoryId for the uncategorized bucket", () => {
    const items = {
      item1: { listItemText: "Banán", listItemDone: false },
    };

    const groups = groupListItemsByCategory(items, CATEGORIES, "Nezaradené");

    expect(groups[0].categoryId).toBeUndefined();
  });
```

Also update every existing `expect(groups).toEqual([...])` assertion in this file to include the new `categoryId` field, so they keep passing once the field is added. There are five such assertions (lines ~22-28, ~37-43, ~56-62, ~75-81, ~122-128 in the current file). For each, add `categoryId: "cat-1"` (or the matching id) or `categoryId: undefined` alongside the existing `categoryName`/`entries` keys. Example for the first one:

```js
    expect(groups).toEqual([
      {
        categoryName: "Mliečne",
        categoryId: "cat-1",
        entries: [{ id: "item1", item: items.item1 }],
      },
    ]);
```

Do the same for the "deleted-cat" test (`categoryId: undefined`), the "system category" test (`categoryId: "cat-3"`), and the "done items" test (`categoryId: "cat-1"`). The "uncategorized" test (`categoryId: undefined`) already matches the pattern above.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/components/lists/groupListItemsByCategory.test.js`
Expected: FAIL — `toEqual` mismatches because `categoryId` is missing from the actual output, and the two new tests get `undefined` where they expect a real id (or vice versa is fine too, since the field doesn't exist yet — either way, FAIL).

- [ ] **Step 3: Implement**

Replace the full contents of `src/components/lists/groupListItemsByCategory.js` with:

```js
export default function groupListItemsByCategory(
  items,
  categories,
  uncategorizedLabel,
) {
  const categoryById = new Map(categories.map((c) => [c.id, c]));
  const groups = new Map();

  Object.entries(items).forEach(([id, item]) => {
    const category = item.categoryId && categoryById.get(item.categoryId);
    const categoryName = category ? category.name : uncategorizedLabel;
    const categoryId = category ? category.id : undefined;

    if (!groups.has(categoryName)) groups.set(categoryName, { categoryId, entries: [] });
    groups.get(categoryName).entries.push({ id, item });
  });

  return [...groups.entries()]
    .sort(([a], [b]) =>
      a.localeCompare(b, "sk", { numeric: true, sensitivity: "accent" }),
    )
    .map(([categoryName, { categoryId, entries }]) => ({
      categoryName,
      categoryId,
      entries: entries.sort((a, b) =>
        a.item.listItemText.localeCompare(b.item.listItemText, "sk", {
          numeric: true,
          sensitivity: "accent",
        }),
      ),
    }));
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/components/lists/groupListItemsByCategory.test.js`
Expected: PASS (all tests, including the two new ones)

- [ ] **Step 5: Commit**

```bash
git add src/components/lists/groupListItemsByCategory.js src/components/lists/groupListItemsByCategory.test.js
git commit -m "feat: return categoryId per group from groupListItemsByCategory"
```

---

### Task 2: i18n key for the category add-item button

**Files:**
- Modify: `src/locales/sk.json`
- Modify: `src/locales/en.json`

**Interfaces:**
- Produces: translation key `item.addToCategory`, interpolated with `{{category}}`.

- [ ] **Step 1: Add the key to `src/locales/sk.json`**

Find line 23 (`"item.pickFromCatalog": "Vybrať z katalógu",`) and add a new line immediately after it:

```json
  "item.addToCategory": "Pridať položku do kategórie {{category}}",
```

- [ ] **Step 2: Add the matching key to `src/locales/en.json`**

Find the corresponding `"item.pickFromCatalog": "Choose from catalog",` line and add immediately after it:

```json
  "item.addToCategory": "Add item to category {{category}}",
```

- [ ] **Step 3: Verify both JSON files are still valid**

Run: `node -e "JSON.parse(require('fs').readFileSync('src/locales/sk.json'))" && node -e "JSON.parse(require('fs').readFileSync('src/locales/en.json'))" && echo OK`
Expected: `OK` printed, no errors

- [ ] **Step 4: Commit**

```bash
git add src/locales/sk.json src/locales/en.json
git commit -m "feat: add item.addToCategory i18n key"
```

---

### Task 3: `ListOfItems` renders the add-to-category button on active headers

**Files:**
- Modify: `src/components/lists/ListOfItems.jsx`
- Test: `src/components/lists/ListOfItems.test.jsx`

**Interfaces:**
- Consumes: `groupListItemsByCategory` groups now include `categoryId` (Task 1). `AddIcon` from `../ui/icons` (already exported, used by `CategoryGroup.jsx`).
- Produces: new prop `onAddItemToCategory(categoryId, categoryName)` on `ListOfItems`. Renders an `IconButton` with `icon={AddIcon}`, `altName={t("item.addToCategory", { category: categoryName })}`, next to each **active**-section category header only.

- [ ] **Step 1: Write the failing tests**

Add this new `describe` block to `src/components/lists/ListOfItems.test.jsx`, after the existing `describe("ListOfItems category grouping", ...)` block:

```js
describe("ListOfItems add-item-to-category button", () => {
  const CATEGORIES = [
    { id: "cat-1", name: "Mliečne", createdBy: "test-uid", isSystem: false },
  ];

  it("renders an add-item button on an active category heading", () => {
    const listItems = {
      item1: { listItemText: "Mlieko", listItemDone: false, categoryId: "cat-1" },
    };

    renderListOfItems({ listItems, categories: CATEGORIES });

    expect(
      screen.getByRole("button", { name: "Pridať položku do kategórie Mliečne" }),
    ).toBeInTheDocument();
  });

  it("renders an add-item button on the Nezaradené active heading", () => {
    const listItems = { item1: { listItemText: "Banán", listItemDone: false } };

    renderListOfItems({ listItems, categories: CATEGORIES });

    expect(
      screen.getByRole("button", { name: "Pridať položku do kategórie Nezaradené" }),
    ).toBeInTheDocument();
  });

  it("does not render an add-item button on a done-section category heading", () => {
    const listItems = {
      item1: { listItemText: "Mlieko", listItemDone: true, categoryId: "cat-1" },
    };

    renderListOfItems({ listItems, categories: CATEGORIES });

    expect(
      screen.queryByRole("button", { name: "Pridať položku do kategórie Mliečne" }),
    ).not.toBeInTheDocument();
  });

  it("calls onAddItemToCategory with the category's id and name when clicked", async () => {
    const onAddItemToCategory = vi.fn();
    const listItems = {
      item1: { listItemText: "Mlieko", listItemDone: false, categoryId: "cat-1" },
    };

    renderListOfItems({ listItems, categories: CATEGORIES, onAddItemToCategory });

    await userEvent.click(
      screen.getByRole("button", { name: "Pridať položku do kategórie Mliečne" }),
    );

    expect(onAddItemToCategory).toHaveBeenCalledWith("cat-1", "Mliečne");
  });

  it("calls onAddItemToCategory with undefined categoryId for Nezaradené", async () => {
    const onAddItemToCategory = vi.fn();
    const listItems = { item1: { listItemText: "Banán", listItemDone: false } };

    renderListOfItems({ listItems, categories: CATEGORIES, onAddItemToCategory });

    await userEvent.click(
      screen.getByRole("button", { name: "Pridať položku do kategórie Nezaradené" }),
    );

    expect(onAddItemToCategory).toHaveBeenCalledWith(undefined, "Nezaradené");
  });
});
```

Also add `onAddItemToCategory: () => {}` as a default in `renderListOfItems`'s prop spread, right after `onOpenCatalogPicker`, so existing tests that don't care about this prop keep passing:

```js
        onOpenCatalogPicker={onOpenCatalogPicker}
        onAddItemToCategory={() => {}}
```

Wait — `renderListOfItems` spreads `{...props}` after its defaults, so tests that pass `onAddItemToCategory` in `props` will override the default. Add the default line shown above inside the `<ListOfItems ...>` JSX in `renderListOfItems`, right before `{...props}`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/components/lists/ListOfItems.test.jsx`
Expected: FAIL — the five new tests fail because the button doesn't exist yet / `onAddItemToCategory` is never called.

- [ ] **Step 3: Implement**

In `src/components/lists/ListOfItems.jsx`:

3a. Update the icon import (line 10) to include `AddIcon`:

```js
import { AddIcon, CatalogIcon, ChevronIcon, CollapseAllIcon } from "../ui/icons";
```

3b. Change `CategoryToggleButton`'s `width: 100%;` to `flex: 1;` (it becomes one side of a flex row):

```js
const CategoryToggleButton = styled.button`
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 1;
  background: none;
```

3c. Add a new styled wrapper for the header row, right after `CategoryToggleButton`'s closing backtick:

```js
const CategoryHeaderRow = styled.div`
  display: flex;
  align-items: center;
`;
```

3d. Add `onAddItemToCategory` to the component's prop list, right after `onOpenCatalogPicker`:

```js
  onOpenCatalogPicker,
  onAddItemToCategory,
  onOpenNotes,
```

3e. Update `renderGroups` to destructure `categoryId` from each group and wrap the header in `CategoryHeaderRow`, adding the button only for `sectionKey === "active"`:

```js
      const renderGroups = (groups, sectionKey) =>
        groups.map(({ categoryName, categoryId, entries }) => {
          const key = `${sectionKey}:${categoryName}`;
          const isOpen = !closedCategories.has(key);
          return (
            <div key={categoryName}>
              <CategoryHeaderRow>
                <CategoryToggleButton
                  type="button"
                  $open={isOpen}
                  onClick={() => toggleCategory(key)}
                  aria-expanded={isOpen}
                >
                  <ChevronIcon />
                  {`${categoryName} (${entries.length})`}
                </CategoryToggleButton>
                {sectionKey === "active" && (
                  <IconButton
                    icon={AddIcon}
                    altName={t("item.addToCategory", { category: categoryName })}
                    clicked={() => onAddItemToCategory(categoryId, categoryName)}
                  />
                )}
              </CategoryHeaderRow>
              {isOpen &&
                entries.map(({ id, item }) => {
```

(The rest of the `entries.map(...)` body is unchanged — only the header markup and the `groups.map` destructuring changed.)

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/components/lists/ListOfItems.test.jsx`
Expected: PASS (all tests, including the five new ones)

- [ ] **Step 5: Commit**

```bash
git add src/components/lists/ListOfItems.jsx src/components/lists/ListOfItems.test.jsx
git commit -m "feat: add add-item button to active category headers"
```

---

### Task 4: `ListDetailsPage` wires preset-category creation

**Files:**
- Modify: `src/pages/ListDetailsPage.jsx`
- Test: `src/pages/ListDetailsPage.test.jsx`

**Interfaces:**
- Consumes: `ListOfItems`'s new `onAddItemToCategory(categoryId, categoryName)` prop (Task 3); `useCatalog()`'s existing `isInCatalog(text)`, `saveToCatalog(text, categoryName)` (returns `categoryId` or `null` on failure); `useLists()`'s existing `createItem(text, categoryId)`.
- Produces: new state `presetCategory` (`null | { categoryId, categoryName }`), new handler `handleAddItemToCategoryClick(categoryId, categoryName)`.

- [ ] **Step 1: Write the failing tests**

Add this new `describe` block to `src/pages/ListDetailsPage.test.jsx`, after the existing `describe("ListDetailsPage item creation flows", ...)` block (which ends around line 630). Reuse that block's `LIST` constant and `setup` helper pattern by defining a local equivalent:

```js
describe("ListDetailsPage add item from category header", () => {
  const LIST = {
    listName: "Nákup",
    ownerId: "user-1",
    listSlug: "nakup",
    members: ["user-1"],
  };

  function setup(catalogOverrides = {}, listsOverrides = {}) {
    useAuth.mockReturnValue({ user: { uid: "user-1", email: "alice@example.com" } });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: LIST },
      items: {},
      findListBySlug: findListBySlugFor({ list1: LIST }),
      ...listsOverrides,
    });
    useCatalog.mockReturnValue({ ...baseCatalog, ...catalogOverrides });
    renderAt("/list-editor/user-1/nakup");
  }

  it("creates the item directly with the clicked category's id, skipping the assign-category modal", async () => {
    const createItem = vi.fn();
    const categories = [
      { id: "cat-1", name: "Mliečne", createdBy: "user-1", isSystem: false },
    ];
    setup(
      { isInCatalog: () => true, categories },
      {
        createItem,
        items: { item1: { listItemText: "Jogurt", listItemDone: false, categoryId: "cat-1" } },
      },
    );

    await userEvent.click(
      screen.getByRole("button", { name: "Pridať položku do kategórie Mliečne" }),
    );
    await userEvent.type(screen.getByRole("textbox"), "Maslo");
    await userEvent.click(screen.getByText("Pridať"));

    expect(screen.queryByPlaceholderText("Kategória")).not.toBeInTheDocument();
    expect(createItem).toHaveBeenCalledWith("Maslo", "cat-1");
  });

  it("submitting via Nezaradené creates the item with no categoryId and does not touch the catalog", async () => {
    const createItem = vi.fn();
    const saveToCatalog = vi.fn();
    setup(
      { isInCatalog: () => false, saveToCatalog },
      {
        createItem,
        items: { item1: { listItemText: "Banán", listItemDone: false } },
      },
    );

    await userEvent.click(
      screen.getByRole("button", { name: "Pridať položku do kategórie Nezaradené" }),
    );
    await userEvent.type(screen.getByRole("textbox"), "Hruška");
    await userEvent.click(screen.getByText("Pridať"));

    expect(saveToCatalog).not.toHaveBeenCalled();
    expect(createItem).toHaveBeenCalledWith("Hruška", undefined);
  });

  it("dual-writes to the catalog when the item text isn't already cataloged under a real category", async () => {
    const createItem = vi.fn();
    const saveToCatalog = vi.fn().mockResolvedValue("cat-1");
    const categories = [
      { id: "cat-1", name: "Mliečne", createdBy: "user-1", isSystem: false },
    ];
    setup(
      { isInCatalog: () => false, saveToCatalog, categories },
      {
        createItem,
        items: { item1: { listItemText: "Jogurt", listItemDone: false, categoryId: "cat-1" } },
      },
    );

    await userEvent.click(
      screen.getByRole("button", { name: "Pridať položku do kategórie Mliečne" }),
    );
    await userEvent.type(screen.getByRole("textbox"), "Maslo");
    await userEvent.click(screen.getByText("Pridať"));

    expect(saveToCatalog).toHaveBeenCalledWith("Maslo", "Mliečne");
    expect(createItem).toHaveBeenCalledWith("Maslo", "cat-1");
  });

  it("hides the catalog-picker icon and autocomplete while the preset-category form is open", async () => {
    const categories = [
      { id: "cat-1", name: "Mliečne", createdBy: "user-1", isSystem: false },
    ];
    setup(
      { isInCatalog: () => true, categories, catalogItems: [{ id: "ci-1", text: "Maslo", categoryId: "cat-1", createdBy: "user-1" }] },
      { items: { item1: { listItemText: "Jogurt", listItemDone: false, categoryId: "cat-1" } } },
    );

    await userEvent.click(
      screen.getByRole("button", { name: "Pridať položku do kategórie Mliečne" }),
    );

    expect(screen.queryByRole("button", { name: "Vybrať z katalógu" })).not.toBeInTheDocument();
    await userEvent.type(screen.getByRole("textbox"), "Maslo");
    expect(screen.queryByText("Maslo", { selector: "button" })).not.toBeInTheDocument();
  });

  it("leaves the form open and does not create the item if saveToCatalog fails", async () => {
    const createItem = vi.fn();
    const saveToCatalog = vi.fn().mockResolvedValue(null);
    const categories = [
      { id: "cat-1", name: "Mliečne", createdBy: "user-1", isSystem: false },
    ];
    setup(
      { isInCatalog: () => false, saveToCatalog, categories },
      {
        createItem,
        items: { item1: { listItemText: "Jogurt", listItemDone: false, categoryId: "cat-1" } },
      },
    );

    await userEvent.click(
      screen.getByRole("button", { name: "Pridať položku do kategórie Mliečne" }),
    );
    await userEvent.type(screen.getByRole("textbox"), "Maslo");
    await userEvent.click(screen.getByText("Pridať"));

    expect(createItem).not.toHaveBeenCalled();
    expect(screen.getByRole("textbox")).toBeInTheDocument();
  });
});
```

Note: the last test (`categoryId: "cat-1"` present in seeded `items.item1`) is needed so `ListOfItems` renders the "Mliečne" category heading in the active section for the button to exist; the same pattern is used in every test above where a real category's button must be clickable — always seed at least one active item already in that category (or, for the Nezaradené case, an item with no `categoryId`).

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/pages/ListDetailsPage.test.jsx`
Expected: FAIL — `onAddItemToCategory` isn't wired yet, so the "Pridať položku do kategórie ..." button doesn't call any handler / doesn't affect submission behavior (test setup itself will still find the button once Task 3 is merged in the same branch, but clicking it currently does nothing since `ListDetailsPage` doesn't pass `onAddItemToCategory` yet — `ListOfItems`' default prop is `undefined`, so clicking would throw. Confirm the failure is the expected "not a function" or assertion failure, not something unrelated).

- [ ] **Step 3: Implement**

In `src/pages/ListDetailsPage.jsx`:

3a. Add new state, right after `const [pendingCategoryAssignment, setPendingCategoryAssignment] = useState(null);` (around line 184):

```js
  const [presetCategory, setPresetCategory] = useState(null);
```

3b. Add the new handler in the "Item handlers" section, right after `cancelListItemEditingHandler` (around line 246):

```js
  const handleAddItemToCategoryClick = (categoryId, categoryName) => {
    setPresetCategory({ categoryId, categoryName });
    setIsCreatingListItem(true);
    setEditingItem(null);
    setDeletingItemId(null);
    setLocalError(null);
  };
```

3c. Update `cancelListItemEditingHandler` to also clear `presetCategory`:

```js
  const cancelListItemEditingHandler = (event) => {
    event.preventDefault();
    setIsCreatingListItem(false);
    setListItemText("");
    setEditingItem(null);
    setIsReassigningCategory(false);
    setPresetCategory(null);
    setLocalError(null);
  };
```

3d. Update `listItemFormSubmitHandler`'s create branch (the `else` branch, currently lines 216-236) to branch on `presetCategory`:

```js
    } else {
      if (!listItemText.trim()) {
        setLocalError(t("item.textRequired"));
        return;
      }
      if (isNameTooShort(listItemText)) {
        setLocalError(t("item.textTooShort"));
        return;
      }
      if (isDuplicateListItem(items, listItemText)) {
        setLocalError(t("item.duplicate"));
        return;
      }
      if (presetCategory) {
        const { categoryId: presetCategoryId, categoryName } = presetCategory;
        const categoryId =
          presetCategoryId && !isInCatalog(listItemText)
            ? await saveToCatalog(listItemText, categoryName)
            : presetCategoryId;
        if (presetCategoryId && !categoryId) return;
        await createItem(listItemText, categoryId);
        setPresetCategory(null);
        setListItemText("");
        setIsCreatingListItem(false);
        return;
      }
      setPendingCategoryAssignment({
        text: listItemText,
        alsoSaveToCatalog: !isInCatalog(listItemText),
        mode: "create",
      });
      setListItemText("");
      setIsCreatingListItem(false);
    }
```

3e. Update the `ListEditorForm` render (around line 562-587) to hide the catalog picker/autocomplete when `presetCategory` is set, matching the existing `isUpdating ? undefined : ...` style:

```js
            <ListEditorForm
              onSubmit={listItemFormSubmitHandler}
              updating={isUpdating}
              listItemUpdating={editingItem}
              listItemText={listItemText}
              onChange={(e) => {
                if (isUpdating) {
                  setEditingItem((prev) => ({
                    ...prev,
                    listItemText: e.target.value,
                  }));
                } else {
                  setListItemText(e.target.value);
                }
              }}
              submitButtonCaption={submitButtonCaption}
              onCancel={cancelListItemEditingHandler}
              catalogItems={catalogItems}
              onPickCatalogItem={
                isUpdating || presetCategory ? undefined : handlePickCatalogItemFromAutocomplete
              }
              onOpenCatalogPicker={
                isUpdating || presetCategory ? undefined : handleOpenCatalogPicker
              }
              onOpenMoveCategory={
                isUpdating ? () => setIsReassigningCategory(true) : undefined
              }
              errorMessage={isCatalogPickerVisible ? null : error}
            />
```

3f. Pass the new prop to `ListOfItems` (around line 616, right after `onOpenCatalogPicker={handleOpenCatalogPicker}`):

```js
        onOpenCatalogPicker={handleOpenCatalogPicker}
        onAddItemToCategory={handleAddItemToCategoryClick}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/pages/ListDetailsPage.test.jsx`
Expected: PASS (all tests, including the six new ones, and no regressions in the pre-existing item-creation-flow tests)

- [ ] **Step 5: Run the full unit test suite**

Run: `npm test -- --run`
Expected: PASS, no regressions anywhere

- [ ] **Step 6: Commit**

```bash
git add src/pages/ListDetailsPage.jsx src/pages/ListDetailsPage.test.jsx
git commit -m "feat: create items directly from a category header, skipping the assign-category modal"
```

---

### Task 5: E2E coverage and version bump

**Files:**
- Modify: `e2e/categoryid-on-item.spec.js`
- Modify: `package.json`

**Interfaces:**
- Consumes: the full feature from Tasks 1-4, exercised against `npm run dev:mock`'s seeded Alice account (`alice@example.com` / `Alice1234`), whose seed list "Nákup" has a "Chlieb" item under category "Pekáreň" (per the existing e2e specs read during planning).

- [ ] **Step 1: Add the e2e scenario**

Add this test to `e2e/categoryid-on-item.spec.js`, inside the existing `test.describe("categoryId on list items", ...)` block, after the last test:

```js
  test("clicking a category header's add button creates the item under that category, skipping the assign-category modal", async ({ page }) => {
    await openList(page);

    // "Chlieb" is seeded under "Pekáreň" — its category heading has an
    // add-item button once the active section renders.
    await page
      .getByRole("button", { name: "Pridať položku do kategórie Pekáreň" })
      .click();
    await page.fill("textarea", "Rožok");
    await page.getByRole("button", { name: "Pridať" }).click();

    // no assign-category prompt appears
    await expect(page.getByText(/do katalógu\?/)).not.toBeVisible();

    // "Rožok" lands under "Pekáreň"
    await expect(
      page.locator("text=Pekáreň").locator("xpath=..").getByText("Rožok"),
    ).toBeVisible();
  });

  test("clicking Nezaradené's add button creates the item with no category and no catalog entry", async ({ page }) => {
    await openList(page);
    await addNewItem(page, "Prvá neznáma vec");
    await page.getByRole("button", { name: "Preskočiť" }).click();

    // Nezaradené heading now exists with an add button
    await page
      .getByRole("button", { name: "Pridať položku do kategórie Nezaradené" })
      .click();
    await page.fill("textarea", "Druhá neznáma vec");
    await page.getByRole("button", { name: "Pridať" }).click();

    await expect(page.getByText(/do katalógu\?/)).not.toBeVisible();
    await expect(page.getByText("Druhá neznáma vec")).toBeVisible();

    // confirm no catalog entry was created for it: open the picker, it
    // should not appear under any category
    await page.getByLabel("Vybrať z katalógu").click();
    const picker = page.getByRole("dialog");
    await expect(
      picker.getByRole("button", { name: "Druhá neznáma vec" }),
    ).not.toBeVisible();
  });
```

- [ ] **Step 2: Run the e2e suite**

Run: `npm run test:e2e -- e2e/categoryid-on-item.spec.js`
Expected: PASS (all tests in the file, including the two new ones)

If either new test is flaky against the mock seed data (e.g. "Pekáreň" heading text collides with something else on the page), inspect `src/services/mockStore.js`'s seed data for Alice's "Nákup" list to confirm the exact seeded category/item names, and adjust the test's assumptions accordingly rather than changing the mock seed itself.

- [ ] **Step 3: Bump the version**

In `package.json`, change:

```json
  "version": "0.21.1",
```

to:

```json
  "version": "0.21.2",
```

- [ ] **Step 4: Run the full test suite one more time**

Run: `npm test -- --run && npm run lint`
Expected: PASS, no lint errors

- [ ] **Step 5: Commit**

```bash
git add e2e/categoryid-on-item.spec.js package.json
git commit -m "test: add e2e coverage for adding items from category headers; bump version to 0.21.2"
```

---

## Self-Review Notes

- **Spec coverage:** groupListItemsByCategory categoryId (Task 1) ✓; ListOfItems button + prop (Task 3) ✓; ListDetailsPage state/handler/submit-branch/cancel-clear/form-prop-hiding (Task 4) ✓; i18n key (Task 2) ✓; error handling / saveToCatalog-failure path (Task 4, last test) ✓; unit test coverage for all three files (Tasks 1, 3, 4) ✓; e2e scenario (Task 5) ✓; version bump (Task 5) ✓.
- **Type consistency:** `onAddItemToCategory(categoryId, categoryName)` signature is identical across Task 3 (producer) and Task 4 (consumer). `presetCategory` shape `{ categoryId, categoryName }` is used consistently in Task 4's handler, submit branch, and render.
