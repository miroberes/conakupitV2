# Group Shopping-List Items By Category Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Group shopping-list items by catalog category for in-store aisle-order shopping (issue #18), with the ability to reassign a mis-categorized item's category from either the manage-catalog dialog or the list view itself (issue #69).

**Architecture:** No schema change to list items. A new pure function cross-references each list item's text against the current user's relevant `catalogItems` (own + system) to find its category, live, at render time — so a category reassignment (a new capability this also adds) is reflected everywhere immediately with no sync code. Every freshly-typed item with no catalog match is now prompted for a category at creation time (instead of on mark-done/delete as today), defaulting to a real "Nezaradené" category on skip, so every item resolves to some category.

**Tech Stack:** React 19, styled-components, react-i18next, Vitest + Testing Library, Playwright, Firebase Firestore (+ in-memory mock store for `dev:mock`).

## Global Constraints

- Design spec: `docs/superpowers/specs/2026-08-01-list-category-grouping-design.md` — read it before starting; every task below implements a specific section of it.
- All UI strings go through `src/locales/sk.json` / `en.json` (both files, keys must match — verified by `src/locales/locales.test.js`). Slovak is the primary/default language.
- Sort/collation for category and item names always uses `.localeCompare(text, "sk", { numeric: true, sensitivity: "accent" })`, matching every existing sort in this codebase (`ListOfItems.jsx`, `ListOfLists.jsx`, `groupCatalogItemsByCategory.js`).
- Category auto-creation only ever creates a regular (non-system) category — never `isSystem: true` — matching `saveToCatalog`'s existing behavior.
- `npm test` (Vitest), `npm run lint` (ESLint), and `npm run build` must all pass before any task is considered done. `npm run test:e2e` runs Playwright against `dev:mock` automatically.
- On a shared list, only the list's owner (`list.ownerId === currentUserId`) can reassign an item's category from the list view — this is in addition to, not instead of, the existing `canManageCatalogItem` ownership check on the underlying catalog item.

---

## File Structure

New files:
- `src/components/lists/groupListItemsByCategory.js` + `.test.js` — pure grouping/matching function.
- `src/components/modals/CategoryNameField.jsx` + `.test.jsx` — extracted shared input+suggestions control.
- `e2e/list-category-grouping.spec.js` — new Playwright coverage for grouping, reassignment, and shared-list ownership gating.

Modified files:
- `firestore.rules` — tighten `catalogItems` update rule.
- `src/services/catalog.mock.js`, `catalog.real.js`, `catalog.js` — new `moveCatalogItemToCategory`.
- `src/services/mockStore.test.js` — regression test proving the mock store's generic field-merge already supports moving a category.
- `src/contexts/CatalogContext.jsx` + `.test.jsx` — extract `resolveOrCreateCategoryId`, add `moveCatalogItemToCategory`.
- `src/components/modals/SaveToCatalogModal.jsx` — use the extracted `CategoryNameField` (behavior unchanged; existing test file is the regression check).
- `src/components/ui/icons.jsx` — new `MoveToCategoryIcon`.
- `src/components/modals/CatalogManageModal.jsx` + `.test.jsx` — move-to-category inline form per item.
- `src/components/lists/ListOfItems.jsx` + `.test.jsx` — grouped rendering.
- `src/components/lists/ListRow.jsx` + `.test.jsx` — reassign icon + inline form.
- `src/pages/ListEditorPage.jsx` + `.test.jsx` — wiring: `isCurrentListOwner`, `manageableCategoryNames`, on-create save prompt, async Nezaradené skip.
- `e2e/delete-and-catalog-prompt.spec.js` — adapt to the prompt firing on create instead of delete.
- `src/locales/sk.json`, `en.json` — new keys.

---

### Task 1: i18n keys

**Files:**
- Modify: `src/locales/sk.json`
- Modify: `src/locales/en.json`

**Interfaces:**
- Produces: translation keys `catalog.moveItem` and `catalog.uncategorized`, consumed by Tasks 6, 7, 8, 10.

- [ ] **Step 1: Add the two new keys to `src/locales/sk.json`**

Insert right after the existing `"catalog.deleteCategory": "zmazať kategóriu",` line:

```json
  "catalog.deleteCategory": "zmazať kategóriu",
  "catalog.moveItem": "presunúť položku do inej kategórie",
  "catalog.uncategorized": "Nezaradené",
```

- [ ] **Step 2: Add the corresponding keys to `src/locales/en.json`**

Insert right after the existing `"catalog.deleteCategory": "delete category",` line:

```json
  "catalog.deleteCategory": "delete category",
  "catalog.moveItem": "move item to another category",
  "catalog.uncategorized": "Uncategorized",
```

- [ ] **Step 3: Verify key parity**

Run: `npx vitest run src/locales/locales.test.js`
Expected: PASS (the existing parity test confirms both files have matching keys).

- [ ] **Step 4: Commit**

```bash
git add src/locales/sk.json src/locales/en.json
git commit -m "Add i18n keys for category reassignment and the uncategorized bucket"
```

---

### Task 2: `groupListItemsByCategory` pure function

**Files:**
- Create: `src/components/lists/groupListItemsByCategory.js`
- Test: `src/components/lists/groupListItemsByCategory.test.js`

**Interfaces:**
- Produces: `export default function groupListItemsByCategory(items, catalogItems, categories, currentUserId, uncategorizedLabel)`. `items` is the same object-keyed-by-id shape `ListsContext` already exposes (`{ [id]: { listItemText, listItemDone, createdAt } }`). Returns `[{ categoryName: string, entries: [{ id, item, matchedCatalogItem }] }]`, sorted alphabetically by `categoryName`, with `entries` sorted alphabetically by `item.listItemText`. `matchedCatalogItem` is the matched entry from `catalogItems`, or `null` if none matched (or its category no longer exists) — callers use this `null`-ness to decide whether reassignment is possible. Consumed by Task 7 (`ListOfItems`).

- [ ] **Step 1: Write the failing tests**

Create `src/components/lists/groupListItemsByCategory.test.js`:

```js
import { describe, expect, it } from "vitest";
import groupListItemsByCategory from "./groupListItemsByCategory";

const CATEGORIES = [
  { id: "cat-1", name: "Mliečne", createdBy: "alice", isSystem: false },
  { id: "cat-2", name: "Pekáreň", createdBy: "alice", isSystem: false },
  { id: "cat-3", name: "Novinky", createdBy: "admin", isSystem: true },
  { id: "cat-4", name: "Iné", createdBy: "bob", isSystem: false },
];

const CATALOG_ITEMS = [
  { id: "ci-1", text: "Mlieko", categoryId: "cat-1", createdBy: "alice" },
  { id: "ci-2", text: "Chlieb", categoryId: "cat-2", createdBy: "alice" },
  { id: "ci-3", text: "Zľava týždňa", categoryId: "cat-3", createdBy: "admin" },
  { id: "ci-4", text: "Sviečka", categoryId: "cat-4", createdBy: "bob" },
];

describe("groupListItemsByCategory", () => {
  it("groups an item under its matching category, matched case-insensitively and trimmed", () => {
    const items = { item1: { listItemText: "  MLIEKO  ", listItemDone: false } };

    const groups = groupListItemsByCategory(
      items,
      CATALOG_ITEMS,
      CATEGORIES,
      "alice",
      "Nezaradené",
    );

    expect(groups).toEqual([
      {
        categoryName: "Mliečne",
        entries: [
          { id: "item1", item: items.item1, matchedCatalogItem: CATALOG_ITEMS[0] },
        ],
      },
    ]);
  });

  it("matches against a system catalog item", () => {
    const items = { item1: { listItemText: "Zľava týždňa", listItemDone: false } };

    const groups = groupListItemsByCategory(
      items,
      CATALOG_ITEMS,
      CATEGORIES,
      "alice",
      "Nezaradené",
    );

    expect(groups).toEqual([
      {
        categoryName: "Novinky",
        entries: [
          { id: "item1", item: items.item1, matchedCatalogItem: CATALOG_ITEMS[2] },
        ],
      },
    ]);
  });

  it("ignores a catalog item owned by another (non-system) user", () => {
    const items = { item1: { listItemText: "Sviečka", listItemDone: false } };

    const groups = groupListItemsByCategory(
      items,
      CATALOG_ITEMS,
      CATEGORIES,
      "alice",
      "Nezaradené",
    );

    expect(groups).toEqual([
      {
        categoryName: "Nezaradené",
        entries: [{ id: "item1", item: items.item1, matchedCatalogItem: null }],
      },
    ]);
  });

  it("prefers the user's own match over a system match with the same text", () => {
    const catalogItems = [
      ...CATALOG_ITEMS,
      { id: "ci-5", text: "Zľava týždňa", categoryId: "cat-1", createdBy: "alice" },
    ];
    const items = { item1: { listItemText: "Zľava týždňa", listItemDone: false } };

    const groups = groupListItemsByCategory(
      items,
      catalogItems,
      CATEGORIES,
      "alice",
      "Nezaradené",
    );

    expect(groups).toEqual([
      {
        categoryName: "Mliečne",
        entries: [
          { id: "item1", item: items.item1, matchedCatalogItem: catalogItems[4] },
        ],
      },
    ]);
  });

  it("buckets an item with no catalog match under the uncategorized label", () => {
    const items = { item1: { listItemText: "Banán", listItemDone: false } };

    const groups = groupListItemsByCategory(
      items,
      CATALOG_ITEMS,
      CATEGORIES,
      "alice",
      "Nezaradené",
    );

    expect(groups).toEqual([
      {
        categoryName: "Nezaradené",
        entries: [{ id: "item1", item: items.item1, matchedCatalogItem: null }],
      },
    ]);
  });

  it("falls back to the uncategorized label when the matched catalog item's category no longer exists", () => {
    const catalogItems = [
      { id: "ci-1", text: "Mlieko", categoryId: "missing-cat", createdBy: "alice" },
    ];
    const items = { item1: { listItemText: "Mlieko", listItemDone: false } };

    const groups = groupListItemsByCategory(
      items,
      catalogItems,
      CATEGORIES,
      "alice",
      "Nezaradené",
    );

    expect(groups).toEqual([
      {
        categoryName: "Nezaradené",
        entries: [{ id: "item1", item: items.item1, matchedCatalogItem: null }],
      },
    ]);
  });

  it("sorts categories alphabetically and items within a category alphabetically", () => {
    const items = {
      item1: { listItemText: "Chlieb", listItemDone: false },
      item2: { listItemText: "Mlieko", listItemDone: false },
      item3: { listItemText: "Maslo", listItemDone: false },
    };
    const catalogItems = [
      ...CATALOG_ITEMS,
      { id: "ci-6", text: "Maslo", categoryId: "cat-1", createdBy: "alice" },
    ];

    const groups = groupListItemsByCategory(
      items,
      catalogItems,
      CATEGORIES,
      "alice",
      "Nezaradené",
    );

    expect(groups.map((g) => g.categoryName)).toEqual(["Mliečne", "Pekáreň"]);
    expect(groups[0].entries.map((e) => e.item.listItemText)).toEqual([
      "Maslo",
      "Mlieko",
    ]);
  });

  it("groups done items alongside active ones, in the same category", () => {
    const items = { item1: { listItemText: "Mlieko", listItemDone: true } };

    const groups = groupListItemsByCategory(
      items,
      CATALOG_ITEMS,
      CATEGORIES,
      "alice",
      "Nezaradené",
    );

    expect(groups).toEqual([
      {
        categoryName: "Mliečne",
        entries: [
          { id: "item1", item: items.item1, matchedCatalogItem: CATALOG_ITEMS[0] },
        ],
      },
    ]);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/components/lists/groupListItemsByCategory.test.js`
Expected: FAIL — `Cannot find module './groupListItemsByCategory'` (file doesn't exist yet).

- [ ] **Step 3: Implement `groupListItemsByCategory.js`**

```js
function normalize(text) {
  return text.trim().toLowerCase();
}

function findMatchingCatalogItem(text, catalogItems, categoryById, currentUserId) {
  const normalized = normalize(text);
  const candidates = catalogItems.filter((catalogItem) => {
    const category = categoryById.get(catalogItem.categoryId);
    return (
      category &&
      (category.isSystem || category.createdBy === currentUserId) &&
      normalize(catalogItem.text) === normalized
    );
  });
  if (candidates.length === 0) return null;
  return (
    candidates.find(
      (catalogItem) => !categoryById.get(catalogItem.categoryId).isSystem,
    ) ?? candidates[0]
  );
}

export default function groupListItemsByCategory(
  items,
  catalogItems,
  categories,
  currentUserId,
  uncategorizedLabel,
) {
  const categoryById = new Map(categories.map((category) => [category.id, category]));
  const groups = new Map();

  Object.entries(items).forEach(([id, item]) => {
    const matchedCatalogItem = findMatchingCatalogItem(
      item.listItemText,
      catalogItems,
      categoryById,
      currentUserId,
    );
    const categoryName = matchedCatalogItem
      ? categoryById.get(matchedCatalogItem.categoryId).name
      : uncategorizedLabel;

    if (!groups.has(categoryName)) groups.set(categoryName, []);
    groups.get(categoryName).push({ id, item, matchedCatalogItem });
  });

  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b, "sk", { numeric: true, sensitivity: "accent" }))
    .map(([categoryName, entries]) => ({
      categoryName,
      entries: entries.sort((a, b) =>
        a.item.listItemText.localeCompare(b.item.listItemText, "sk", {
          numeric: true,
          sensitivity: "accent",
        }),
      ),
    }));
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/components/lists/groupListItemsByCategory.test.js`
Expected: PASS (8 tests).

- [ ] **Step 5: Commit**

```bash
git add src/components/lists/groupListItemsByCategory.js src/components/lists/groupListItemsByCategory.test.js
git commit -m "Add groupListItemsByCategory, matching list items to catalog categories"
```

---

### Task 3: Extract `CategoryNameField`

**Files:**
- Create: `src/components/modals/CategoryNameField.jsx`
- Test: `src/components/modals/CategoryNameField.test.jsx`
- Modify: `src/components/modals/SaveToCatalogModal.jsx`

**Interfaces:**
- Produces: `CategoryNameField({ value, onChange, categories, placeholder })` — controlled input with suggestion chips filtered from `categories` (an array of category name strings). Calling a suggestion chip calls `onChange(name)`. Consumed by Task 6 (`CatalogManageModal`) and Task 8 (`ListRow`), in addition to `SaveToCatalogModal` here.

- [ ] **Step 1: Write the failing tests**

Create `src/components/modals/CategoryNameField.test.jsx`:

```jsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import theme from "../../theme";
import CategoryNameField from "./CategoryNameField";

function renderField(props = {}) {
  const onChange = vi.fn();
  render(
    <ThemeProvider theme={theme}>
      <CategoryNameField
        value=""
        onChange={onChange}
        categories={["Mliečne", "Pekáreň"]}
        placeholder="Kategória"
        {...props}
      />
    </ThemeProvider>,
  );
  return { onChange };
}

describe("CategoryNameField", () => {
  it("renders the input with the given placeholder and value", () => {
    renderField({ value: "Ml" });
    expect(screen.getByPlaceholderText("Kategória")).toHaveValue("Ml");
  });

  it("shows all categories as suggestions when the input is empty", () => {
    renderField();
    expect(screen.getByText("Mliečne")).toBeInTheDocument();
    expect(screen.getByText("Pekáreň")).toBeInTheDocument();
  });

  it("filters suggestions to those matching the typed text, case-insensitively", () => {
    renderField({ value: "pek" });
    expect(screen.queryByText("Mliečne")).not.toBeInTheDocument();
    expect(screen.getByText("Pekáreň")).toBeInTheDocument();
  });

  it("shows no suggestions when nothing matches", () => {
    renderField({ value: "zzz" });
    expect(screen.queryByText("Mliečne")).not.toBeInTheDocument();
    expect(screen.queryByText("Pekáreň")).not.toBeInTheDocument();
  });

  it("calls onChange with the typed text", async () => {
    const { onChange } = renderField();
    await userEvent.type(screen.getByPlaceholderText("Kategória"), "M");
    expect(onChange).toHaveBeenCalledWith("M");
  });

  it("calls onChange with a suggestion's name when clicked", async () => {
    const { onChange } = renderField();
    await userEvent.click(screen.getByText("Mliečne"));
    expect(onChange).toHaveBeenCalledWith("Mliečne");
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/components/modals/CategoryNameField.test.jsx`
Expected: FAIL — `Cannot find module './CategoryNameField'`.

- [ ] **Step 3: Read the current `SaveToCatalogModal.jsx` to extract from**

Read `src/components/modals/SaveToCatalogModal.jsx` in full before editing — it currently defines `Field`, `SuggestionList`, `SuggestionChip` styled-components and inline `trimmedCategory`/`suggestions` computation that this step moves into the new file.

- [ ] **Step 4: Implement `CategoryNameField.jsx`**

```jsx
import React from "react";
import styled from "styled-components";
import Input from "../ui/Input";

const SuggestionList = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
`;

const SuggestionChip = styled.button`
  background: ${(props) => props.theme.colors.surfaceSunken};
  border: none;
  border-radius: ${(props) => props.theme.radius.sm};
  padding: 4px 10px;
  cursor: pointer;
  font: inherit;
  font-size: 0.82rem;
  color: ${(props) => props.theme.colors.text};

  &:hover {
    background: ${(props) => props.theme.colors.inkTint};
    color: ${(props) => props.theme.colors.ink};
  }
`;

function CategoryNameField({ value, onChange, categories, placeholder }) {
  const trimmedValue = value.trim();
  const suggestions = trimmedValue
    ? categories.filter((c) => c.toLowerCase().includes(trimmedValue.toLowerCase()))
    : categories;

  return (
    <>
      <Input
        placeholder={placeholder}
        value={value}
        inputChanged={(e) => onChange(e.target.value)}
      />
      {suggestions.length > 0 && (
        <SuggestionList>
          {suggestions.map((c) => (
            <SuggestionChip key={c} type="button" onClick={() => onChange(c)}>
              {c}
            </SuggestionChip>
          ))}
        </SuggestionList>
      )}
    </>
  );
}

export default CategoryNameField;
```

- [ ] **Step 5: Run the new tests to verify they pass**

Run: `npx vitest run src/components/modals/CategoryNameField.test.jsx`
Expected: PASS (6 tests).

- [ ] **Step 6: Update `SaveToCatalogModal.jsx` to use it**

Remove the `Field`, `SuggestionList`, `SuggestionChip` styled-component definitions and the `trimmedCategory`/`suggestions` local variables. Add `import CategoryNameField from "./CategoryNameField";`. Replace the `<Field>...</Field>` block with:

```jsx
      <Field>
        <CategoryNameField
          value={category}
          onChange={setCategory}
          categories={categories}
          placeholder={t("catalog.categoryPlaceholder")}
        />
        {(catalogError || localError) && (
          <ErrorText>
            {t("common.errorPrefix", { message: catalogError || localError })}
          </ErrorText>
        )}
      </Field>
```

Keep the `Field` and `ErrorText` styled-component definitions in `SaveToCatalogModal.jsx` unchanged — only `SuggestionList`/`SuggestionChip` move out.

- [ ] **Step 7: Run the existing `SaveToCatalogModal` tests as a regression check**

Run: `npx vitest run src/components/modals/SaveToCatalogModal.test.jsx`
Expected: PASS, unchanged — this proves the extraction didn't change behavior.

- [ ] **Step 8: Commit**

```bash
git add src/components/modals/CategoryNameField.jsx src/components/modals/CategoryNameField.test.jsx src/components/modals/SaveToCatalogModal.jsx
git commit -m "Extract CategoryNameField from SaveToCatalogModal for reuse"
```

---

### Task 4: `moveCatalogItemToCategory` service + Firestore rule tightening

**Files:**
- Modify: `src/services/catalog.mock.js`
- Modify: `src/services/catalog.real.js`
- Modify: `src/services/catalog.js`
- Modify: `firestore.rules`
- Test: `src/services/mockStore.test.js`

**Interfaces:**
- Produces: `moveCatalogItemToCategory(itemId: string, categoryId: string): Promise<void>`, exported from `src/services/catalog.js`. Consumed by Task 5 (`CatalogContext`).

- [ ] **Step 1: Write a regression test for the mock store's support of this**

The mock store's `updateCatalogItem(id, fields)` already does a generic `{ ...existing, ...fields }` merge, so it already supports changing `categoryId` — this step proves and documents that, rather than driving new mock-store code. Add to `src/services/mockStore.test.js`, right after the existing `it("updateCatalogItem merges the given fields", ...)` test in the `describe("mockStore catalog mutation and profile", ...)` block:

```js
  it("updateCatalogItem can move an item to a different category", () => {
    const alice = store.findUserByEmail("alice@example.com");
    const fromCategoryId = store.createCategory("Ovocie", alice.uid, false);
    const toCategoryId = store.createCategory("Zelenina", alice.uid, false);
    let catalogItems;
    store.subscribeToCatalog((data) => {
      catalogItems = data;
    });
    store.saveToCatalog("Mrkva", fromCategoryId, alice.uid);
    const { id } = catalogItems.find((item) => item.text === "Mrkva");

    store.updateCatalogItem(id, { categoryId: toCategoryId });

    const updated = catalogItems.find((item) => item.id === id);
    expect(updated.categoryId).toBe(toCategoryId);
  });
```

- [ ] **Step 2: Run the test to verify it already passes**

Run: `npx vitest run src/services/mockStore.test.js`
Expected: PASS immediately — no mock-store code change is needed, since `updateCatalogItem`'s merge is already field-agnostic. This confirms the mock layer is ready for the new service function added next.

- [ ] **Step 3: Add `moveCatalogItemToCategory` to `catalog.mock.js`**

Add after the existing `updateCatalogItem` function:

```js
export async function moveCatalogItemToCategory(id, categoryId) {
  store.updateCatalogItem(id, { categoryId });
}
```

- [ ] **Step 4: Add `moveCatalogItemToCategory` to `catalog.real.js`**

Add after the existing `updateCatalogItem` function:

```js
export async function moveCatalogItemToCategory(id, categoryId) {
  await updateDoc(doc(getFirebaseDb(), "catalogItems", id), { categoryId });
}
```

- [ ] **Step 5: Export it from `catalog.js`**

Update the re-export list to include the new function:

```js
export const {
  subscribeToCatalog,
  subscribeToCategories,
  saveToCatalog,
  updateCatalogItem,
  createCategory,
  renameCategory,
  deleteCategory,
  deleteCatalogItem,
  moveCatalogItemToCategory,
} = impl;
```

- [ ] **Step 6: Tighten the `catalogItems` update rule in `firestore.rules`**

Today's rule allows updating (or deleting) any owned item with no check on the target category, which was harmless while nothing could change `categoryId` after creation but becomes exploitable once reassignment ships. Replace the combined `catalogItems` update/delete rule (`request.resource` isn't valid on a delete, so these must be separate rules) with:

```
      allow update: if request.auth != null
                    && (isAdmin() || (
                      catalogEnabled()
                      && resource.data.createdBy == request.auth.uid
                      && (
                        !request.resource.data.diff(resource.data).affectedKeys().hasAny(['categoryId'])
                        || (targetCategory().createdBy == request.auth.uid && targetCategory().isSystem == false)
                      )
                    ));
      allow delete: if request.auth != null
                    && (isAdmin() || (catalogEnabled() && resource.data.createdBy == request.auth.uid));
```

This reuses the `targetCategory()` helper already defined earlier in the same `match /catalogItems/{itemId}` block for the `create` rule. There is no automated test harness for `firestore.rules` in this repo (no `@firebase/rules-unit-testing` setup) — verify this change by re-reading it against the `create` rule it mirrors, and rely on `npm run test:e2e` (which runs against the mock store, not real rules) plus manual testing against a real Firebase project before deploying, same as every prior rules change in this repo's history.

- [ ] **Step 7: Run the full unit suite as a regression check**

Run: `npx vitest run src`
Expected: PASS, no regressions (the new service functions aren't called by any existing test yet).

- [ ] **Step 8: Commit**

```bash
git add src/services/catalog.mock.js src/services/catalog.real.js src/services/catalog.js src/services/mockStore.test.js firestore.rules
git commit -m "Add moveCatalogItemToCategory service, tighten catalogItems update rule"
```

---

### Task 5: `CatalogContext` — extract `resolveOrCreateCategoryId`, add `moveCatalogItemToCategory`

**Files:**
- Modify: `src/contexts/CatalogContext.jsx`
- Modify: `src/contexts/CatalogContext.test.jsx`

**Interfaces:**
- Consumes: `moveCatalogItemToCategory` from `src/services/catalog.js` (Task 4).
- Produces: `moveCatalogItemToCategory(itemId: string, categoryName: string): Promise<boolean>` on the context value (mirrors `saveToCatalog`'s try/catch/`catalogError` pattern). Consumed by Task 6 (`CatalogManageModal`, via `ListEditorPage`) and Task 9 (`ListOfItems`, via `ListEditorPage`).

- [ ] **Step 1: Write the failing tests**

Add to `src/contexts/CatalogContext.test.jsx`. First, add `moveCatalogItemToCategory` to the service import list and the `vi.mock("../services/catalog", ...)` factory and its `beforeEach` reset:

```js
import {
  createCategory,
  deleteCatalogItem,
  deleteCategory,
  moveCatalogItemToCategory,
  renameCategory,
  saveToCatalog,
  subscribeToCatalog,
  subscribeToCategories,
  updateCatalogItem,
} from "../services/catalog";
```

```js
vi.mock("../services/catalog", () => ({
  subscribeToCatalog: vi.fn(),
  subscribeToCategories: vi.fn(),
  saveToCatalog: vi.fn(),
  updateCatalogItem: vi.fn(),
  createCategory: vi.fn(),
  renameCategory: vi.fn(),
  deleteCategory: vi.fn(),
  deleteCatalogItem: vi.fn(),
  moveCatalogItemToCategory: vi.fn(),
}));
```

In `beforeEach`, add `moveCatalogItemToCategory.mockReset();` right after the existing `deleteCatalogItem.mockReset();` line.

Then add this probe and describe block, placed after the closing `});` of `describe("CatalogContext saveToCatalog", ...)`:

```jsx
function MoveCatalogItemProbe() {
  const { moveCatalogItemToCategory: contextMove, catalogError } = useCatalog();
  const [result, setResult] = useState(null);
  return (
    <div>
      <button
        type="button"
        onClick={async () => {
          const success = await contextMove("item-1", "Mliečne");
          setResult(success);
        }}
      >
        move
      </button>
      <span data-testid="result">{String(result)}</span>
      <span data-testid="error">{catalogError ?? ""}</span>
    </div>
  );
}

function renderMoveProbe(categories) {
  render(
    <CatalogProvider>
      <MoveCatalogItemProbe />
    </CatalogProvider>,
  );
  emitCatalog([]);
  emitCategories(categories);
}

describe("CatalogContext moveCatalogItemToCategory", () => {
  it("reuses an existing manageable category matched by name and returns true", async () => {
    moveCatalogItemToCategory.mockResolvedValueOnce();
    renderMoveProbe([
      { id: "cat-1", name: "Mliečne", createdBy: "test-uid", isSystem: false },
    ]);

    await userEvent.click(screen.getByText("move"));

    expect(createCategory).not.toHaveBeenCalled();
    expect(moveCatalogItemToCategory).toHaveBeenCalledWith("item-1", "cat-1");
    expect(screen.getByTestId("result")).toHaveTextContent("true");
    expect(screen.getByTestId("error")).toHaveTextContent("");
  });

  it("creates a new category when no name match exists, then moves the item into it", async () => {
    createCategory.mockResolvedValueOnce("cat-new");
    moveCatalogItemToCategory.mockResolvedValueOnce();
    renderMoveProbe([]);

    await userEvent.click(screen.getByText("move"));

    expect(createCategory).toHaveBeenCalledWith("Mliečne", "test-uid", false);
    expect(moveCatalogItemToCategory).toHaveBeenCalledWith("item-1", "cat-new");
  });

  it("returns false and surfaces the error message on failure", async () => {
    moveCatalogItemToCategory.mockRejectedValueOnce(new Error("permission denied"));
    renderMoveProbe([
      { id: "cat-1", name: "Mliečne", createdBy: "test-uid", isSystem: false },
    ]);

    await userEvent.click(screen.getByText("move"));

    expect(screen.getByTestId("result")).toHaveTextContent("false");
    expect(screen.getByTestId("error")).toHaveTextContent("permission denied");
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/contexts/CatalogContext.test.jsx`
Expected: FAIL — `moveCatalogItemToCategory` is not a function on the context value.

- [ ] **Step 3: Extract `resolveOrCreateCategoryId` and add `moveCatalogItemToCategory` in `CatalogContext.jsx`**

Replace the existing `saveToCatalog` function with:

```js
  const resolveOrCreateCategoryId = async (categoryName) => {
    const trimmedName = categoryName.trim();
    const manageable = categories.filter((c) => canManageCategory(c));
    const existing = manageable.find(
      (c) => c.name.trim().toLowerCase() === trimmedName.toLowerCase(),
    );
    return existing?.id ?? serviceCreateCategory(trimmedName, user.uid, false);
  };

  const saveToCatalog = async (text, categoryName) => {
    try {
      const categoryId = await resolveOrCreateCategoryId(categoryName);
      await serviceSaveToCatalog(text, categoryId, user.uid);
      setCatalogError(null);
      return true;
    } catch (err) {
      setCatalogError(err.message);
      return false;
    }
  };

  const moveCatalogItemToCategory = async (itemId, categoryName) => {
    try {
      const categoryId = await resolveOrCreateCategoryId(categoryName);
      await serviceMoveCatalogItemToCategory(itemId, categoryId);
      setCatalogError(null);
      return true;
    } catch (err) {
      setCatalogError(err.message);
      return false;
    }
  };
```

Update the import at the top of the file to include `moveCatalogItemToCategory as serviceMoveCatalogItemToCategory`:

```js
import {
  createCategory as serviceCreateCategory,
  deleteCatalogItem as serviceDeleteCatalogItem,
  deleteCategory as serviceDeleteCategory,
  moveCatalogItemToCategory as serviceMoveCatalogItemToCategory,
  renameCategory as serviceRenameCategory,
  saveToCatalog as serviceSaveToCatalog,
  subscribeToCatalog,
  subscribeToCategories,
  updateCatalogItem as serviceUpdateCatalogItem,
} from "../services/catalog";
```

Add `moveCatalogItemToCategory` to the context `value` object, next to `saveToCatalog`:

```js
  const value = {
    catalogItems,
    categories,
    loadingCatalog,
    isInCatalog,
    saveToCatalog,
    moveCatalogItemToCategory,
    updateCatalogItem,
    deleteCatalogItem,
    createCategory,
    renameCategory,
    deleteCategory,
    canDeleteCategory,
    addItemToCategory,
    canManageCatalogItem,
    canManageCategory,
    catalogError,
    clearCatalogError,
  };
```

- [ ] **Step 4: Run the new tests to verify they pass**

Run: `npx vitest run src/contexts/CatalogContext.test.jsx`
Expected: PASS (all tests, including the 3 new ones).

- [ ] **Step 5: Run the existing `saveToCatalog` tests as a regression check**

Run: `npx vitest run src/contexts/CatalogContext.test.jsx -t "saveToCatalog"`
Expected: PASS, unchanged — confirms the `resolveOrCreateCategoryId` extraction didn't change `saveToCatalog`'s behavior.

- [ ] **Step 6: Commit**

```bash
git add src/contexts/CatalogContext.jsx src/contexts/CatalogContext.test.jsx
git commit -m "Add CatalogContext.moveCatalogItemToCategory, extracting resolveOrCreateCategoryId"
```

---

### Task 6: `CatalogManageModal` — move-to-category control

**Files:**
- Modify: `src/components/ui/icons.jsx`
- Modify: `src/components/modals/CatalogManageModal.jsx`
- Modify: `src/components/modals/CatalogManageModal.test.jsx`
- Modify: `src/pages/ListEditorPage.jsx`
- Modify: `src/pages/ListEditorPage.test.jsx`

**Interfaces:**
- Consumes: `CategoryNameField` (Task 3), `moveCatalogItemToCategory` from `CatalogContext` (Task 5).
- Produces: `CatalogManageModal` gains a new required prop `onMoveItemToCategory(itemId, categoryName): Promise<boolean>`.

- [ ] **Step 1: Add `MoveToCategoryIcon` to `icons.jsx`**

Add after the existing `LockIcon`:

```jsx
export function MoveToCategoryIcon(props) {
  return (
    <svg {...base} {...props}>
      <path
        d="M3 6h5l1.5 2H17v8H3V6z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M7 12h6m0 0l-2-2m2 2l-2 2"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
```

- [ ] **Step 2: Write the failing tests**

Add to `src/components/modals/CatalogManageModal.test.jsx`. First, update `renderModal` to add the new prop (add `onMoveItemToCategory` alongside the other mutators, and return it):

```js
  const onMoveItemToCategory = vi.fn().mockResolvedValue(true);
```

Add this line in the JSX below `onAddItemToCategory={onAddItemToCategory}`:

```jsx
        onMoveItemToCategory={onMoveItemToCategory}
```

Add `onMoveItemToCategory,` to the returned object.

Then add these tests, right after the existing `it("adds a new item to a manageable category and calls onAddItemToCategory", ...)` test:

```jsx
  it("moves an item to a new (existing) category and calls onMoveItemToCategory", async () => {
    const { onMoveItemToCategory } = renderModal();
    await expandMyCatalog();

    await userEvent.click(
      screen.getByRole("button", { name: "presunúť položku do inej kategórie" }),
    );
    await userEvent.type(screen.getByPlaceholderText("Kategória"), "Ovocie");
    await userEvent.click(screen.getByText("Uložiť"));

    expect(onMoveItemToCategory).toHaveBeenCalledWith("1", "Ovocie");
  });

  it("shows an error and does not call onMoveItemToCategory for a too-short category name", async () => {
    const { onMoveItemToCategory } = renderModal();
    await expandMyCatalog();

    await userEvent.click(
      screen.getByRole("button", { name: "presunúť položku do inej kategórie" }),
    );
    await userEvent.type(screen.getByPlaceholderText("Kategória"), "ab");
    await userEvent.click(screen.getByText("Uložiť"));

    expect(
      screen.getByText(/Kategória musí mať aspoň 3 znaky/),
    ).toBeInTheDocument();
    expect(onMoveItemToCategory).not.toHaveBeenCalled();
  });

  it("cancels an in-progress move without calling onMoveItemToCategory", async () => {
    const { onMoveItemToCategory } = renderModal();
    await expandMyCatalog();

    await userEvent.click(
      screen.getByRole("button", { name: "presunúť položku do inej kategórie" }),
    );
    await userEvent.click(screen.getByText("Zrušiť"));

    expect(onMoveItemToCategory).not.toHaveBeenCalled();
    expect(screen.getByText("Mlieko")).toBeInTheDocument();
  });

  it("only shows the move-to-category icon for items the user can manage", async () => {
    renderModal({ isAdmin: true });
    await expandMyCatalog();

    expect(
      screen.getAllByRole("button", { name: "presunúť položku do inej kategórie" }),
    ).toHaveLength(1);

    await expandSystemCatalog();

    expect(
      screen.queryByRole("button", { name: "presunúť položku do inej kategórie" }),
    ).not.toBeInTheDocument();
  });
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `npx vitest run src/components/modals/CatalogManageModal.test.jsx`
Expected: FAIL — the "presunúť položku do inej kategórie" button doesn't exist yet.

- [ ] **Step 4: Implement the move-to-category form in `CatalogManageModal.jsx`**

Add imports:

```js
import { EditIcon, DeleteIcon, MoveToCategoryIcon } from "../ui/icons";
import CategoryNameField from "./CategoryNameField";
```

Add `onMoveItemToCategory` to the destructured props.

Add new state, next to the other item-editing state:

```js
  const [movingId, setMovingId] = useState(null);
  const [moveCategoryName, setMoveCategoryName] = useState("");
```

Update `startEdit` and `cancelEdit` to also reset the move state, and add `startMove`/`cancelMove`/`saveMove`:

```js
  const startEdit = (item) => {
    setEditingId(item.id);
    setEditText(item.text);
    setMovingId(null);
    setLocalError(null);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditText("");
    setLocalError(null);
  };

  const startMove = (item) => {
    setMovingId(item.id);
    setMoveCategoryName("");
    setEditingId(null);
    setLocalError(null);
  };

  const cancelMove = () => {
    setMovingId(null);
    setMoveCategoryName("");
    setLocalError(null);
  };

  const saveMove = async () => {
    const trimmed = moveCategoryName.trim();
    setLocalError(null);
    if (trimmed.length < 3) {
      setLocalError(t("catalog.categoryTooShort"));
      return;
    }
    const success = await onMoveItemToCategory(movingId, trimmed);
    if (success) cancelMove();
  };
```

Compute the manageable category names once, alongside `relevantCategories`:

```js
  const manageableCategoryNames = categories
    .filter((category) => canManageCategory(category))
    .map((category) => category.name);
```

Update the item-row rendering inside `renderGroup` to add the move branch and the new icon. Replace the `items.map((item) => editingId === item.id ? (...) : (...))` block with:

```jsx
      {items.map((item) => {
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
              <CategoryNameField
                value={moveCategoryName}
                onChange={setMoveCategoryName}
                categories={manageableCategoryNames}
                placeholder={t("catalog.categoryPlaceholder")}
              />
              {localError && <ErrorText>{localError}</ErrorText>}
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
            <ItemText>{item.text}</ItemText>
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
      })}
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npx vitest run src/components/modals/CatalogManageModal.test.jsx`
Expected: PASS (all tests, including the 4 new ones).

- [ ] **Step 6: Wire `onMoveItemToCategory` in `ListEditorPage.jsx`**

Add `moveCatalogItemToCategory` to the destructured `useCatalog()` result, next to `canDeleteCategory`:

```js
    canDeleteCategory,
    moveCatalogItemToCategory,
```

Add the prop to the `<CatalogManageModal>` invocation, next to `onAddItemToCategory`:

```jsx
          onAddItemToCategory={addItemToCategory}
          onMoveItemToCategory={moveCatalogItemToCategory}
```

- [ ] **Step 7: Update `ListEditorPage.test.jsx`'s catalog mock**

Add `moveCatalogItemToCategory: vi.fn()` to `baseCatalog`, next to `canDeleteCategory: () => true,`:

```js
  canDeleteCategory: () => true,
  moveCatalogItemToCategory: vi.fn(),
```

- [ ] **Step 8: Run the full unit suite as a regression check**

Run: `npx vitest run src`
Expected: PASS, no regressions.

- [ ] **Step 9: Commit**

```bash
git add src/components/ui/icons.jsx src/components/modals/CatalogManageModal.jsx src/components/modals/CatalogManageModal.test.jsx src/pages/ListEditorPage.jsx src/pages/ListEditorPage.test.jsx
git commit -m "Add move-to-category control to the manage-catalog dialog"
```

---

### Task 7: `ListOfItems` — grouped rendering

**Files:**
- Modify: `src/components/lists/ListOfItems.jsx`
- Modify: `src/components/lists/ListOfItems.test.jsx`

**Interfaces:**
- Consumes: `groupListItemsByCategory` (Task 2).
- Produces: `ListOfItems` gains new required props `catalogItems`, `categories`, `currentUserId`. (Reassignment-related props are added in Task 9, once `ListRow` supports them from Task 8 — this task is display-only grouping.)

- [ ] **Step 1: Write the failing tests**

Update `src/components/lists/ListOfItems.test.jsx`'s `renderListOfItems` to pass the three new required props by default:

```js
function renderListOfItems(props = {}) {
  const onOpenCatalogPicker = vi.fn();
  const { container } = render(
    <ThemeProvider theme={theme}>
      <ListOfItems
        loadingListItems={false}
        currentListName="Nákup"
        listItems={LIST_ITEMS}
        catalogItems={[]}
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
        {...props}
      />
    </ThemeProvider>,
  );
  return { onOpenCatalogPicker, container };
}
```

Add a new `describe` block at the end of the file:

```jsx
describe("ListOfItems category grouping", () => {
  const CATEGORIES = [
    { id: "cat-1", name: "Mliečne", createdBy: "test-uid", isSystem: false },
    { id: "cat-2", name: "Pekáreň", createdBy: "test-uid", isSystem: false },
  ];
  const CATALOG_ITEMS = [
    { id: "ci-1", text: "Mlieko", categoryId: "cat-1", createdBy: "test-uid" },
    { id: "ci-2", text: "Chlieb", categoryId: "cat-2", createdBy: "test-uid" },
  ];

  it("renders a heading per matched category, in alphabetical order", () => {
    const listItems = {
      item1: { listItemText: "Chlieb", listItemDone: false },
      item2: { listItemText: "Mlieko", listItemDone: false },
    };

    renderListOfItems({
      listItems,
      catalogItems: CATALOG_ITEMS,
      categories: CATEGORIES,
    });

    expect(screen.getByText("Mliečne")).toBeInTheDocument();
    expect(screen.getByText("Pekáreň")).toBeInTheDocument();
  });

  it("buckets an item with no catalog match under the translated uncategorized heading", () => {
    const listItems = { item1: { listItemText: "Banán", listItemDone: false } };

    renderListOfItems({
      listItems,
      catalogItems: CATALOG_ITEMS,
      categories: CATEGORIES,
    });

    expect(screen.getByText("Nezaradené")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/components/lists/ListOfItems.test.jsx`
Expected: FAIL — no category headings are rendered yet.

- [ ] **Step 3: Implement grouped rendering in `ListOfItems.jsx`**

Add the import:

```js
import groupListItemsByCategory from "./groupListItemsByCategory";
```

Add a heading styled-component, next to `EmptyMessage`:

```js
const CategoryHeading = styled.div`
  padding: 10px 12px 4px;
  font-size: 0.8rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: ${(props) => props.theme.colors.textMuted};
`;
```

Add `catalogItems`, `categories`, `currentUserId` to the destructured props.

Replace the `getContentComponents` function's item-list branch — from `const sortedEntries = ...` through the `sortedEntries.map(...)` call — with:

```jsx
      const groups = groupListItemsByCategory(
        listItems,
        catalogItems,
        categories,
        currentUserId,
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
              {entries.map(({ id, item }) => (
                <ListRow
                  key={id}
                  itemKey={id}
                  clicked={() => clicked(id)}
                  content={item.listItemText}
                  done={item.listItemDone}
                  onDelete={onDelete}
                  markdone={markdone}
                />
              ))}
            </div>
          ))}
        </div>
      );
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/components/lists/ListOfItems.test.jsx`
Expected: PASS, including the existing "sorts items alphanumerically" test — since with `catalogItems: []`/`categories: []` (its default props), every item falls into the same single "Nezaradené" group, and within that group the existing alphabetical-item-ordering assertion still holds.

- [ ] **Step 5: Run the full unit suite as a regression check**

Run: `npx vitest run src`
Expected: PASS — check specifically for any other test rendering `ListOfItems` without the three new props (they'd need `catalogItems`/`categories` defaulting sensibly). If any fail with "Cannot read properties of undefined," add the three props to that test's render call the same way.

- [ ] **Step 6: Commit**

```bash
git add src/components/lists/ListOfItems.jsx src/components/lists/ListOfItems.test.jsx
git commit -m "Group ListOfItems' rendering by catalog category"
```

---

### Task 8: `ListRow` — reassign-category control

**Files:**
- Modify: `src/components/lists/ListRow.jsx`
- Modify: `src/components/lists/ListRow.test.jsx`

**Interfaces:**
- Consumes: `CategoryNameField` (Task 3), `MoveToCategoryIcon` (Task 6).
- Produces: `ListRow` gains new optional props `canReassignCategory` (bool), `categoryNames` (string[]), `onReassignCategory(categoryName): Promise<boolean>`. When `canReassignCategory` is falsy, `ListRow` renders exactly as it does today. Consumed by Task 9 (`ListOfItems`).

- [ ] **Step 1: Write the failing tests**

Add to `src/components/lists/ListRow.test.jsx`:

```jsx
describe("ListRow category reassignment", () => {
  it("does not render the reassign-category icon when canReassignCategory is false", () => {
    render(
      <ThemeProvider theme={theme}>
        <ListRow
          itemKey="item-1"
          content="Mlieko"
          done={false}
          clicked={() => {}}
          markdone={vi.fn()}
          onDelete={vi.fn()}
          canReassignCategory={false}
          categoryNames={[]}
          onReassignCategory={vi.fn()}
        />
      </ThemeProvider>,
    );

    expect(
      screen.queryByRole("button", { name: "presunúť položku do inej kategórie" }),
    ).not.toBeInTheDocument();
  });

  it("renders the reassign-category icon when canReassignCategory is true", () => {
    render(
      <ThemeProvider theme={theme}>
        <ListRow
          itemKey="item-1"
          content="Mlieko"
          done={false}
          clicked={() => {}}
          markdone={vi.fn()}
          onDelete={vi.fn()}
          canReassignCategory
          categoryNames={["Mliečne"]}
          onReassignCategory={vi.fn()}
        />
      </ThemeProvider>,
    );

    expect(
      screen.getByRole("button", { name: "presunúť položku do inej kategórie" }),
    ).toBeInTheDocument();
  });

  it("calls onReassignCategory with the trimmed typed category name", async () => {
    const onReassignCategory = vi.fn().mockResolvedValue(true);
    render(
      <ThemeProvider theme={theme}>
        <ListRow
          itemKey="item-1"
          content="Mlieko"
          done={false}
          clicked={() => {}}
          markdone={vi.fn()}
          onDelete={vi.fn()}
          canReassignCategory
          categoryNames={["Mliečne"]}
          onReassignCategory={onReassignCategory}
        />
      </ThemeProvider>,
    );

    await userEvent.click(
      screen.getByRole("button", { name: "presunúť položku do inej kategórie" }),
    );
    await userEvent.type(screen.getByPlaceholderText("Kategória"), "  Ovocie  ");
    await userEvent.click(screen.getByText("Uložiť"));

    expect(onReassignCategory).toHaveBeenCalledWith("Ovocie");
  });

  it("shows an error and does not call onReassignCategory for a too-short category name", async () => {
    const onReassignCategory = vi.fn();
    render(
      <ThemeProvider theme={theme}>
        <ListRow
          itemKey="item-1"
          content="Mlieko"
          done={false}
          clicked={() => {}}
          markdone={vi.fn()}
          onDelete={vi.fn()}
          canReassignCategory
          categoryNames={[]}
          onReassignCategory={onReassignCategory}
        />
      </ThemeProvider>,
    );

    await userEvent.click(
      screen.getByRole("button", { name: "presunúť položku do inej kategórie" }),
    );
    await userEvent.type(screen.getByPlaceholderText("Kategória"), "ab");
    await userEvent.click(screen.getByText("Uložiť"));

    expect(
      screen.getByText(/Kategória musí mať aspoň 3 znaky/),
    ).toBeInTheDocument();
    expect(onReassignCategory).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/components/lists/ListRow.test.jsx`
Expected: FAIL — the reassign icon doesn't exist yet.

- [ ] **Step 3: Implement the reassign control in `ListRow.jsx`**

Replace the full file:

```jsx
import React, { useState } from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import ListItem from "./ListItem";
import IconButton from "../ui/IconButton";
import Checkbox from "../ui/Checkbox";
import Button from "../ui/Button";
import CategoryNameField from "../modals/CategoryNameField";
import { DeleteIcon, MoveToCategoryIcon } from "../ui/icons";

const StyledListRow = styled.div`
  border-bottom: 1px solid ${(props) => props.theme.colors.border};
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 12px;
  box-sizing: border-box;

  .row-actions {
    opacity: 0.5;
  }

  &:hover .row-actions,
  &:focus-within .row-actions {
    opacity: 1;
  }

  @media (hover: none) {
    .row-actions {
      opacity: 1;
    }
  }
`;

const ReassignForm = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
`;

const ReassignButtonRow = styled.div`
  display: flex;
  justify-content: flex-end;
  gap: 8px;
`;

const ReassignError = styled.p`
  font-size: 0.85rem;
  font-weight: 600;
  color: ${(props) => props.theme.colors.danger};
  margin: 0;
`;

function ListRow({
  clicked,
  content,
  done,
  markdone,
  onDelete,
  itemKey,
  canReassignCategory,
  categoryNames,
  onReassignCategory,
}) {
  const { t } = useTranslation();
  const [reassigning, setReassigning] = useState(false);
  const [categoryName, setCategoryName] = useState("");
  const [error, setError] = useState(null);

  const startReassign = () => {
    setCategoryName("");
    setError(null);
    setReassigning(true);
  };

  const cancelReassign = () => {
    setReassigning(false);
    setError(null);
  };

  const saveReassign = async () => {
    const trimmed = categoryName.trim();
    if (trimmed.length < 3) {
      setError(t("catalog.categoryTooShort"));
      return;
    }
    const success = await onReassignCategory(trimmed);
    if (success) cancelReassign();
  };

  if (reassigning) {
    return (
      <StyledListRow>
        <ReassignForm>
          <CategoryNameField
            value={categoryName}
            onChange={setCategoryName}
            categories={categoryNames}
            placeholder={t("catalog.categoryPlaceholder")}
          />
          {error && <ReassignError>{error}</ReassignError>}
          <ReassignButtonRow>
            <Button visible btnType="ghost" clicked={cancelReassign}>
              {t("common.cancel")}
            </Button>
            <Button visible clicked={saveReassign}>
              {t("catalog.save")}
            </Button>
          </ReassignButtonRow>
        </ReassignForm>
      </StyledListRow>
    );
  }

  return (
    <StyledListRow>
      {itemKey && (
        <Checkbox
          checked={!!done}
          onChange={() => markdone(itemKey)}
          label={t("item.markDone")}
        />
      )}
      <ListItem content={content} done={done} clicked={clicked} />
      {itemKey ? (
        <div className="row-actions">
          {canReassignCategory && (
            <IconButton
              icon={MoveToCategoryIcon}
              altName={t("catalog.moveItem")}
              clicked={startReassign}
            />
          )}
          <IconButton
            icon={DeleteIcon}
            altName={t("item.delete")}
            clicked={() => onDelete(itemKey)}
          />
        </div>
      ) : null}
    </StyledListRow>
  );
}

export default ListRow;
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/components/lists/ListRow.test.jsx`
Expected: PASS (all tests, including the existing checkbox/delete-button test — `canReassignCategory` is `undefined`/falsy there, so the new icon simply doesn't render).

- [ ] **Step 5: Commit**

```bash
git add src/components/lists/ListRow.jsx src/components/lists/ListRow.test.jsx
git commit -m "Add category-reassignment control to ListRow"
```

---

### Task 9: Wire grouping and reassignment into `ListEditorPage`

**Files:**
- Modify: `src/pages/ListEditorPage.jsx`
- Modify: `src/pages/ListEditorPage.test.jsx`
- Modify: `src/components/lists/ListOfItems.jsx`

**Interfaces:**
- Consumes: `ListOfItems`'s new props (Task 7), `ListRow`'s new props via `ListOfItems` (Task 8), `moveCatalogItemToCategory` from `CatalogContext` (already wired to `CatalogManageModal` in Task 6, reused here for `ListOfItems`).
- Produces: `ListOfItems` is now invoked with full grouping/reassignment props; `manageableCategoryNames` and `isCurrentListOwner` become shared local variables in `ListEditorPage`.

- [ ] **Step 1: Write the failing test**

Add to `src/pages/ListEditorPage.test.jsx`, in a new `describe` block (place it after the existing `describe("ListEditorPage catalogue manage flow", ...)` block):

```jsx
describe("ListEditorPage list-view category reassignment", () => {
  it("only offers the reassign-category control to the list's owner", async () => {
    useAuth.mockReturnValue({
      user: { uid: "user-2", email: "bob@example.com" },
      canEditCatalog: true,
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: {
        list1: { listName: "Nákup", ownerId: "user-1", members: ["user-1", "user-2"] },
      },
      currentListId: "list1",
      currentListName: "Nákup",
      items: { item1: { listItemText: "Mlieko", listItemDone: false } },
    });
    useCatalog.mockReturnValue({
      ...baseCatalog,
      categories: [MLIECNE_CATEGORY],
      catalogItems: [
        { id: "1", text: "Mlieko", categoryId: "cat-1", createdBy: "user-2" },
      ],
      canManageCatalogItem: () => true,
    });

    renderPage();

    expect(
      screen.queryByRole("button", { name: "presunúť položku do inej kategórie" }),
    ).not.toBeInTheDocument();
  });

  it("offers the reassign-category control to the list's owner", async () => {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
      canEditCatalog: true,
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: {
        list1: { listName: "Nákup", ownerId: "user-1", members: ["user-1"] },
      },
      currentListId: "list1",
      currentListName: "Nákup",
      items: { item1: { listItemText: "Mlieko", listItemDone: false } },
    });
    useCatalog.mockReturnValue({
      ...baseCatalog,
      categories: [MLIECNE_CATEGORY],
      catalogItems: [
        { id: "1", text: "Mlieko", categoryId: "cat-1", createdBy: "user-1" },
      ],
      canManageCatalogItem: () => true,
    });

    renderPage();

    expect(
      screen.getByRole("button", { name: "presunúť položku do inej kategórie" }),
    ).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/pages/ListEditorPage.test.jsx -t "category reassignment"`
Expected: FAIL — `ListOfItems` isn't passed the props needed to ever show the icon (and the second test fails because the icon never renders regardless of ownership yet).

- [ ] **Step 3: Wire the new props in `ListEditorPage.jsx`**

In the "Render" section, right after `const isListModalVisible = !!listModalMode;`, add:

```js
  const manageableCategoryNames = categories
    .filter((category) => canManageCategory(category))
    .map((category) => category.name);
  const isCurrentListOwner = lists?.[currentListId]?.ownerId === user.uid;
```

Update the `SaveToCatalogModal`'s `categories` prop to reuse this:

```jsx
        categories={manageableCategoryNames}
```

(replacing the inline `categories.filter((category) => canManageCategory(category)).map((category) => category.name)` expression it currently has).

Update the `<ListOfItems>` invocation to add the new props:

```jsx
            <ListOfItems
              currentListName={currentListName}
              listItems={items}
              catalogItems={catalogItems}
              categories={categories}
              currentUserId={user.uid}
              canManageCatalogItem={canManageCatalogItem}
              isListOwner={isCurrentListOwner}
              manageableCategoryNames={manageableCategoryNames}
              onReassignCategory={moveCatalogItemToCategory}
              loadingListItems={loadingItems}
              clicked={listItemClickHandler}
              markdone={listItemMarkDoneClickHandler}
              onDelete={listItemDeleteClickHandler}
              isDeleteModalVisible={!!deletingItemId}
              listItemDeletingKey={deletingItemId}
              confirmDelete={listItemDeleteConfirmedHandler}
              cancelDelete={listItemDeleteCanceledHandler}
              onCreateButtonClick={() => {
                setIsCreatingListItem(true);
                setListModalMode(null);
                setDeletingListId(null);
                setDeletingItemId(null);
                setLocalError(null);
              }}
              isCreateListItemButtonHidden={
                isCreatingListItem || isUpdating || !!deletingItemId
              }
              isListModalVisible={isListModalVisible}
              onOpenCatalogPicker={handleOpenCatalogPicker}
            />
```

- [ ] **Step 4: Thread the new props from `ListOfItems` down to `ListRow`**

In `src/components/lists/ListOfItems.jsx`, add `canManageCatalogItem`, `isListOwner`, `manageableCategoryNames`, `onReassignCategory` to the destructured props. Update the `entries.map(({ id, item }) => ...)` from Task 7 to also destructure `matchedCatalogItem` and pass the three new props to each `ListRow`:

```jsx
              {entries.map(({ id, item, matchedCatalogItem }) => (
                <ListRow
                  key={id}
                  itemKey={id}
                  clicked={() => clicked(id)}
                  content={item.listItemText}
                  done={item.listItemDone}
                  onDelete={onDelete}
                  markdone={markdone}
                  canReassignCategory={
                    Boolean(matchedCatalogItem) &&
                    isListOwner &&
                    canManageCatalogItem(matchedCatalogItem)
                  }
                  categoryNames={manageableCategoryNames}
                  onReassignCategory={(newCategoryName) =>
                    onReassignCategory(matchedCatalogItem.id, newCategoryName)
                  }
                />
              ))}
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npx vitest run src/pages/ListEditorPage.test.jsx -t "category reassignment"`
Expected: PASS (both tests).

- [ ] **Step 6: Run the full unit suite as a regression check**

Run: `npx vitest run src`
Expected: PASS, no regressions.

- [ ] **Step 7: Commit**

```bash
git add src/pages/ListEditorPage.jsx src/pages/ListEditorPage.test.jsx src/components/lists/ListOfItems.jsx
git commit -m "Wire list-view category reassignment, gated to the list's owner"
```

---

### Task 10: Move the save-to-catalog prompt to item creation; skip persists to Nezaradené

**Files:**
- Modify: `src/pages/ListEditorPage.jsx`
- Modify: `e2e/delete-and-catalog-prompt.spec.js`

**Interfaces:**
- Consumes: `saveToCatalog` from `CatalogContext` (existing), `t("catalog.uncategorized")` (Task 1).
- Produces: no new exported interface — this changes when `savingCatalogItemText` gets set and what skipping does. No new unit tests are added here: there is no existing unit test exercising this trigger today (it's covered end-to-end by `e2e/delete-and-catalog-prompt.spec.js`), so that e2e spec is this task's test, updated to match the new trigger point.

- [ ] **Step 1: Update `e2e/delete-and-catalog-prompt.spec.js` to match the new trigger, and verify it currently fails**

Replace the test body:

```js
import { test, expect } from "@playwright/test";
import { ALICE, login, assertWithinViewport } from "./helpers.js";

test.describe("delete confirmation and catalog prompt", () => {
  test("both dialogs stay fully on-screen regardless of scroll position, and never appear at the same time", async ({
    page,
  }, testInfo) => {
    await login(page, ALICE);
    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    // pad the list out so there's real scroll distance to test against;
    // each fresh item triggers (and immediately dismisses) a save-to-catalog
    // prompt, since none of them match anything in alice's catalog.
    for (let i = 0; i < 10; i += 1) {
      await page
        .getByRole("button", { name: "Pridať novú položku do zoznamu" })
        .click();
      await page.fill("textarea", `Padding item ${i}`);
      await page.click('button:has-text("Pridať")');
      await page.getByRole("button", { name: "Preskočiť" }).click();
    }

    // scroll to the bottom before triggering the delete confirmation
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));

    const deleteButtons = page.getByRole("button", { name: "delete list item" });
    await deleteButtons.last().click();

    const confirmDialog = page.getByText(/Naozaj chcete zmazať/);
    await expect(confirmDialog).toBeVisible();
    assertWithinViewport(page, await confirmDialog.boundingBox());

    await page.screenshot({
      path: `e2e/screenshots/${testInfo.project.name}-delete-confirm-overlay.png`,
    });

    await page.getByRole("button", { name: "Zmazať", exact: true }).click();

    // deleting an already-catalogued item no longer triggers a save prompt.
    await expect(confirmDialog).toHaveCount(0);

    // trigger the catalog prompt by adding one more fresh item instead.
    await page
      .getByRole("button", { name: "Pridať novú položku do zoznamu" })
      .click();
    await page.fill("textarea", "Nová položka");
    await page.click('button:has-text("Pridať")');

    const catalogPrompt = page.getByText(/do katalógu\?/);
    await expect(catalogPrompt).toBeVisible();
    assertWithinViewport(page, await catalogPrompt.boundingBox());

    await page.screenshot({
      path: `e2e/screenshots/${testInfo.project.name}-catalog-prompt-overlay.png`,
    });

    await page.getByRole("button", { name: "Preskočiť" }).click();
    await expect(catalogPrompt).toHaveCount(0);
  });
});
```

Run: `npx playwright test e2e/delete-and-catalog-prompt.spec.js`
Expected: FAIL — no catalog prompt appears after adding "Padding item 0" yet, since the trigger hasn't moved.

- [ ] **Step 2: Move the trigger in `listItemFormSubmitHandler`, remove it from mark-done/delete**

In `listItemFormSubmitHandler`'s create (`else`) branch, change:

```js
      await createItem(listItemText);
      setListItemText("");
      setIsCreatingListItem(false);
```

to:

```js
      await createItem(listItemText);
      if (canEditCatalog !== false && !isInCatalog(listItemText)) {
        setSavingCatalogItemText(listItemText);
      }
      setListItemText("");
      setIsCreatingListItem(false);
```

Remove the trigger from `listItemMarkDoneClickHandler` — change it to:

```js
  const listItemMarkDoneClickHandler = async (id) => {
    const item = items[id];
    const markingDone = !item.listItemDone;
    await updateItem(id, { listItemDone: markingDone });
    setListModalMode(null);
    setDeletingItemId(null);
    setIsCreatingListItem(false);
    setLocalError(null);
  };
```

Remove the trigger from `listItemDeleteConfirmedHandler` — change it to:

```js
  const listItemDeleteConfirmedHandler = async () => {
    await deleteItem(deletingItemId);
    setDeletingItemId(null);
  };
```

- [ ] **Step 3: Make skip persist to Nezaradené**

Change `handleSkipCatalogSave`:

```js
  const handleSkipCatalogSave = async () => {
    await saveToCatalog(savingCatalogItemText, t("catalog.uncategorized"));
    setSavingCatalogItemText(null);
    clearCatalogError();
  };
```

- [ ] **Step 4: Run the e2e test to verify it passes**

Run: `npx playwright test e2e/delete-and-catalog-prompt.spec.js`
Expected: PASS.

- [ ] **Step 5: Run the full unit suite as a regression check**

Run: `npx vitest run src`
Expected: PASS, no regressions.

- [ ] **Step 6: Commit**

```bash
git add src/pages/ListEditorPage.jsx e2e/delete-and-catalog-prompt.spec.js
git commit -m "Prompt for a catalog category on item creation instead of mark-done/delete"
```

---

### Task 11: End-to-end coverage for grouping, reassignment, and shared-list ownership

**Files:**
- Create: `e2e/list-category-grouping.spec.js`

**Interfaces:**
- Consumes: everything built in Tasks 1–10, exercised through the real (mock-mode) app.

- [ ] **Step 1: Check the seeded mock accounts**

Read `src/services/mockStore.js`'s `seed()` function (already read during planning: alice owns "Mliečne"/"Pekáreň"/"Drogéria" catalog categories with items "Mlieko"/"Maslo"/"Chlieb"/"Zubná pasta"; bob owns "Iné" with "Sviečka"; admin owns the system category "Novinky", empty) and `helpers.js` (`ALICE`, `BOB`, `ADMIN`, `login`) before writing the spec, so the scenarios below use real seeded data correctly.

- [ ] **Step 2: Write the e2e spec**

Create `e2e/list-category-grouping.spec.js`:

```js
import { test, expect } from "@playwright/test";
import { ALICE, BOB, login } from "./helpers.js";

test.describe("list view category grouping and reassignment", () => {
  test("adding a fresh item groups it under the picked category once saved", async ({
    page,
  }) => {
    await login(page, ALICE);
    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    await page.getByRole("button", { name: "Pridať novú položku do zoznamu" }).click();
    await page.fill("textarea", "Jablká");
    await page.click('button:has-text("Pridať")');

    await expect(page.getByText(/do katalógu\?/)).toBeVisible();
    await page.getByPlaceholder("Kategória").fill("Ovocie");
    await page.getByRole("button", { name: "Uložiť", exact: true }).click();

    // the new "Ovocie" category heading appears, with "Jablká" grouped under it
    await expect(page.getByText("Ovocie", { exact: true })).toBeVisible();
    await expect(page.getByText("Jablká")).toBeVisible();
  });

  test("skipping the catalog prompt groups the item under Nezaradené", async ({
    page,
  }) => {
    await login(page, ALICE);
    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    await page.getByRole("button", { name: "Pridať novú položku do zoznamu" }).click();
    await page.fill("textarea", "Neznáma vec");
    await page.click('button:has-text("Pridať")');

    await expect(page.getByText(/do katalógu\?/)).toBeVisible();
    await page.getByRole("button", { name: "Preskočiť" }).click();

    await expect(page.getByText("Nezaradené", { exact: true })).toBeVisible();
    await expect(page.getByText("Neznáma vec")).toBeVisible();
  });

  test("the list owner can reassign an item's category, and the manage dialog reflects it", async ({
    page,
  }) => {
    await login(page, ALICE);
    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    // "Chlieb" is seeded under alice's "Pekáreň" category
    await page
      .locator("text=Chlieb")
      .locator("xpath=../..")
      .getByRole("button", { name: "presunúť položku do inej kategórie" })
      .click();
    await page.getByPlaceholder("Kategória").fill("Mliečne");
    await page.getByRole("button", { name: "Uložiť", exact: true }).click();

    // "Chlieb" now groups under "Mliečne" in the list view
    await expect(
      page.locator("text=Mliečne").locator("xpath=..").getByText("Chlieb"),
    ).toBeVisible();

    // opening the manage dialog reflects the same move
    await page.getByLabel("Vybrať z katalógu").click();
    await page.getByText("Spravovať katalóg").click();
    await page.getByText(/^Môj katalóg/).click();
    await page.getByText(/^Mliečne/).click();
    await expect(page.getByText("Chlieb")).toBeVisible();
  });

  test("a non-owner shared-list member does not see the reassign-category control", async ({
    page,
  }) => {
    // bob is a member (not owner) of alice's shared list in the seed data;
    // login as bob and switch to that shared list
    await login(page, BOB);
    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    await expect(
      page.getByRole("button", { name: "presunúť položku do inej kategórie" }),
    ).toHaveCount(0);
  });
});
```

- [ ] **Step 3: Run the new spec**

Run: `npx playwright test e2e/list-category-grouping.spec.js`

If the last test's assumption about "Nákup" being a shared list bob is a non-owner member of doesn't hold against the actual seed data read in Step 1, adjust that test to use whatever seeded shared-list setup actually exists (or, if none does, share alice's "Nákup" list with bob via the UI at the start of that test using the existing "Zdieľať zoznam" share flow, then switch to it as bob) — do not assert against a shared-list setup that doesn't actually exist in the mock seed.

Expected: PASS, all 4 scenarios.

- [ ] **Step 4: Run the full e2e suite as a regression check**

Run: `npm run test:e2e`
Expected: PASS, all specs (including `catalog-manage.spec.js` and `delete-and-catalog-prompt.spec.js` from earlier tasks).

- [ ] **Step 5: Commit**

```bash
git add e2e/list-category-grouping.spec.js
git commit -m "Add e2e coverage for category grouping, reassignment, and shared-list ownership"
```

---

### Task 12: Final verification pass

**Files:** none (verification only).

- [ ] **Step 1: Run the full unit test suite**

Run: `npm test`
Expected: PASS, all files.

- [ ] **Step 2: Run lint**

Run: `npm run lint`
Expected: no errors.

- [ ] **Step 3: Run the production build**

Run: `npm run build`
Expected: succeeds.

- [ ] **Step 4: Run the full Playwright suite**

Run: `npm run test:e2e`
Expected: PASS, all specs.

- [ ] **Step 5: Bump the version**

Per this repo's convention (and the user's explicit instruction for this feature), bump `package.json`'s `version` to `0.13.0` (a minor bump, since this is a substantial user-facing feature, not a patch-sized fix).

```bash
git add package.json
git commit -m "Bump version to 0.13.0"
```

- [ ] **Step 6: Open the PR**

Push the branch and open a PR against `main` referencing issues #18 and #69, following this repo's usual workflow (see any prior PR for the exact format).
