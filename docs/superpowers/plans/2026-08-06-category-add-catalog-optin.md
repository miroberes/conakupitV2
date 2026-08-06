# Category title-bar add: catalog opt-in/opt-out Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the user visibility and control over catalog saves triggered by the category title-bar "+" add flow, replacing today's silent auto-save (named category) and silent no-op (Nezaradené) with an explicit, in-form checkbox or optional category field.

**Architecture:** `ListEditorForm` gains two mutually-exclusive optional render slots — a checkbox and a `CategoryNameField` — driven by new props. `ListDetailsPage` owns the new `skipCatalogSave` / `catalogCategoryName` state, decides which slot to pass based on whether `presetCategory.categoryId` is set, and rewrites the `presetCategory` branch of `listItemFormSubmitHandler` to honor them. No new components; reuses `Checkbox` (`src/components/ui/Checkbox.jsx`) and `CategoryNameField` (`src/components/modals/CategoryNameField.jsx`), both already used elsewhere in the app.

**Tech Stack:** React 18, styled-components, react-i18next, Vitest + @testing-library/react + @testing-library/user-event.

## Global Constraints

- All new user-facing strings are Slovak-first; add matching keys to both `src/locales/en.json` and `src/locales/sk.json` (spec calls for `item.dontSaveToCatalog`, `catalog.optionalCategoryPlaceholder` — exact keys/copy below).
- Checkbox label per spec: *"Neukladať položku aj do katalógu"* (sk) / "Don't also save item to catalog" (en).
- Category field placeholder per spec: *"Kategória pre katalóg (voliteľné)"* (sk) / "Category for catalog (optional)" (en).
- `ListEditorForm.jsx`'s two new props (`catalogCheckbox`, `catalogCategoryField`) are `null` by default and never both non-null at once.
- Preserve existing abort-on-failed-save behavior: if `saveToCatalog` returns falsy, the form stays open (return early, no `createItem`, no state reset).
- Bump `package.json` version (this is a real feature PR) — see project convention of one bump per feature PR.
- Every behavior change needs test coverage — no skipping because the touched files already have coverage elsewhere.

---

## File Structure

- `src/components/ListEditorForm/ListEditorForm.jsx` — modify: add `catalogCheckbox` / `catalogCategoryField` props and their render slot.
- `src/components/ListEditorForm/ListEditorForm.test.jsx` — modify: new `describe` blocks for the two slots.
- `src/pages/ListDetailsPage.jsx` — modify: new state, rewritten `presetCategory` submit branch, new props passed into `<ListEditorForm>`.
- `src/pages/ListDetailsPage.test.jsx` — modify: extend the existing "ListDetailsPage add item from category header" describe block with the four new branch tests, and adjust the two tests whose current assertions assume no checkbox/field exists.
- `src/locales/en.json`, `src/locales/sk.json` — modify: two new keys each.
- `package.json` — modify: version bump.

---

## Task 1: `ListEditorForm` checkbox and category-field slots

**Files:**
- Modify: `src/components/ListEditorForm/ListEditorForm.jsx`
- Test: `src/components/ListEditorForm/ListEditorForm.test.jsx`

**Interfaces:**
- Consumes: `Checkbox` from `../ui/Checkbox` (props: `checked: bool`, `onChange: () => void`, `label: string`), `CategoryNameField` from `../modals/CategoryNameField` (props: `value: string`, `onChange: (string) => void`, `categories: string[]`, `placeholder: string`).
- Produces: `ListEditorForm` accepts two new optional props:
  - `catalogCheckbox: { checked: bool, onChange: () => void } | null` (default `null`)
  - `catalogCategoryField: { value: string, onChange: (string) => void, categories: string[] } | null` (default `null`)
  Later tasks (Task 3) pass these from `ListDetailsPage`.

- [ ] **Step 1: Write failing tests for the checkbox slot**

Add to `src/components/ListEditorForm/ListEditorForm.test.jsx`, after the existing `describe("ListEditorForm move-category button", ...)` block:

```jsx
describe("ListEditorForm catalog checkbox", () => {
  it("renders the checkbox with its label when catalogCheckbox is provided", () => {
    renderForm({ catalogCheckbox: { checked: false, onChange: () => {} } });
    expect(
      screen.getByRole("checkbox", { name: "Neukladať položku aj do katalógu" }),
    ).toBeInTheDocument();
  });

  it("does not render the checkbox when catalogCheckbox is null", () => {
    renderForm({ catalogCheckbox: null });
    expect(
      screen.queryByRole("checkbox", { name: "Neukladať položku aj do katalógu" }),
    ).not.toBeInTheDocument();
  });

  it("reflects the checked state and calls onChange when clicked", async () => {
    const onChange = vi.fn();
    renderForm({ catalogCheckbox: { checked: true, onChange } });

    const checkbox = screen.getByRole("checkbox", {
      name: "Neukladať položku aj do katalógu",
    });
    expect(checkbox).toHaveAttribute("aria-checked", "true");

    await userEvent.click(checkbox);
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});

describe("ListEditorForm catalog category field", () => {
  it("renders the category field with its placeholder when catalogCategoryField is provided", () => {
    renderForm({
      catalogCategoryField: { value: "", onChange: () => {}, categories: [] },
    });
    expect(
      screen.getByPlaceholderText("Kategória pre katalóg (voliteľné)"),
    ).toBeInTheDocument();
  });

  it("does not render the category field when catalogCategoryField is null", () => {
    renderForm({ catalogCategoryField: null });
    expect(
      screen.queryByPlaceholderText("Kategória pre katalóg (voliteľné)"),
    ).not.toBeInTheDocument();
  });

  it("shows category suggestion chips and calls onChange when one is tapped", async () => {
    const onChange = vi.fn();
    renderForm({
      catalogCategoryField: {
        value: "",
        onChange,
        categories: ["Ovocie", "Mliečne"],
      },
    });

    expect(screen.getByText("Mliečne")).toBeInTheDocument();
    await userEvent.click(screen.getByText("Ovocie"));
    expect(onChange).toHaveBeenCalledWith("Ovocie");
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- ListEditorForm`
Expected: FAIL — no checkbox/category-field rendered yet (role/placeholder not found).

- [ ] **Step 3: Implement the two slots in `ListEditorForm.jsx`**

Add imports at the top of `src/components/ListEditorForm/ListEditorForm.jsx`:

```jsx
import Checkbox from "../ui/Checkbox";
import CategoryNameField from "../modals/CategoryNameField";
```

Add a styled row for the checkbox, near the other styled-component definitions (after `ErrorText`):

```jsx
const CheckboxRow = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 0.9rem;
  color: ${(props) => props.theme.colors.text};
`;
```

Add the two new props to the `ListEditorForm` function signature, with defaults:

```jsx
function ListEditorForm({
  listItemText,
  listItemUpdating,
  onSubmit,
  updating,
  onChange,
  submitButtonCaption,
  isSubmitDisabled,
  onCancel,
  catalogItems = [],
  onPickCatalogItem,
  onOpenCatalogPicker,
  onOpenMoveCategory,
  catalogCheckbox = null,
  catalogCategoryField = null,
  errorMessage,
}) {
```

Insert the render slot right after the `SuggestionList` block and before `ButtonRow`:

```jsx
      {catalogCheckbox && (
        <CheckboxRow>
          <Checkbox
            checked={catalogCheckbox.checked}
            onChange={catalogCheckbox.onChange}
            label={t("item.dontSaveToCatalog")}
          />
          {t("item.dontSaveToCatalog")}
        </CheckboxRow>
      )}
      {catalogCategoryField && (
        <CategoryNameField
          value={catalogCategoryField.value}
          onChange={catalogCategoryField.onChange}
          categories={catalogCategoryField.categories}
          placeholder={t("catalog.optionalCategoryPlaceholder")}
        />
      )}
```

Add the two new locale keys (Task 4 covers the full locale file edits, but add them now so this task's tests pass in isolation):

`src/locales/sk.json` — add near the other `item.*` keys:
```json
  "item.dontSaveToCatalog": "Neukladať položku aj do katalógu",
```
and near the other `catalog.*` keys:
```json
  "catalog.optionalCategoryPlaceholder": "Kategória pre katalóg (voliteľné)",
```

`src/locales/en.json` — same positions:
```json
  "item.dontSaveToCatalog": "Don't also save item to catalog",
```
```json
  "catalog.optionalCategoryPlaceholder": "Category for catalog (optional)",
```

(Existing JSON keys have no trailing comma on the last entry in each file — match whatever the surrounding lines already do; don't break JSON validity.)

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- ListEditorForm`
Expected: PASS — all `ListEditorForm.test.jsx` tests green, including the six new ones.

- [ ] **Step 5: Commit**

```bash
git add src/components/ListEditorForm/ListEditorForm.jsx src/components/ListEditorForm/ListEditorForm.test.jsx src/locales/en.json src/locales/sk.json
git commit -m "feat: add catalog checkbox and category-field slots to ListEditorForm"
```

---

## Task 2: `ListDetailsPage` state and submit-handler rewrite

**Files:**
- Modify: `src/pages/ListDetailsPage.jsx`

**Interfaces:**
- Consumes: `ListEditorForm`'s `catalogCheckbox` / `catalogCategoryField` props (Task 1). `useCatalog()`'s `isInCatalog(text)`, `saveToCatalog(text, categoryName)`, `categorySuggestionNames` (all pre-existing, unchanged signatures).
- Produces: no new exports — this task only changes `ListDetailsPage`'s internal state and JSX. Task 3 (tests) depends on the exact prop names/behavior this task establishes.

- [ ] **Step 1: Add new state**

In `src/pages/ListDetailsPage.jsx`, next to the existing `presetCategory` state declaration (around line 228):

```jsx
  const [presetCategory, setPresetCategory] = useState(null);
  const [skipCatalogSave, setSkipCatalogSave] = useState(false);
  const [catalogCategoryName, setCatalogCategoryName] = useState("");
```

- [ ] **Step 2: Reset the new state alongside `presetCategory`**

In `cancelListItemEditingHandler` (around line 296-304), add the two resets next to `setPresetCategory(null)`:

```jsx
  const cancelListItemEditingHandler = (event) => {
    event.preventDefault();
    setIsCreatingListItem(false);
    setListItemText("");
    setEditingItem(null);
    setIsReassigningCategory(false);
    setPresetCategory(null);
    setSkipCatalogSave(false);
    setCatalogCategoryName("");
    setLocalError(null);
  };
```

In `handleAddItemToCategoryClick` (around line 306-312), reset them when a fresh preset-category form is opened (covers re-opening after a previous open left stale values — the cancel handler already covers the cancel path, but a user can also click a different category header while... actually the form re-opens fresh each click, still reset defensively since `setPresetCategory` is called with new values here):

```jsx
  const handleAddItemToCategoryClick = (categoryId, categoryName) => {
    setPresetCategory({ categoryId, categoryName });
    setSkipCatalogSave(false);
    setCatalogCategoryName("");
    setIsCreatingListItem(true);
    setEditingItem(null);
    setDeletingItemId(null);
    setLocalError(null);
  };
```

- [ ] **Step 3: Rewrite the `presetCategory` submit branch**

Replace the current block (around lines 273-285):

```jsx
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
```

with:

```jsx
      if (presetCategory) {
        const { categoryId: presetCategoryId, categoryName } = presetCategory;
        let categoryId = presetCategoryId;
        if (presetCategoryId) {
          if (!isInCatalog(listItemText) && !skipCatalogSave) {
            categoryId = await saveToCatalog(listItemText, categoryName);
            if (!categoryId) return;
          }
        } else {
          const trimmedCatalogCategoryName = catalogCategoryName.trim();
          if (trimmedCatalogCategoryName) {
            categoryId = await saveToCatalog(
              listItemText,
              trimmedCatalogCategoryName,
            );
            if (!categoryId) return;
          }
        }
        await createItem(listItemText, categoryId);
        setPresetCategory(null);
        setSkipCatalogSave(false);
        setCatalogCategoryName("");
        setListItemText("");
        setIsCreatingListItem(false);
        return;
      }
```

Note: `categoryId` for the uncategorized (`presetCategoryId` falsy) path starts as `undefined` (that's what `presetCategory.categoryId` is when `handleAddItemToCategoryClick` is called for "Nezaradené" — confirm by checking the caller in `ListOfItems`/category header, which passes `undefined`/`null` for the uncategorized section). This matches today's `createItem(listItemText, undefined)` behavior when the field is left blank.

- [ ] **Step 4: Wire the new props into `<ListEditorForm>`**

In the JSX (around lines 624-661), add `catalogCheckbox` and `catalogCategoryField` props:

```jsx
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
            isSubmitDisabled={isSubmitDisabled}
            onCancel={cancelListItemEditingHandler}
            catalogItems={presetCategory ? [] : catalogItems}
            onPickCatalogItem={
              isUpdating || presetCategory
                ? undefined
                : handlePickCatalogItemFromAutocomplete
            }
            onOpenCatalogPicker={
              isUpdating || presetCategory
                ? undefined
                : handleOpenCatalogPicker
            }
            onOpenMoveCategory={
              isUpdating ? () => setIsReassigningCategory(true) : undefined
            }
            catalogCheckbox={
              presetCategory?.categoryId && !isInCatalog(listItemText)
                ? { checked: skipCatalogSave, onChange: () => setSkipCatalogSave((v) => !v) }
                : null
            }
            catalogCategoryField={
              presetCategory && !presetCategory.categoryId
                ? {
                    value: catalogCategoryName,
                    onChange: setCatalogCategoryName,
                    categories: categorySuggestionNames,
                  }
                : null
            }
            errorMessage={
              isCatalogPickerVisible
                ? null
                : error || (presetCategory ? catalogError : null)
            }
          />
```

The checkbox visibility recalculates on every render because it re-evaluates `isInCatalog(listItemText)` against the current `listItemText` state — same "recalculates as the user types" behavior the spec asks for (mirrors how `ListEditorForm`'s own `suggestions` recompute on every render from `currentValue`).

- [ ] **Step 5: Manually sanity-check with the dev server**

Run: `npm run dev:mock`, log in as `alice@example.com` / `Alice1234`.
- Open a named category's "+" button, type a brand-new item name → checkbox appears, unchecked, labeled "Neukladať položku aj do katalógu". Submit → item appears in that category AND in the catalog (verify via the catalog picker).
- Repeat, but check the checkbox before submitting → item appears in the category only; catalog picker does not show it.
- Type an item name that's already in the catalog under that category → no checkbox appears.
- Open "Nezaradené"'s "+" button → optional category field appears, placeholder "Kategória pre katalóg (voliteľné)". Leave blank, submit → item has no category, catalog untouched.
- Repeat, fill in a category name (existing or new) → item is created under that category, and appears in the catalog under it.

Stop the dev server once verified.

- [ ] **Step 6: Commit**

```bash
git add src/pages/ListDetailsPage.jsx
git commit -m "feat: give the category title-bar add form explicit catalog opt-in/opt-out"
```

---

## Task 3: `ListDetailsPage` test coverage for the four branches

**Files:**
- Modify: `src/pages/ListDetailsPage.test.jsx`

**Interfaces:**
- Consumes: everything from Task 2 — `skipCatalogSave`/`catalogCategoryName` state, the rewritten submit branch, the `catalogCheckbox`/`catalogCategoryField` props. Test-visible surface: a checkbox with accessible name "Neukladať položku aj do katalógu" (role `checkbox`), a text field with placeholder "Kategória pre katalóg (voliteľné)".
- Produces: nothing consumed by later tasks.

**Known plan correction (discovered while executing Task 2):** the Nezaradené path's `CategoryNameField` renders a second `<input>` with `role="textbox"` alongside the item-text `<textarea>` (also `role="textbox"`). Any test that opens the Nezaradené preset-category form and calls `screen.getByRole("textbox")` now throws "Found multiple elements with the role textbox". Fix required in **two** places:
1. The pre-existing test `"submitting via Nezaradené creates the item with no categoryId and does not touch the catalog"` (currently around line 784, written before this plan) now fails for this reason — it must be updated as part of this task, not left as-is.
2. In the four new tests below that touch the Nezaradené path (`"Nezaradené with a category name filled in..."`, `"Nezaradené left blank..."`, `"leaves the form open... for Nezaradené..."`), use `screen.getAllByRole("textbox")[0]` instead of `screen.getByRole("textbox")` for the item-text textarea — it renders first in the DOM (before the category field), so index `[0]` reliably selects it.

- [ ] **Step 0: Fix the pre-existing Nezaradené test's now-ambiguous query**

In `src/pages/ListDetailsPage.test.jsx`, find the existing test `"submitting via Nezaradené creates the item with no categoryId and does not touch the catalog"` (around line 784) and change:

```jsx
    await userEvent.type(screen.getByRole("textbox"), "Hruška");
```

to:

```jsx
    await userEvent.type(screen.getAllByRole("textbox")[0], "Hruška");
```

Run `npm test -- ListDetailsPage` and confirm this one test now passes again (it was failing after Task 2, per that task's report).

- [ ] **Step 1: Write the failing tests**

Add these tests inside the existing `describe("ListDetailsPage add item from category header", ...)` block in `src/pages/ListDetailsPage.test.jsx`, after the `"still blocks too-short item text..."` test (find its closing `});` and insert after it, before the block's final closing `});`):

```jsx
  it("named category, checkbox unchecked (default): creates the item and saves it to the catalog", async () => {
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
    expect(
      screen.getByRole("checkbox", { name: "Neukladať položku aj do katalógu" }),
    ).toHaveAttribute("aria-checked", "false");
    await userEvent.type(screen.getByRole("textbox"), "Maslo");
    await userEvent.click(screen.getByText("Pridať"));

    expect(saveToCatalog).toHaveBeenCalledWith("Maslo", "Mliečne");
    expect(createItem).toHaveBeenCalledWith("Maslo", "cat-1");
  });

  it("named category, checkbox checked: creates the item in the category only, no catalog write", async () => {
    const createItem = vi.fn();
    const saveToCatalog = vi.fn();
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
    await userEvent.click(
      screen.getByRole("checkbox", { name: "Neukladať položku aj do katalógu" }),
    );
    await userEvent.click(screen.getByText("Pridať"));

    expect(saveToCatalog).not.toHaveBeenCalled();
    expect(createItem).toHaveBeenCalledWith("Maslo", "cat-1");
  });

  it("Nezaradené with a category name filled in: saves to the catalog under that category and categorizes the item", async () => {
    const createItem = vi.fn();
    const saveToCatalog = vi.fn().mockResolvedValue("cat-new");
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
    await userEvent.type(screen.getAllByRole("textbox")[0], "Hruška");
    await userEvent.type(
      screen.getByPlaceholderText("Kategória pre katalóg (voliteľné)"),
      "Ovocie",
    );
    await userEvent.click(screen.getByText("Pridať"));

    expect(saveToCatalog).toHaveBeenCalledWith("Hruška", "Ovocie");
    expect(createItem).toHaveBeenCalledWith("Hruška", "cat-new");
  });

  it("Nezaradené left blank: creates the item with no category and does not touch the catalog", async () => {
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
    expect(
      screen.getByPlaceholderText("Kategória pre katalóg (voliteľné)"),
    ).toHaveValue("");
    await userEvent.type(screen.getAllByRole("textbox")[0], "Hruška");
    await userEvent.click(screen.getByText("Pridať"));

    expect(saveToCatalog).not.toHaveBeenCalled();
    expect(createItem).toHaveBeenCalledWith("Hruška", undefined);
  });

  it("named category, item already in catalog: no checkbox is rendered", async () => {
    const categories = [
      { id: "cat-1", name: "Mliečne", createdBy: "user-1", isSystem: false },
    ];
    setup(
      { isInCatalog: () => true, categories },
      { items: { item1: { listItemText: "Jogurt", listItemDone: false, categoryId: "cat-1" } } },
    );

    await userEvent.click(
      screen.getByRole("button", { name: "Pridať položku do kategórie Mliečne" }),
    );
    await userEvent.type(screen.getByRole("textbox"), "Maslo");

    expect(
      screen.queryByRole("checkbox", { name: "Neukladať položku aj do katalógu" }),
    ).not.toBeInTheDocument();
  });

  it("leaves the form open and does not create the item if saveToCatalog fails for Nezaradené with a category filled in", async () => {
    const createItem = vi.fn();
    const saveToCatalog = vi.fn().mockResolvedValue(null);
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
    await userEvent.type(screen.getAllByRole("textbox")[0], "Hruška");
    await userEvent.type(
      screen.getByPlaceholderText("Kategória pre katalóg (voliteľné)"),
      "Ovocie",
    );
    await userEvent.click(screen.getByText("Pridať"));

    expect(createItem).not.toHaveBeenCalled();
    expect(screen.getAllByRole("textbox")[0]).toBeInTheDocument();
  });
```

- [ ] **Step 2: Run tests to verify the new tests fail**

Run: `npm test -- ListDetailsPage`
Expected: FAIL on the new tests (checkbox/field not found, or wrong `saveToCatalog`/`createItem` args) since Task 2's implementation is required for them to pass. If Task 2 was already completed first (recommended order), these should already pass — in that case this step instead confirms they'd have failed against the pre-Task-2 code by checking out the prior commit is unnecessary; just proceed to Step 3 to confirm green.

- [ ] **Step 3: Run tests to verify they pass**

Run: `npm test -- ListDetailsPage`
Expected: PASS — all tests in `ListDetailsPage.test.jsx` green, including the six new ones. The pre-existing "dual-writes to the catalog..." test (line 806) continues to pass unmodified, since the checkbox defaults unchecked. The "submitting via Nezaradené..." test (line 784) needed the Step 0 query fix above, but its assertions and behavior are otherwise unmodified — the category field defaults blank.

- [ ] **Step 4: Commit**

```bash
git add src/pages/ListDetailsPage.test.jsx
git commit -m "test: cover catalog opt-in/opt-out branches for the category title-bar add form"
```

---

## Task 4: Version bump and final locale check

**Files:**
- Modify: `package.json`
- Verify: `src/locales/en.json`, `src/locales/sk.json` (keys already added in Task 1)

**Interfaces:**
- Consumes: nothing new.
- Produces: nothing consumed by later tasks — this is the last task.

- [ ] **Step 1: Bump the version**

In `package.json`, bump the patch version from whatever Task 1's commit left in place (check current value first — `grep '"version"' package.json`) up by one patch level, e.g. `0.22.9` → `0.22.10`. Edit the `"version"` field directly.

- [ ] **Step 2: Verify both locale files are valid JSON and contain the new keys**

Run:
```bash
node -e "JSON.parse(require('fs').readFileSync('src/locales/en.json'))" && echo "en.json OK"
node -e "JSON.parse(require('fs').readFileSync('src/locales/sk.json'))" && echo "sk.json OK"
grep -c "item.dontSaveToCatalog\|catalog.optionalCategoryPlaceholder" src/locales/en.json src/locales/sk.json
```
Expected: both files print OK, and the grep count is 2 for each file.

- [ ] **Step 3: Run the full test suite and lint**

Run: `npm test && npm run lint`
Expected: all tests pass, no lint errors.

- [ ] **Step 4: Commit**

```bash
git add package.json
git commit -m "chore: bump version for category title-bar add catalog opt-in/opt-out"
```

---

## Self-Review Notes

- **Spec coverage:** named-category checkbox (Task 1+2+3), Nezaradené category field (Task 1+2+3), checkbox visibility recalculating as user types (Task 2 Step 4, re-evaluated each render), abort-on-failed-save preserved for both branches (Task 2 Step 3, Task 3 failure tests), reset on cancel/re-open (Task 2 Step 2), new i18n keys (Task 1 Step 3), `ListEditorForm.test.jsx` coverage for both slots + neither (Task 1 Step 1), `ListDetailsPage` four-branch coverage (Task 3).
- **Out of scope confirmed untouched:** `AssignItemCategoryModal`/`handleConfirmCategoryAssignment`/`pendingCategoryAssignment` flow is not modified by any task.
- **Type/name consistency:** `catalogCheckbox: { checked, onChange }` and `catalogCategoryField: { value, onChange, categories }` are used identically in Task 1 (component) and Task 2 (caller) and asserted in Task 3 (tests).
