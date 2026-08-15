# Catalog search (Picker + Manage) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a search box to `CatalogPickerModal` and `CatalogManageModal` that flattens the "my/system categories" accordion into a matching cross-category list while a query is active.

**Architecture:** One new pure helper (`filterCatalogItems`) does the matching (item text OR owning category name, folded for case/diacritics), built on a new shared `foldForSearch` utility. Each modal keeps local `searchQuery` state (same pattern as their existing local `openSection`/`openCategoryId`) and swaps its accordion JSX for a flat result list while the trimmed query is non-empty. `CatalogManageModal`'s per-item row markup is extracted from `renderGroup`'s closure into a `renderItem(item, category)` function so both the grouped and flat views can render it.

**Tech Stack:** React 18, styled-components, react-i18next, Vitest + Testing Library, Playwright (`dev:mock`).

Full design spec: `docs/superpowers/specs/2026-08-15-catalog-search-design.md`.

## Global Constraints

- No new Firestore reads, no schema changes — search filters data the modals already load (per spec's Non-goals).
- `searchQuery` state stays local to each modal — do not lift it to `ListsContext`/`CatalogContext` (per spec's Per-modal UI behavior).
- `filterCatalogItems` is a pure function: an empty/whitespace query returns everything (unfiltered), sorted by text. Modals — not the helper — decide whether "searching" is active.
- Normalization is trim + lowercase + NFD diacritic-fold only — do **not** collapse internal whitespace (that's `normalizeNicknameKey`'s job, not this one), and do **not** refactor `CatalogContext.jsx`'s `normalizeForComparison` or `utils/nickname.js`'s `normalizeNicknameKey` to use the new utility — out of scope for this feature.
- Non-admins must never see system-category items in `CatalogManageModal` search results, matching the existing `showSystemSection = isAdmin` browse-view behavior.
- New i18n keys go in **both** `src/locales/sk.json` and `src/locales/en.json`.
- Every new/changed piece of behavior needs a test (unit, component, or e2e as specified per task) — no exceptions for "it's just UI wiring."
- Version bump (`package.json`) is included in the same PR as the feature, per standing project practice — done as the last step of this plan, pulling `main` fresh immediately before bumping to avoid colliding with another in-flight PR's bump.

---

## File Structure

- **Create** `src/utils/textNormalize.js` — exports `foldForSearch(s)`, the shared normalization helper.
- **Create** `src/utils/textNormalize.test.js` — unit tests for `foldForSearch`.
- **Create** `src/components/modals/filterCatalogItems.js` — pure filtering helper, sibling to `groupCatalogItemsByCategory.js`.
- **Create** `src/components/modals/filterCatalogItems.test.js` — unit tests for the filter helper.
- **Modify** `src/locales/en.json`, `src/locales/sk.json` — add `catalog.searchPlaceholder` (Task 3) and `catalog.noSearchResults` (Task 4).
- **Modify** `src/components/modals/CatalogPickerModal.jsx` — add search input + flat result view.
- **Modify** `src/components/modals/CatalogPickerModal.test.jsx` — add search-behavior tests.
- **Modify** `src/components/modals/CatalogManageModal.jsx` — extract `renderItem`, add search input + flat result view + empty state, apply the non-admin system-category exclusion.
- **Modify** `src/components/modals/CatalogManageModal.test.jsx` — add search-behavior tests.
- **Modify** `e2e/catalog-picker-counts.spec.js` — one new end-to-end search scenario.
- **Modify** `e2e/catalog-manage.spec.js` — one new end-to-end search scenario.
- **Modify** `package.json` — version bump (final step).

---

### Task 1: `foldForSearch` shared normalization utility

**Files:**
- Create: `src/utils/textNormalize.js`
- Test: `src/utils/textNormalize.test.js`

**Interfaces:**
- Produces: `export function foldForSearch(s: string): string` — trims, lowercases, NFD-normalizes, and strips combining diacritical marks (`̀`–`ͯ`). Does **not** collapse internal whitespace.

- [ ] **Step 1: Write the failing test**

Create `src/utils/textNormalize.test.js`:

```js
import { describe, expect, it } from "vitest";
import { foldForSearch } from "./textNormalize";

describe("foldForSearch", () => {
  it("lowercases", () => {
    expect(foldForSearch("MLIEKO")).toBe("mlieko");
  });

  it("trims leading and trailing whitespace", () => {
    expect(foldForSearch("  mlieko  ")).toBe("mlieko");
  });

  it("strips diacritics", () => {
    expect(foldForSearch("Mliečne")).toBe("mliecne");
    expect(foldForSearch("Pekáreň")).toBe("pekaren");
  });

  it("does not collapse internal whitespace", () => {
    expect(foldForSearch("mliečne  výrobky")).toBe("mliecne  vyrobky");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/utils/textNormalize.test.js`
Expected: FAIL — cannot resolve `./textNormalize` (module doesn't exist yet).

- [ ] **Step 3: Write minimal implementation**

Create `src/utils/textNormalize.js`:

```js
export function foldForSearch(s) {
  return s
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/utils/textNormalize.test.js`
Expected: PASS (4 tests)

- [ ] **Step 5: Commit**

```bash
git add src/utils/textNormalize.js src/utils/textNormalize.test.js
git commit -m "feat: add foldForSearch text-normalization utility"
```

---

### Task 2: `filterCatalogItems` shared filtering helper

**Files:**
- Create: `src/components/modals/filterCatalogItems.js`
- Test: `src/components/modals/filterCatalogItems.test.js`

**Interfaces:**
- Consumes: `foldForSearch(s: string): string` from Task 1 (`../../utils/textNormalize`).
- Produces: `export default function filterCatalogItems(items, categories, query)`. `items` is an array of `{ id, text, categoryId, ... }`. `categories` is an array of `{ id, name, ... }` — **this defines the scope**: an item whose `categoryId` doesn't match any category in the given list is dropped entirely (it has no "owning category" to match against or to display), regardless of whether its own text matches. Returns items whose own `text` OR their owning category's `name` contains `foldForSearch(query)`, sorted by `text` via `localeCompare`. Called by `CatalogPickerModal` and `CatalogManageModal` (Tasks 3–4), which pass a caller-scoped `categories` list to enforce their own visibility rules (e.g. non-admin excludes system categories).

- [ ] **Step 1: Write the failing test**

Create `src/components/modals/filterCatalogItems.test.js`:

```js
import { describe, expect, it } from "vitest";
import filterCatalogItems from "./filterCatalogItems";

const MLIECNE = {
  id: "cat-1",
  name: "Mliečne",
  createdBy: "alice",
  isSystem: false,
};
const PEKAREN = {
  id: "cat-2",
  name: "Pekáreň",
  createdBy: "alice",
  isSystem: false,
};
const CATEGORIES = [MLIECNE, PEKAREN];

const ITEMS = [
  { id: "1", text: "Mlieko", categoryId: "cat-1" },
  { id: "2", text: "Chlieb", categoryId: "cat-2" },
  { id: "3", text: "Jogurt", categoryId: "cat-1" },
];

describe("filterCatalogItems", () => {
  it("matches items whose own text contains the query", () => {
    expect(filterCatalogItems(ITEMS, CATEGORIES, "jog")).toEqual([ITEMS[2]]);
  });

  it("matches items whose owning category's name contains the query, even when the item text doesn't", () => {
    const result = filterCatalogItems(ITEMS, CATEGORIES, "mliec");
    expect(result).toEqual([ITEMS[2], ITEMS[0]]); // "Jogurt", "Mlieko" - sorted by text
  });

  it("is case- and diacritic-insensitive", () => {
    expect(filterCatalogItems(ITEMS, CATEGORIES, "MLIEKO")).toEqual([
      ITEMS[0],
    ]);
    expect(filterCatalogItems(ITEMS, CATEGORIES, "mliecne")).toEqual([
      ITEMS[2],
      ITEMS[0],
    ]);
  });

  it("returns everything, sorted by text, for an empty query", () => {
    expect(filterCatalogItems(ITEMS, CATEGORIES, "")).toEqual([
      ITEMS[1], // Chlieb
      ITEMS[2], // Jogurt
      ITEMS[0], // Mlieko
    ]);
  });

  it("returns everything for a whitespace-only query (it's a pure function - callers decide what counts as 'searching')", () => {
    expect(filterCatalogItems(ITEMS, CATEGORIES, "   ")).toHaveLength(3);
  });

  it("excludes items whose category isn't in the given categories list", () => {
    expect(filterCatalogItems(ITEMS, [MLIECNE], "")).toEqual([
      ITEMS[2], // Jogurt
      ITEMS[0], // Mlieko
    ]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/components/modals/filterCatalogItems.test.js`
Expected: FAIL — cannot resolve `./filterCatalogItems`.

- [ ] **Step 3: Write minimal implementation**

Create `src/components/modals/filterCatalogItems.js`:

```js
import { foldForSearch } from "../../utils/textNormalize";

export default function filterCatalogItems(items, categories, query) {
  const normalizedQuery = foldForSearch(query);
  const categoryById = new Map(
    categories.map((category) => [category.id, category]),
  );

  return items
    .map((item) => ({ item, category: categoryById.get(item.categoryId) }))
    .filter(({ category }) => category)
    .filter(
      ({ item, category }) =>
        foldForSearch(item.text).includes(normalizedQuery) ||
        foldForSearch(category.name).includes(normalizedQuery),
    )
    .map(({ item }) => item)
    .sort((a, b) => a.text.localeCompare(b.text));
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/components/modals/filterCatalogItems.test.js`
Expected: PASS (6 tests)

- [ ] **Step 5: Commit**

```bash
git add src/components/modals/filterCatalogItems.js src/components/modals/filterCatalogItems.test.js
git commit -m "feat: add filterCatalogItems shared search-filtering helper"
```

---

### Task 3: `CatalogPickerModal` search UI

**Files:**
- Modify: `src/locales/en.json:108` (insert after `catalog.systemCatalog`)
- Modify: `src/locales/sk.json:108` (insert after `catalog.systemCatalog`)
- Modify: `src/components/modals/CatalogPickerModal.jsx`
- Test: `src/components/modals/CatalogPickerModal.test.jsx`

**Interfaces:**
- Consumes: `filterCatalogItems(items, categories, query)` from Task 2 (`./filterCatalogItems`); `Input` from `../ui/Input` (props: `type`, `placeholder`, `value`, `inputChanged`).
- Produces: no new exports — this is purely internal UI wiring in `CatalogPickerModal`.

- [ ] **Step 1: Add the i18n key**

In `src/locales/en.json`, after line 108 (`"catalog.systemCatalog": "System catalog",`):

```json
  "catalog.searchPlaceholder": "Search catalog",
```

In `src/locales/sk.json`, after line 108 (`"catalog.systemCatalog": "Systémový katalóg",`):

```json
  "catalog.searchPlaceholder": "Hľadať v katalógu",
```

- [ ] **Step 2: Write the failing tests**

In `src/components/modals/CatalogPickerModal.test.jsx`, add at the end of the `describe("CatalogPickerModal", ...)` block, just before its closing `});`:

```jsx
  it("shows a flat cross-category list of matches while searching, each with its category label", async () => {
    renderModal();
    await userEvent.type(
      screen.getByPlaceholderText("Hľadať v katalógu"),
      "Mliečne",
    );

    // Neither item's own text contains "Mliečne" - both match via their
    // owning category's name.
    expect(screen.getByText("Mlieko")).toBeInTheDocument();
    expect(screen.getByText("Jogurt")).toBeInTheDocument();
    expect(screen.queryByText("Chlieb")).not.toBeInTheDocument();
    expect(screen.getAllByText("Mliečne")).toHaveLength(2);
  });

  it("calls onPick when a search result is clicked", async () => {
    const onPick = renderModal();
    await userEvent.type(
      screen.getByPlaceholderText("Hľadať v katalógu"),
      "Jogurt",
    );

    await userEvent.click(screen.getByText("Jogurt"));

    expect(onPick).toHaveBeenCalledWith(CATALOG_ITEMS[2]);
  });

  it("reverts to the accordion when the search box is cleared", async () => {
    renderModal();
    const searchInput = screen.getByPlaceholderText("Hľadať v katalógu");
    await userEvent.type(searchInput, "Jogurt");
    expect(screen.queryByText(/^Môj katalóg/)).not.toBeInTheDocument();

    await userEvent.clear(searchInput);

    expect(screen.getByText(/^Môj katalóg/)).toBeInTheDocument();
    expect(screen.queryByText("Jogurt")).not.toBeInTheDocument();
  });
```

- [ ] **Step 3: Run tests to verify they fail**

Run: `npx vitest run src/components/modals/CatalogPickerModal.test.jsx`
Expected: FAIL — no element with placeholder "Hľadať v katalógu" exists yet.

- [ ] **Step 4: Implement the search UI**

In `src/components/modals/CatalogPickerModal.jsx`, add imports after the existing `groupCatalogItemsByCategory` import:

```jsx
import Input from "../ui/Input";
import filterCatalogItems from "./filterCatalogItems";
```

Add new styled components after the `ItemButton` definition (before `FooterRow`):

```jsx
const SearchRow = styled.div`
  margin-bottom: 12px;
`;

const SearchResults = styled.div`
  margin-bottom: 8px;
`;

const ResultRow = styled.div`
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
`;

const CategoryLabel = styled.span`
  font-size: 0.75rem;
  color: ${(props) => props.theme.colors.textMuted};
  flex-shrink: 0;
`;
```

Add `searchQuery` state next to the existing local state:

```jsx
  const [openSection, setOpenSection] = useState(null); // null | "my" | "system"
  const [openCategoryId, setOpenCategoryId] = useState(null);
  const [searchQuery, setSearchQuery] = useState("");
```

After the existing `myGroups`/`systemGroups` computation, add:

```jsx
  const categoryById = new Map(
    relevantCategories.map((category) => [category.id, category]),
  );
  const isSearching = searchQuery.trim().length > 0;
  const searchResults = isSearching
    ? filterCatalogItems(catalogItems, relevantCategories, searchQuery)
    : [];
```

Replace the render block (from `{myGroups.length > 0 && (` through the `systemGroups` block, right after the error text and before `<FooterRow>`) with:

```jsx
      <SearchRow>
        <Input
          type="search"
          placeholder={t("catalog.searchPlaceholder")}
          value={searchQuery}
          inputChanged={(e) => setSearchQuery(e.target.value)}
        />
      </SearchRow>
      {isSearching ? (
        <SearchResults>
          {searchResults.map((item) => (
            <ItemButton
              key={item.id}
              type="button"
              onClick={() => onPick(item)}
            >
              <ResultRow>
                <span>{item.text}</span>
                <CategoryLabel>
                  {categoryById.get(item.categoryId).name}
                </CategoryLabel>
              </ResultRow>
            </ItemButton>
          ))}
        </SearchResults>
      ) : (
        <>
          {myGroups.length > 0 && (
            <CatalogSection
              title={t("catalog.myCatalog")}
              count={myGroups.length}
              open={openSection === "my"}
              onToggle={() => toggleSection("my")}
            >
              {myGroups.map(renderGroup)}
            </CatalogSection>
          )}
          {systemGroups.length > 0 && (
            <CatalogSection
              title={t("catalog.systemCatalog")}
              count={systemGroups.length}
              open={openSection === "system"}
              onToggle={() => toggleSection("system")}
            >
              {systemGroups.map(renderGroup)}
            </CatalogSection>
          )}
        </>
      )}
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx vitest run src/components/modals/CatalogPickerModal.test.jsx`
Expected: PASS (all tests, including the 3 new ones)

- [ ] **Step 6: Run the full unit/component suite to check for regressions**

Run: `npm test`
Expected: PASS

- [ ] **Step 7: Commit**

```bash
git add src/locales/en.json src/locales/sk.json src/components/modals/CatalogPickerModal.jsx src/components/modals/CatalogPickerModal.test.jsx
git commit -m "feat: add catalog search to CatalogPickerModal"
```

---

### Task 4: `CatalogManageModal` search UI

**Files:**
- Modify: `src/locales/en.json` (insert after the line added by Task 3)
- Modify: `src/locales/sk.json` (insert after the line added by Task 3)
- Modify: `src/components/modals/CatalogManageModal.jsx`
- Test: `src/components/modals/CatalogManageModal.test.jsx`

**Interfaces:**
- Consumes: `filterCatalogItems(items, categories, query)` from Task 2. `Input` (already imported in this file).
- Produces: internal `renderItem(item, category, { showCategoryLabel } = {})` function, replacing the item-rendering closure that used to live inside `renderGroup`. `renderGroup` now calls `renderItem(item, category)` per item (default `showCategoryLabel: false`, unchanged grouped-view look). The new flat search view calls `renderItem(item, categoryById.get(item.categoryId), { showCategoryLabel: true })`.

- [ ] **Step 1: Add the i18n key**

In `src/locales/en.json`, immediately after the `catalog.searchPlaceholder` line added by Task 3:

```json
  "catalog.noSearchResults": "No items match your search",
```

In `src/locales/sk.json`, immediately after the `catalog.searchPlaceholder` line added by Task 3:

```json
  "catalog.noSearchResults": "Žiadne položky nezodpovedajú hľadaniu",
```

- [ ] **Step 2: Write the failing tests**

In `src/components/modals/CatalogManageModal.test.jsx`, add at the end of the `describe("CatalogManageModal", ...)` block, just before its closing `});`:

```jsx
  it("shows a flat cross-category list of matches while searching, each with its category label", async () => {
    renderModal();
    await userEvent.type(
      screen.getByPlaceholderText("Hľadať v katalógu"),
      "Mliečne",
    );

    expect(screen.getByText("Mlieko")).toBeInTheDocument();
    expect(screen.getByText("Mliečne")).toBeInTheDocument();
  });

  it("keeps the edit action working on a search result", async () => {
    const { onUpdate } = renderModal();
    await userEvent.type(
      screen.getByPlaceholderText("Hľadať v katalógu"),
      "Mlieko",
    );

    await userEvent.click(
      screen.getByRole("button", { name: "upraviť položku katalógu" }),
    );
    const textInput = screen.getByRole("textbox");
    await userEvent.clear(textInput);
    await userEvent.type(textInput, "Maslo");
    await userEvent.click(screen.getByText("Uložiť"));

    expect(onUpdate).toHaveBeenCalledWith("1", { text: "Maslo" });
  });

  it("keeps the move-to-category action working on a search result", async () => {
    renderModal();
    await userEvent.type(
      screen.getByPlaceholderText("Hľadať v katalógu"),
      "Mlieko",
    );

    await userEvent.click(
      screen.getByRole("button", {
        name: "presunúť položku do inej kategórie",
      }),
    );

    expect(screen.getByPlaceholderText("Kategória")).toBeInTheDocument();
  });

  it("keeps the delete action working on a search result", async () => {
    const { onDelete } = renderModal();
    await userEvent.type(
      screen.getByPlaceholderText("Hľadať v katalógu"),
      "Mlieko",
    );

    await userEvent.click(
      screen.getByRole("button", { name: "zmazať položku katalógu" }),
    );
    await userEvent.click(screen.getByText("Zmazať", { exact: true }));

    expect(onDelete).toHaveBeenCalledWith("1");
  });

  it("excludes system-category items from search results for a non-admin, even when they match", async () => {
    renderModal();
    await userEvent.type(
      screen.getByPlaceholderText("Hľadať v katalógu"),
      "Zľava",
    );

    expect(screen.queryByText("Zľava týždňa")).not.toBeInTheDocument();
  });

  it("includes system-category items in search results for an admin", async () => {
    renderModal({ isAdmin: true, currentUserId: "admin" });
    await userEvent.type(
      screen.getByPlaceholderText("Hľadať v katalógu"),
      "Zľava",
    );

    expect(screen.getByText("Zľava týždňa")).toBeInTheDocument();
  });

  it("shows a no-results message when the search matches nothing", async () => {
    renderModal();
    await userEvent.type(
      screen.getByPlaceholderText("Hľadať v katalógu"),
      "zzz-nonexistent",
    );

    expect(
      screen.getByText("Žiadne položky nezodpovedajú hľadaniu"),
    ).toBeInTheDocument();
  });

  it("restores the section/category that was open before searching, once the search box is cleared", async () => {
    renderModal();
    await expandMyCatalog();

    const searchInput = screen.getByPlaceholderText("Hľadať v katalógu");
    await userEvent.type(searchInput, "Mlieko");
    expect(screen.queryByText(/^Mliečne \(/)).not.toBeInTheDocument();

    await userEvent.clear(searchInput);

    expect(screen.getByText(/^Mliečne \(/)).toBeInTheDocument();
    expect(screen.getByText("Mlieko")).toBeInTheDocument();
  });
```

- [ ] **Step 3: Run tests to verify they fail**

Run: `npx vitest run src/components/modals/CatalogManageModal.test.jsx`
Expected: FAIL — no element with placeholder "Hľadať v katalógu" exists yet.

- [ ] **Step 4: Implement the search UI**

In `src/components/modals/CatalogManageModal.jsx`, add an import after the existing `groupCatalogItemsByCategory` import:

```jsx
import filterCatalogItems from "./filterCatalogItems";
```

Add new styled components after the `CloseRow` definition (before the component function):

```jsx
const SearchRow = styled.div`
  margin-bottom: 12px;
`;

const SearchResults = styled.div`
  padding: 0 8px;
`;

const ItemTextGroup = styled.div`
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
`;

const CategoryLabel = styled.span`
  font-size: 0.75rem;
  color: ${(props) => props.theme.colors.textMuted};
  flex-shrink: 0;
`;

const NoResultsText = styled.p`
  font-size: 0.9rem;
  color: ${(props) => props.theme.colors.textMuted};
  margin: 8px 4px;
`;
```

Add `searchQuery` state next to the existing local state:

```jsx
  const [openSection, setOpenSection] = useState(null); // null | "my" | "system"
  const [openCategoryId, setOpenCategoryId] = useState(null);
  const [searchQuery, setSearchQuery] = useState("");
```

After the existing block that computes `deletingCategory` (still before `startEdit`), add:

```jsx
  const searchableCategories = showSystemSection
    ? relevantCategories
    : relevantCategories.filter((category) => !category.isSystem);
  const categoryById = new Map(
    searchableCategories.map((category) => [category.id, category]),
  );
  const isSearching = searchQuery.trim().length > 0;
  const searchResults = isSearching
    ? filterCatalogItems(catalogItems, searchableCategories, searchQuery)
    : [];
```

Replace the whole `renderGroup` function (from `const renderGroup = ({ category, items }) => (` through its closing `);`) with a new `renderItem` function plus a slimmed-down `renderGroup` that calls it:

```jsx
  const renderItem = (item, category, { showCategoryLabel = false } = {}) => {
    if (editingId === item.id) {
      return (
        <EditForm key={item.id}>
          <Input
            value={editText}
            inputChanged={(e) => setEditText(e.target.value)}
          />
          <EditButtonRow>
            <Button visible btnType="ghost" clicked={cancelEdit}>
              {t("common.cancel")}
            </Button>
            <Button visible clicked={saveEdit}>
              {t("catalog.save")}
            </Button>
          </EditButtonRow>
        </EditForm>
      );
    }
    if (movingId === item.id) {
      return (
        <EditForm key={item.id}>
          <MovePrompt>
            <Trans
              i18nKey="catalog.moveModalPrompt"
              values={{ itemText: item.text }}
            >
              Presunúť <strong>{{ itemText: item.text }}</strong> do
              kategórie:
            </Trans>
          </MovePrompt>
          <CategoryNameField
            value={moveCategoryName}
            onChange={setMoveCategoryName}
            categories={manageableCategoryNames}
            excludeCategory={category.name}
            onSelect={async (selectedCategory) => {
              setMoveCategoryName(selectedCategory);
              await saveMove(selectedCategory);
            }}
            placeholder={t("catalog.categoryPlaceholder")}
          />
          <EditButtonRow>
            <Button visible btnType="ghost" clicked={cancelMove}>
              {t("common.cancel")}
            </Button>
            <Button visible clicked={saveMove}>
              {t("catalog.save")}
            </Button>
          </EditButtonRow>
        </EditForm>
      );
    }
    return (
      <ItemRow key={item.id}>
        <ItemTextGroup>
          <ItemText>{item.text}</ItemText>
          {showCategoryLabel && (
            <CategoryLabel>{category.name}</CategoryLabel>
          )}
        </ItemTextGroup>
        {canManageCatalogItem(item) && (
          <ItemActions>
            <IconButton
              icon={MoveToCategoryIcon}
              altName={t("catalog.moveItem")}
              clicked={() => startMove(item)}
            />
            <IconButton
              icon={EditIcon}
              altName={t("catalog.edit")}
              clicked={() => startEdit(item)}
            />
            <IconButton
              icon={DeleteIcon}
              altName={t("catalog.delete")}
              clicked={() => setDeletingId(item.id)}
            />
          </ItemActions>
        )}
      </ItemRow>
    );
  };

  const renderGroup = ({ category, items }) => (
    <CategoryGroup
      key={category.id}
      category={category}
      itemCount={items.length}
      canManage={canManageCategory(category)}
      open={openCategoryId === category.id}
      onToggle={() => toggleCategory(category.id)}
      onRename={(newName) => onRenameCategory(category.id, newName)}
      onRequestDelete={() => {
        if (canDeleteCategory(category.id)) {
          setDeletingCategoryId(category.id);
        }
      }}
      onAddItem={(text) => onAddItemToCategory(category.id, text)}
      itemEditingActive={itemEditingActive}
      onStartEditing={() => {
        setEditingId(null);
        setMovingId(null);
      }}
    >
      {items.map((item) => renderItem(item, category))}
    </CategoryGroup>
  );
```

Add the search box after the error text and before `<NewCategoryRow>`:

```jsx
      <SearchRow>
        <Input
          type="search"
          placeholder={t("catalog.searchPlaceholder")}
          value={searchQuery}
          inputChanged={(e) => setSearchQuery(e.target.value)}
        />
      </SearchRow>
```

Replace the block from `<CatalogSection title={t("catalog.myCatalog")}` through the `showSystemSection && (...)` block (right after `</NewCategoryRow>`, before `<DeleteModal`) with:

```jsx
      {isSearching ? (
        searchResults.length > 0 ? (
          <SearchResults>
            {searchResults.map((item) =>
              renderItem(item, categoryById.get(item.categoryId), {
                showCategoryLabel: true,
              }),
            )}
          </SearchResults>
        ) : (
          <NoResultsText>{t("catalog.noSearchResults")}</NoResultsText>
        )
      ) : (
        <>
          <CatalogSection
            title={t("catalog.myCatalog")}
            count={myGroups.length}
            open={openSection === "my"}
            onToggle={() => toggleSection("my")}
          >
            {myGroups.map(renderGroup)}
          </CatalogSection>
          {showSystemSection && (
            <CatalogSection
              title={t("catalog.systemCatalog")}
              count={systemGroups.length}
              open={openSection === "system"}
              onToggle={() => toggleSection("system")}
            >
              {systemGroups.map(renderGroup)}
            </CatalogSection>
          )}
        </>
      )}
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx vitest run src/components/modals/CatalogManageModal.test.jsx`
Expected: PASS (all tests, including the 8 new ones)

- [ ] **Step 6: Run the full unit/component suite to check for regressions**

Run: `npm test`
Expected: PASS

- [ ] **Step 7: Lint**

Run: `npm run lint`
Expected: no errors (the file now has more styled components and a restructured render function — fix any airbnb/prettier complaints with `npm run lint:fix` if needed, then re-run `npm test`)

- [ ] **Step 8: Commit**

```bash
git add src/locales/en.json src/locales/sk.json src/components/modals/CatalogManageModal.jsx src/components/modals/CatalogManageModal.test.jsx
git commit -m "feat: add catalog search to CatalogManageModal"
```

---

### Task 5: End-to-end scenarios, full verification, and version bump

**Files:**
- Modify: `e2e/catalog-picker-counts.spec.js`
- Modify: `e2e/catalog-manage.spec.js`
- Modify: `package.json`

**Interfaces:**
- Consumes: the shipped search UI from Tasks 3–4, and `dev:mock`'s seeded catalog for user Alice: category "Mliečne" (`Mlieko`, `Maslo`), category "Pekáreň" (`Chlieb`), category "Drogéria" (`Zubná pasta`) — see `src/services/mockStore.js`. Alice's "Nákup" list already contains a done "Mlieko" item, so picking "Mlieko" from the catalog picker would trip the duplicate-item guard — use "Maslo" for the pick-and-add assertion instead.

- [ ] **Step 1: Add the picker e2e scenario**

In `e2e/catalog-picker-counts.spec.js`, add inside `test.describe("catalog picker modal counts", ...)`, after the existing two tests, before the closing `});`:

```js
  test("search filters the picker to a flat cross-category list, and picking a result adds it to the list", async ({
    page,
  }) => {
    await login(page, ALICE);
    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    await page.getByLabel("Vybrať z katalógu").click();
    const picker = page.getByRole("dialog");

    await picker.getByPlaceholder("Hľadať v katalógu").fill("Mliečne");

    // Neither item's own text contains "Mliečne" - both match via their
    // owning category's name, and the accordion is replaced while searching.
    await expect(picker.getByText("Mlieko")).toBeVisible();
    await expect(picker.getByText("Maslo")).toBeVisible();
    await expect(picker.getByText("Chlieb")).toHaveCount(0);
    await expect(
      picker.getByText(catalogSectionPattern("Môj katalóg")),
    ).toHaveCount(0);

    await picker.getByText("Maslo").click();

    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByText("Maslo")).toBeVisible();
  });
```

- [ ] **Step 2: Add the manage e2e scenario**

In `e2e/catalog-manage.spec.js`, add inside `test.describe("catalogue manage view", ...)`, after the existing four tests, before the closing `});`:

```js
  test("alice can search across her catalog and edit an item from the flat results", async ({
    page,
  }) => {
    await login(page, ALICE);

    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    await page.getByLabel("Vybrať z katalógu").click();
    await page.getByText("Spravovať katalóg").click();

    const modal = catalogModal(page);
    await modal.getByPlaceholder("Hľadať v katalógu").fill("Mliečne");

    // Matched via the owning category's name, not the items' own text.
    await expect(modal.getByText("Mlieko")).toBeVisible();
    await expect(modal.getByText("Maslo")).toBeVisible();
    await expect(modal.getByText("Chlieb")).toHaveCount(0);

    // Results are sorted by text, so "Maslo" (M-a...) sorts before
    // "Mlieko" (M-l...) - its edit button is first.
    await modal
      .getByRole("button", { name: "upraviť položku katalógu" })
      .first()
      .click();
    await modal.getByRole("textbox").first().fill("Maslo bezlaktózové");
    await modal.getByText("Uložiť").click();

    await expect(modal.getByText("Maslo bezlaktózové")).toBeVisible();

    // Clearing the search box reverts to the (still-collapsed) accordion.
    await modal.getByPlaceholder("Hľadať v katalógu").fill("");
    await expect(page.getByText(headingPattern("Môj katalóg"))).toBeVisible();

    await page.getByText("Zatvoriť", { exact: true }).click();
  });
```

- [ ] **Step 3: Run the e2e suite**

Run: `npm run test:e2e`
Expected: PASS (all scenarios, including the 2 new ones)

- [ ] **Step 4: Run the full verification suite**

Run: `npm run lint && npm test && npm run build`
Expected: all PASS, build succeeds

- [ ] **Step 5: Commit the e2e scenarios**

```bash
git add e2e/catalog-picker-counts.spec.js e2e/catalog-manage.spec.js
git commit -m "test: add e2e coverage for catalog search"
```

- [ ] **Step 6: Bump the version**

Pull `main` fresh first to get the current released version (another PR may have bumped it since this branch started), then bump the patch version by one on top of that:

```bash
git fetch origin main
CURRENT_VERSION=$(git show origin/main:package.json | node -pe "JSON.parse(require('fs').readFileSync(0)).version")
echo "main is currently at $CURRENT_VERSION"
```

Edit `package.json`'s `"version"` field to the next patch version above `$CURRENT_VERSION` (e.g. if main is at `0.22.50`, set it to `0.22.51`).

```bash
git add package.json
git commit -m "chore: bump version to <new-version>"
```

- [ ] **Step 7: Final check**

Run: `git log --oneline -8` and `git status`
Expected: 5 commits on this branch since Task 1 (foldForSearch, filterCatalogItems, Picker search, Manage search, e2e+version), clean working tree.

---

## Self-Review Notes

- **Spec coverage:** shared `filterCatalogItems` (Task 2) ✅; `foldForSearch` utility, explicitly not refactoring the two existing call sites (Task 1, Global Constraints) ✅; both modals' search box + flat view (Tasks 3–4) ✅; Picker's trivial `onPick` wiring (Task 3) ✅; Manage's `renderItem` extraction, non-admin system-category exclusion, empty state (Task 4) ✅; i18n keys in both locale files (Tasks 3–4) ✅; unit/component/e2e tests per the spec's Testing section (Tasks 1, 2, 3, 4, 5) ✅; version bump in the same PR (Task 5) ✅.
- **Placeholder scan:** no TBD/TODO markers; every step has literal, runnable code.
- **Type/name consistency:** `filterCatalogItems(items, categories, query)` signature is identical across Task 2's implementation and Tasks 3–4's call sites; `foldForSearch` used consistently; `renderItem(item, category, { showCategoryLabel } = {})` signature matches between its Task 4 definition and both call sites (`renderGroup` and the flat search view).
