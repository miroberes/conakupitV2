# Reserved Category Name Guard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Prevent users from creating or renaming a catalog category to the pseudo-group label "Nezaradené"/"Uncategorized" (in either app locale), which today produces two visually-identical groups in the item list.

**Architecture:** Add a locale-independent normalization function and a reserved-name set built from both locales' raw `catalog.uncategorized` strings in `src/contexts/CatalogContext.jsx`. Guard `resolveOwnCategoryId`, `resolveCategoryId`, and `renameCategory` with it, reusing the existing `catalogError` state / `catch` pattern already used by `categoryNotEmpty`. Separately, upgrade the existing own-category dedup match (used by the same two resolve functions) to use the same normalization, so accent-only name drift no longer creates duplicate user categories.

**Tech Stack:** React, react-i18next, Vitest, @testing-library/react, @testing-library/user-event.

## Global Constraints

- Reserved-name set must be built from the raw `sk`/`en` locale JSON (`src/locales/sk.json`, `src/locales/en.json`), not from `i18next`/`t()`, so the check is independent of the current user's active UI language.
- Normalization: `s.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")` — strips the Unicode combining-diacritical-marks range after NFD decomposition.
- New locale key: `catalog.reservedCategoryName`, sk: `Názov "{{name}}" je vyhradený systémom`, en: `"{{name}}" is a reserved name`.
- Guard call sites: `resolveOwnCategoryId`, `resolveCategoryId` (guard on `categoryName`), `renameCategory` (guard on `newName`) — all at the top of the existing `try` block, matching the existing `catch (err) { setCatalogError(err.message); }` / `return false` pattern.
- Bump `package.json` version in the same PR (0.22.10 → 0.22.11), per project convention.
- Known limitation, out of scope: cross-script homoglyphs and non-decomposable Latin-extended letters (`ø`, `đ`, `ß`, `ł`) are not caught — note this as a code comment, don't attempt to fix it.

---

### Task 1: Reserved-name guard on resolve/rename

**Files:**
- Modify: `src/contexts/CatalogContext.jsx`
- Modify: `src/locales/sk.json`, `src/locales/en.json`
- Test: `src/contexts/CatalogContext.test.jsx`

**Interfaces:**
- Produces: module-level `normalizeForComparison(s: string): string` and `RESERVED_CATEGORY_NAMES: Set<string>` in `CatalogContext.jsx`, and an in-component `assertNotReserved(name: string): void` (throws `Error` with the translated message) — Task 2 reuses `normalizeForComparison`.

- [ ] **Step 1: Add the new locale key**

In `src/locales/sk.json`, add next to the existing `catalog.uncategorized`/`catalog.categoryNotEmpty` keys (around line 89):

```json
  "catalog.reservedCategoryName": "Názov \"{{name}}\" je vyhradený systémom",
```

In `src/locales/en.json`, same position:

```json
  "catalog.reservedCategoryName": "\"{{name}}\" is a reserved name",
```

Keep valid JSON (comma placement) — run `npm run lint` later to confirm.

- [ ] **Step 2: Write failing tests for the reserved-name guard**

Add near the top of `src/contexts/CatalogContext.test.jsx`, replace the side-effect-only i18n import with a bound one so tests can compute the expected translated message:

```js
import i18n from "../i18n";
```

(replacing the existing `import "../i18n";` line).

Add these probe components after `ResolveCategoryIdProbe` (after the existing `describe("CatalogContext resolveCategoryId"...)` block, i.e. after line ~945 where `findOwnCatalogItemByText` describe block starts — insert before it) and the new `describe` blocks:

```js
const RESERVED_NAME_VARIANTS = [
  "Nezaradené",
  "nezaradene",
  "  NEZARADENÉ  ",
  "Uncategorized",
  "uncategorized",
];

function ResolveOwnCategoryIdNameProbe() {
  const { resolveOwnCategoryId, catalogError } = useCatalog();
  const [name, setName] = useState("");
  const [result, setResult] = useState(null);
  return (
    <div>
      <input value={name} onChange={(e) => setName(e.target.value)} />
      <button
        type="button"
        onClick={async () => setResult(await resolveOwnCategoryId(name))}
      >
        resolve-own
      </button>
      <span data-testid="result">{result ?? "null"}</span>
      <span data-testid="error">{catalogError ?? ""}</span>
    </div>
  );
}

describe("CatalogContext resolveOwnCategoryId reserved name guard", () => {
  it.each(RESERVED_NAME_VARIANTS)(
    "rejects %j without creating a category",
    async (name) => {
      render(
        <CatalogProvider>
          <ResolveOwnCategoryIdNameProbe />
        </CatalogProvider>,
      );
      emitCategories([]);
      emitCatalog([]);

      await userEvent.type(screen.getByRole("textbox"), name);
      await userEvent.click(screen.getByText("resolve-own"));

      expect(createCategory).not.toHaveBeenCalled();
      expect(screen.getByTestId("result")).toHaveTextContent("null");
      expect(screen.getByTestId("error")).toHaveTextContent(
        i18n.t("catalog.reservedCategoryName", { name: name.trim() }),
      );
    },
  );
});

function ResolveCategoryIdNameProbe() {
  const { resolveCategoryId, catalogError } = useCatalog();
  const [name, setName] = useState("");
  const [result, setResult] = useState(null);
  return (
    <div>
      <input value={name} onChange={(e) => setName(e.target.value)} />
      <button
        type="button"
        onClick={async () => setResult(await resolveCategoryId(name))}
      >
        resolve
      </button>
      <span data-testid="result">{result ?? "null"}</span>
      <span data-testid="error">{catalogError ?? ""}</span>
    </div>
  );
}

describe("CatalogContext resolveCategoryId reserved name guard", () => {
  it.each(RESERVED_NAME_VARIANTS)(
    "rejects %j without creating a category",
    async (name) => {
      render(
        <CatalogProvider>
          <ResolveCategoryIdNameProbe />
        </CatalogProvider>,
      );
      emitCategories([]);
      emitCatalog([]);

      await userEvent.type(screen.getByRole("textbox"), name);
      await userEvent.click(screen.getByText("resolve"));

      expect(createCategory).not.toHaveBeenCalled();
      expect(screen.getByTestId("result")).toHaveTextContent("null");
      expect(screen.getByTestId("error")).toHaveTextContent(
        i18n.t("catalog.reservedCategoryName", { name: name.trim() }),
      );
    },
  );
});

function RenameCategoryNameProbe() {
  const { renameCategory: contextRenameCategory, catalogError } =
    useCatalog();
  const [newName, setNewName] = useState("");
  const [result, setResult] = useState(null);
  return (
    <div>
      <input value={newName} onChange={(e) => setNewName(e.target.value)} />
      <button
        type="button"
        onClick={async () =>
          setResult(await contextRenameCategory("cat-1", newName))
        }
      >
        rename
      </button>
      <span data-testid="result">{String(result)}</span>
      <span data-testid="error">{catalogError ?? ""}</span>
    </div>
  );
}

describe("CatalogContext renameCategory reserved name guard", () => {
  it.each(RESERVED_NAME_VARIANTS)(
    "rejects %j without calling the rename service",
    async (newName) => {
      render(
        <CatalogProvider>
          <RenameCategoryNameProbe />
        </CatalogProvider>,
      );
      emitCategories([]);
      emitCatalog([]);

      await userEvent.type(screen.getByRole("textbox"), newName);
      await userEvent.click(screen.getByText("rename"));

      expect(renameCategory).not.toHaveBeenCalled();
      expect(screen.getByTestId("result")).toHaveTextContent("false");
      expect(screen.getByTestId("error")).toHaveTextContent(
        i18n.t("catalog.reservedCategoryName", { name: newName.trim() }),
      );
    },
  );
});
```

- [ ] **Step 3: Run the new tests to verify they fail**

Run: `npm test -- CatalogContext -t "reserved name guard"`
Expected: FAIL — `resolveOwnCategoryId`/`resolveCategoryId` create a category and resolve to a non-null id instead of rejecting; `renameCategory` calls the mocked service and returns `true`.

- [ ] **Step 4: Implement the guard in `CatalogContext.jsx`**

Add imports at the top of `src/contexts/CatalogContext.jsx` (after the existing `import { useAuth } from "./AuthContext";` line):

```js
import en from "../locales/en.json";
import sk from "../locales/sk.json";
```

Add module-level constants after the imports, before `const CatalogContext = createContext(null);`:

```js
// Cross-script homoglyphs (e.g. Cyrillic look-alikes) and non-decomposable
// Latin-extended letters (ø, đ, ß, ł) are not caught by this normalization —
// out of scope for this guard, see issue #139.
const normalizeForComparison = (s) =>
  s
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");

const RESERVED_CATEGORY_NAMES = new Set(
  [sk["catalog.uncategorized"], en["catalog.uncategorized"]].map(
    normalizeForComparison,
  ),
);
```

Inside `CatalogProvider`, after `const { t } = useTranslation();`, add:

```js
const assertNotReserved = (name) => {
  if (RESERVED_CATEGORY_NAMES.has(normalizeForComparison(name))) {
    throw new Error(
      t("catalog.reservedCategoryName", { name: name.trim() }),
    );
  }
};
```

Guard the three functions — add `assertNotReserved(categoryName);` as the first line of the `try` block in `resolveOwnCategoryId`:

```js
const resolveOwnCategoryId = async (categoryName) => {
    try {
      assertNotReserved(categoryName);
      const trimmedName = categoryName.trim();
```

Same in `resolveCategoryId`:

```js
const resolveCategoryId = async (categoryName) => {
    try {
      assertNotReserved(categoryName);
      const trimmedName = categoryName.trim();
```

And in `renameCategory`, guarding `newName`:

```js
const renameCategory = async (categoryId, newName) => {
    try {
      assertNotReserved(newName);
      await serviceRenameCategory(categoryId, newName);
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npm test -- CatalogContext -t "reserved name guard"`
Expected: PASS for all three `describe` blocks (5 variants × 3 functions = 15 tests).

- [ ] **Step 6: Run the full CatalogContext suite to check for regressions**

Run: `npm test -- CatalogContext`
Expected: PASS — existing `resolveOwnCategoryId`, `resolveCategoryId`, `renameCategory` tests (using non-reserved names like `"Mliečne"`, `"Chladené"`) are unaffected.

- [ ] **Step 7: Commit**

```bash
git add src/contexts/CatalogContext.jsx src/contexts/CatalogContext.test.jsx src/locales/sk.json src/locales/en.json
git commit -m "feat: reject reserved category names in resolve/rename flows"
```

---

### Task 2: Diacritic-aware dedup for own-category name matching

**Files:**
- Modify: `src/contexts/CatalogContext.jsx`
- Test: `src/contexts/CatalogContext.test.jsx`

**Interfaces:**
- Consumes: `normalizeForComparison` from Task 1 (already module-level in the same file).

- [ ] **Step 1: Write a failing test for accent-insensitive dedup**

Add after the `describe("CatalogContext resolveOwnCategoryId"...)` block's existing tests (inside that same `describe`, as a new `it`):

```js
  it("reuses the user's own category when the typed name differs only by diacritics", async () => {
    render(
      <CatalogProvider>
        <ResolveOwnCategoryIdNameProbe />
      </CatalogProvider>,
    );
    emitCategories([
      { id: "cat-1", name: "Čaj", createdBy: "test-uid", isSystem: false },
    ]);
    emitCatalog([]);

    await userEvent.type(screen.getByRole("textbox"), "caj");
    await userEvent.click(screen.getByText("resolve-own"));

    expect(createCategory).not.toHaveBeenCalled();
    expect(screen.getByTestId("result")).toHaveTextContent("cat-1");
  });
```

(This reuses `ResolveOwnCategoryIdNameProbe` added in Task 1, so it must run after Task 1 is merged.)

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- CatalogContext -t "differs only by diacritics"`
Expected: FAIL — `"caj".toLowerCase()` (`"caj"`) does not equal `"Čaj".toLowerCase()` (`"čaj"`) under the current `.trim().toLowerCase()` comparison, so `resolveOwnCategoryId` creates a new category (`createCategory` gets called) instead of reusing `cat-1`.

- [ ] **Step 3: Replace the two dedup comparisons with `normalizeForComparison`**

In `src/contexts/CatalogContext.jsx`, in `resolveOwnCategoryId`:

```js
      const existing = manageable.find(
        (c) => normalizeForComparison(c.name) === normalizeForComparison(trimmedName),
      );
```

(replacing `(c) => c.name.trim().toLowerCase() === trimmedName.toLowerCase()`)

In `resolveCategoryId`:

```js
      const existing = ownAndSystemCategories.find(
        (c) => normalizeForComparison(c.name) === normalizeForComparison(trimmedName),
      );
```

(replacing the equivalent line)

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test -- CatalogContext -t "differs only by diacritics"`
Expected: PASS

- [ ] **Step 5: Run the full CatalogContext suite**

Run: `npm test -- CatalogContext`
Expected: PASS — all prior tests (Task 1's guard tests, and pre-existing resolve/save/rename tests) still pass.

- [ ] **Step 6: Run the full test suite and lint**

Run: `npm test && npm run lint`
Expected: PASS with no lint errors.

- [ ] **Step 7: Bump the package version**

In `package.json`, change:

```json
  "version": "0.22.10",
```

to:

```json
  "version": "0.22.11",
```

- [ ] **Step 8: Commit**

```bash
git add src/contexts/CatalogContext.jsx src/contexts/CatalogContext.test.jsx package.json
git commit -m "fix: match own category names by diacritic-insensitive comparison"
```
