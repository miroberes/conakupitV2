# Add Multiple Items At Once — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the add-item textarea accept a pasted/typed multi-line block and create one item per line, with an all-or-nothing validation pass and a new review modal that groups lines by existing catalog match before creating them.

**Architecture:** Pure validation/splitting helpers in `listValidation.js`, a new standalone `AssignBatchCategoryModal` component (mirroring the existing `AssignItemCategoryModal`), and orchestration changes in `ListDetailsPage.jsx`'s existing `listItemFormSubmitHandler` that branch into batch mode when the textarea has 2+ non-empty lines. The single-line path is untouched.

**Tech Stack:** React 18, styled-components, react-i18next, Vitest + Testing Library (`@testing-library/user-event`), existing `CatalogContext`/`ListsContext`.

## Global Constraints

- Design doc: `docs/superpowers/specs/2026-08-24-add-multiple-items-design.md`. Every task below implements one section of it — do not deviate from the categorization/validation rules described there.
- The single-item path (1 line submitted) must remain byte-for-byte behaviorally identical — same functions called, same modals, same error strings.
- No Firestore schema or rules changes. Every write is an existing-shape `createItem`/`saveToCatalog`/`moveCatalogItemToCategory` call.
- All UI strings are Slovak-first; every new locale key needs both `src/locales/sk.json` and `src/locales/en.json` entries (enforced by `src/locales/locales.test.js`, which just checks both files have the same set of keys).
- All styling via `styled-components`, colors/spacing sourced from `src/theme.js` tokens only (e.g. `theme.colors.textMuted`), never hardcoded.
- Run `npm test` (not a filtered run) before each commit to catch cross-file regressions; run `npm run lint` before the final commit.
- Bump `package.json`'s `version` (currently `0.25.4`) as the last step, in this same PR.

---

### Task 1: Batch line-splitting and validation helpers

**Files:**
- Modify: `src/utils/listValidation.js`
- Test: `src/utils/listValidation.test.js`

**Interfaces:**
- Produces: `splitBatchLines(text: string): string[]` — splits on `\n`, trims each line, drops empty lines.
- Produces: `findInvalidBatchLine(items, lines: string[]): { line: string, reason: "tooShort" | "duplicateExisting" | "duplicateInBatch" } | null` — scans `lines` in order and returns the first invalid one, or `null` if all are valid and mutually unique. Reuses the existing `isNameTooShort` and `isDuplicateListItem` from the same file.

- [ ] **Step 1: Write the failing tests**

Add to the top of `src/utils/listValidation.test.js`, replacing the existing import line:

```js
import {
  findInvalidBatchLine,
  isDuplicateListItem,
  isNameTooShort,
  splitBatchLines,
} from "./listValidation";
```

Append these new `describe` blocks at the end of the file:

```js
describe("splitBatchLines", () => {
  it("splits on newlines, trimming each line and dropping blank ones", () => {
    expect(splitBatchLines("Mlieko\n  Chlieb  \n\nMaslo\n")).toEqual([
      "Mlieko",
      "Chlieb",
      "Maslo",
    ]);
  });

  it("returns a single-element array for a single line", () => {
    expect(splitBatchLines("Mlieko")).toEqual(["Mlieko"]);
  });

  it("returns an empty array for blank/whitespace-only input", () => {
    expect(splitBatchLines("   \n  \n")).toEqual([]);
  });
});

describe("findInvalidBatchLine", () => {
  it("returns null when every line is valid and unique", () => {
    expect(findInvalidBatchLine(ITEMS, ["Maslo", "Vajcia"])).toBeNull();
  });

  it("returns the too-short reason for a line under 3 characters", () => {
    expect(findInvalidBatchLine(ITEMS, ["Maslo", "ab"])).toEqual({
      line: "ab",
      reason: "tooShort",
    });
  });

  it("returns the duplicateExisting reason for a line matching an existing item", () => {
    expect(findInvalidBatchLine(ITEMS, ["Maslo", "Mlieko"])).toEqual({
      line: "Mlieko",
      reason: "duplicateExisting",
    });
  });

  it("returns the duplicateInBatch reason for a line repeated within the batch, case-insensitively", () => {
    expect(findInvalidBatchLine(ITEMS, ["Maslo", "maslo"])).toEqual({
      line: "maslo",
      reason: "duplicateInBatch",
    });
  });

  it("checks lines in order, returning the first invalid one", () => {
    expect(findInvalidBatchLine(ITEMS, ["ab", "Mlieko"])).toEqual({
      line: "ab",
      reason: "tooShort",
    });
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/utils/listValidation.test.js`
Expected: FAIL — `splitBatchLines`/`findInvalidBatchLine` are not exported yet.

- [ ] **Step 3: Implement the helpers**

Append to `src/utils/listValidation.js` (after the existing `isNameTooShort` export):

```js
export function splitBatchLines(text) {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

export function findInvalidBatchLine(items, lines) {
  const seen = new Set();
  for (const line of lines) {
    if (isNameTooShort(line)) return { line, reason: "tooShort" };
    if (isDuplicateListItem(items, line)) {
      return { line, reason: "duplicateExisting" };
    }
    const normalized = line.trim().toLowerCase();
    if (seen.has(normalized)) return { line, reason: "duplicateInBatch" };
    seen.add(normalized);
  }
  return null;
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/utils/listValidation.test.js`
Expected: PASS, all tests green.

- [ ] **Step 5: Commit**

```bash
git add src/utils/listValidation.js src/utils/listValidation.test.js
git commit -m "feat: add batch line-splitting and validation helpers"
```

---

### Task 2: `AssignBatchCategoryModal` component

**Files:**
- Create: `src/components/modals/AssignBatchCategoryModal.jsx`
- Test: `src/components/modals/AssignBatchCategoryModal.test.jsx`
- Modify: `src/locales/sk.json`
- Modify: `src/locales/en.json`

**Interfaces:**
- Consumes: `Button` (`src/components/ui/Button.jsx`, props `visible`, `btnType`, `clicked`, `disabled`, `type`), `Modal` (`src/components/ui/Modal.jsx`, props `onClose`, `footer`, `children`), `Spinner` (`src/components/ui/Spinner.jsx`), `Checkbox` (`src/components/ui/Checkbox.jsx`, props `checked`, `onChange`, `label`), `CategoryNameField` (`src/components/modals/CategoryNameField.jsx`, props `value`, `onChange`, `categories`, `placeholder`).
- Produces: default export `AssignBatchCategoryModal` with props:
  - `visible: boolean`
  - `matched: { text: string, categoryName: string }[]`
  - `unmatched: string[]`
  - `categories: string[]` (suggestion names for `CategoryNameField`)
  - `catalogError: string | null`
  - `onConfirm: (categoryName: string | undefined, moveMatched: boolean, skipCatalogSave: boolean) => Promise<boolean>`
  - `onSkip: () => void`

- [ ] **Step 1: Add the new locale keys**

In `src/locales/sk.json`, add (alphabetically among the existing `catalog.*`/`item.*` keys):

```json
"catalog.assignBatchModalTitle": "Priradiť kategórie novým položkám",
"catalog.assignBatchSummaryHeading": "Takto budú položky pridané:",
"catalog.moveMatchedToggle": "Presunúť už katalogizované položky do tejto kategórie",
"item.dontSaveToCatalogBatch": "Neukladať položky aj do katalógu",
```

In `src/locales/en.json`, add the matching keys:

```json
"catalog.assignBatchModalTitle": "Assign categories to new items",
"catalog.assignBatchSummaryHeading": "Items will be added like this:",
"catalog.moveMatchedToggle": "Move already-catalogued items into this category too",
"item.dontSaveToCatalogBatch": "Don't also save the items to the catalog",
```

(Match the existing files' formatting — flat dot-keyed JSON, one key per line, alphabetically grouped by prefix. Run `npx vitest run src/locales/locales.test.js` after this step to confirm both files still have the exact same key set.)

- [ ] **Step 2: Write the failing tests**

Create `src/components/modals/AssignBatchCategoryModal.test.jsx`:

```jsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import theme from "../../theme";
import "../../i18n";
import AssignBatchCategoryModal from "./AssignBatchCategoryModal";

const MATCHED = [
  { text: "Mlieko", categoryName: "Mliečne" },
  { text: "Chlieb", categoryName: "Pekáreň" },
];
const UNMATCHED = ["Jogurt"];

function renderModal(props = {}) {
  const onConfirm = vi.fn().mockResolvedValue(true);
  const onSkip = vi.fn();
  render(
    <ThemeProvider theme={theme}>
      <AssignBatchCategoryModal
        visible
        matched={MATCHED}
        unmatched={UNMATCHED}
        categories={["Mliečne", "Pekáreň", "Ovocie"]}
        catalogError={null}
        onConfirm={onConfirm}
        onSkip={onSkip}
        {...props}
      />
    </ThemeProvider>,
  );
  return { onConfirm, onSkip };
}

describe("AssignBatchCategoryModal", () => {
  it("renders nothing when not visible", () => {
    renderModal({ visible: false });
    expect(
      screen.queryByText("Priradiť kategórie novým položkám"),
    ).not.toBeInTheDocument();
  });

  it("groups matched items under their existing category and unmatched under Nezaradené", () => {
    renderModal();
    expect(screen.getByText("Mliečne", { selector: "strong" })).toBeInTheDocument();
    expect(screen.getByText(/Mlieko/)).toBeInTheDocument();
    expect(screen.getByText("Pekáreň", { selector: "strong" })).toBeInTheDocument();
    expect(screen.getByText(/Chlieb/)).toBeInTheDocument();
    expect(
      screen.getByText("Nezaradené", { selector: "strong" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Jogurt/)).toBeInTheDocument();
  });

  it("disables Confirm until a category is typed when there are unmatched lines", async () => {
    renderModal();
    expect(screen.getByText("Pridať")).toBeDisabled();

    await userEvent.type(screen.getByPlaceholderText("Kategória"), "Ovocie");
    expect(screen.getByText("Pridať")).not.toBeDisabled();
  });

  it("re-groups the unmatched line under the typed category live, before confirming", async () => {
    renderModal();
    await userEvent.type(screen.getByPlaceholderText("Kategória"), "Ovocie");
    expect(screen.getByText("Ovocie", { selector: "strong" })).toBeInTheDocument();
    expect(screen.queryByText("Nezaradené")).not.toBeInTheDocument();
  });

  it("calls onConfirm with the typed category and default false toggles", async () => {
    const { onConfirm } = renderModal();
    await userEvent.type(screen.getByPlaceholderText("Kategória"), "Ovocie");
    await userEvent.click(screen.getByText("Pridať"));
    expect(onConfirm).toHaveBeenCalledWith("Ovocie", false, false);
  });

  it("passes moveMatched=true when the toggle is checked", async () => {
    const { onConfirm } = renderModal();
    await userEvent.type(screen.getByPlaceholderText("Kategória"), "Ovocie");
    await userEvent.click(
      screen.getByRole("checkbox", {
        name: "Presunúť už katalogizované položky do tejto kategórie",
      }),
    );
    await userEvent.click(screen.getByText("Pridať"));
    expect(onConfirm).toHaveBeenCalledWith("Ovocie", true, false);
  });

  it("passes skipCatalogSave=true when that checkbox is checked", async () => {
    const { onConfirm } = renderModal();
    await userEvent.type(screen.getByPlaceholderText("Kategória"), "Ovocie");
    await userEvent.click(
      screen.getByRole("checkbox", {
        name: "Neukladať položky aj do katalógu",
      }),
    );
    await userEvent.click(screen.getByText("Pridať"));
    expect(onConfirm).toHaveBeenCalledWith("Ovocie", false, true);
  });

  it("hides the move-matched toggle when there are no matched lines", () => {
    renderModal({ matched: [] });
    expect(
      screen.queryByRole("checkbox", {
        name: "Presunúť už katalogizované položky do tejto kategórie",
      }),
    ).not.toBeInTheDocument();
  });

  it("hides the catalog-save checkbox and the Skip button when there are no unmatched lines", () => {
    renderModal({ unmatched: [] });
    expect(
      screen.queryByRole("checkbox", {
        name: "Neukladať položky aj do katalógu",
      }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("Preskočiť")).not.toBeInTheDocument();
  });

  it("enables Confirm with a blank category when there are no unmatched lines", () => {
    renderModal({ unmatched: [] });
    expect(screen.getByText("Pridať")).not.toBeDisabled();
  });

  it("calls onSkip, not onConfirm, when Skip is clicked", async () => {
    const { onConfirm, onSkip } = renderModal();
    await userEvent.click(screen.getByText("Preskočiť"));
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onSkip).toHaveBeenCalledTimes(1);
  });

  it("shows an error and does not call onConfirm for a too-short category", async () => {
    const { onConfirm } = renderModal();
    await userEvent.type(screen.getByPlaceholderText("Kategória"), "ab");
    await userEvent.click(screen.getByText("Pridať"));
    expect(
      screen.getByText(/Kategória musí mať aspoň 3 znaky/),
    ).toBeInTheDocument();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("shows catalogError inline when present", () => {
    renderModal({ catalogError: "network down" });
    expect(screen.getByText(/network down/)).toBeInTheDocument();
  });
});
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `npx vitest run src/components/modals/AssignBatchCategoryModal.test.jsx`
Expected: FAIL — the module doesn't exist yet.

- [ ] **Step 4: Implement the component**

Create `src/components/modals/AssignBatchCategoryModal.jsx`:

```jsx
import { useState } from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import Button from "../ui/Button";
import Modal from "../ui/Modal";
import Spinner from "../ui/Spinner";
import Checkbox from "../ui/Checkbox";
import CategoryNameField from "./CategoryNameField";

const Title = styled.h3`
  font-family: ${(props) => props.theme.font.display};
  margin: 0 0 12px;
  font-size: 1.05rem;
  color: ${(props) => props.theme.colors.text};
`;

const SummaryList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: 12px;
  font-size: 0.9rem;
  color: ${(props) => props.theme.colors.text};
`;

const SummaryHeading = styled.p`
  margin: 0 0 4px;
  color: ${(props) => props.theme.colors.textMuted};
`;

const Field = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
`;

const CheckboxRow = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 0.9rem;
  color: ${(props) => props.theme.colors.text};
`;

const ErrorText = styled.p`
  font-size: 0.85rem;
  font-weight: 600;
  color: ${(props) => props.theme.colors.danger};
  margin: 0;
`;

const ButtonRow = styled.div`
  display: flex;
  justify-content: flex-end;
  gap: 8px;
`;

function buildSummaryGroups({
  matched,
  unmatched,
  trimmedCategory,
  moveMatched,
  uncategorizedLabel,
}) {
  const groups = new Map();
  const addTo = (name, text) => {
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(text);
  };
  matched.forEach(({ text, categoryName }) => {
    const target =
      moveMatched && trimmedCategory ? trimmedCategory : categoryName;
    addTo(target, text);
  });
  unmatched.forEach((text) => {
    addTo(trimmedCategory || uncategorizedLabel, text);
  });
  return [...groups.entries()];
}

function AssignBatchCategoryModal({
  visible,
  matched,
  unmatched,
  categories,
  catalogError,
  onConfirm,
  onSkip,
}) {
  const { t } = useTranslation();
  const [category, setCategory] = useState("");
  const [moveMatched, setMoveMatched] = useState(false);
  const [skipCatalogSave, setSkipCatalogSave] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState(null);

  if (!visible) return null;

  const trimmedCategory = category.trim();
  const summaryGroups = buildSummaryGroups({
    matched,
    unmatched,
    trimmedCategory,
    moveMatched,
    uncategorizedLabel: t("catalog.uncategorized"),
  });

  const resetFields = () => {
    setCategory("");
    setMoveMatched(false);
    setSkipCatalogSave(false);
  };

  const handleConfirm = async () => {
    if (unmatched.length > 0 && !trimmedCategory) return;
    setLocalError(null);
    if (trimmedCategory && trimmedCategory.length < 3) {
      setLocalError(t("catalog.categoryTooShort"));
      return;
    }
    setSubmitting(true);
    try {
      const success = await onConfirm(
        trimmedCategory || undefined,
        moveMatched,
        skipCatalogSave,
      );
      if (success) resetFields();
    } finally {
      setSubmitting(false);
    }
  };

  const handleSkip = () => {
    resetFields();
    onSkip();
  };

  return (
    <Modal
      onClose={handleSkip}
      footer={
        <ButtonRow>
          {unmatched.length > 0 && (
            <Button visible btnType="ghost" clicked={handleSkip} type="button">
              {t("catalog.skip")}
            </Button>
          )}
          <Button
            visible
            clicked={handleConfirm}
            disabled={submitting || (unmatched.length > 0 && !trimmedCategory)}
          >
            {t("item.addSubmit")}
          </Button>
        </ButtonRow>
      }
    >
      <Title>{t("catalog.assignBatchModalTitle")}</Title>
      <SummaryList>
        <SummaryHeading>{t("catalog.assignBatchSummaryHeading")}</SummaryHeading>
        {summaryGroups.map(([groupName, texts]) => (
          <div key={groupName}>
            <strong>{groupName}</strong>: {texts.join(", ")}
          </div>
        ))}
      </SummaryList>
      <Field>
        {submitting ? (
          <Spinner />
        ) : (
          <CategoryNameField
            value={category}
            onChange={setCategory}
            categories={categories}
            placeholder={t("catalog.categoryPlaceholder")}
          />
        )}
        {matched.length > 0 && (
          <CheckboxRow>
            <Checkbox
              checked={moveMatched}
              onChange={() => setMoveMatched((v) => !v)}
              label={t("catalog.moveMatchedToggle")}
            />
            {t("catalog.moveMatchedToggle")}
          </CheckboxRow>
        )}
        {unmatched.length > 0 && (
          <CheckboxRow>
            <Checkbox
              checked={skipCatalogSave}
              onChange={() => setSkipCatalogSave((v) => !v)}
              label={t("item.dontSaveToCatalogBatch")}
            />
            {t("item.dontSaveToCatalogBatch")}
          </CheckboxRow>
        )}
        {(catalogError || localError) && (
          <ErrorText>
            {t("common.errorPrefix", { message: catalogError || localError })}
          </ErrorText>
        )}
      </Field>
    </Modal>
  );
}

export default AssignBatchCategoryModal;
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npx vitest run src/components/modals/AssignBatchCategoryModal.test.jsx`
Expected: PASS, all tests green.

- [ ] **Step 6: Commit**

```bash
git add src/components/modals/AssignBatchCategoryModal.jsx \
  src/components/modals/AssignBatchCategoryModal.test.jsx \
  src/locales/sk.json src/locales/en.json
git commit -m "feat: add AssignBatchCategoryModal for multi-item category review"
```

---

### Task 3: Hide catalog-suggestion chips and add a multiline hint in `ListEditorForm`

**Files:**
- Modify: `src/components/ListEditorForm/ListEditorForm.jsx`
- Test: `src/components/ListEditorForm/ListEditorForm.test.jsx`
- Modify: `src/locales/sk.json`
- Modify: `src/locales/en.json`

**Interfaces:**
- No new exports. `ListEditorForm`'s existing props are unchanged.

- [ ] **Step 1: Add the new locale key**

`src/locales/sk.json`: add `"item.multilineHint": "Viac riadkov = viac položiek",`
`src/locales/en.json`: add `"item.multilineHint": "Multiple lines = multiple items",`

- [ ] **Step 2: Write the failing tests**

Add to `src/components/ListEditorForm/ListEditorForm.test.jsx`, inside (or right after) the existing `describe("ListEditorForm autocomplete", ...)` block:

```jsx
describe("ListEditorForm multiline behavior", () => {
  it("shows the multiline hint when creating a new item", () => {
    renderForm({ listItemText: "" });
    expect(screen.getByText("Viac riadkov = viac položiek")).toBeInTheDocument();
  });

  it("hides the multiline hint while updating an existing item", () => {
    renderForm({
      updating: true,
      listItemUpdating: { listItemText: "Mlieko" },
    });
    expect(
      screen.queryByText("Viac riadkov = viac položiek"),
    ).not.toBeInTheDocument();
  });

  it("hides the multiline hint when read-only", () => {
    renderForm({ readOnly: true });
    expect(
      screen.queryByText("Viac riadkov = viac položiek"),
    ).not.toBeInTheDocument();
  });

  it("hides catalog-suggestion chips once the textarea has 2+ non-empty lines", () => {
    renderForm({ listItemText: "Mlieko\nChlieb" });
    expect(screen.queryByText("Mlieko kondenzované")).not.toBeInTheDocument();
  });

  it("still shows catalog-suggestion chips for a single-line value", () => {
    renderForm({ listItemText: "Mli" });
    expect(screen.getByText("Mlieko")).toBeInTheDocument();
  });
});
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `npx vitest run src/components/ListEditorForm/ListEditorForm.test.jsx`
Expected: FAIL — hint text doesn't exist yet, and chips still show for multi-line input.

- [ ] **Step 4: Implement the changes**

In `src/components/ListEditorForm/ListEditorForm.jsx`, add a new styled component right after `ErrorText` (around line 87):

```jsx
const Hint = styled.p`
  font-size: 0.78rem;
  color: ${(props) => props.theme.colors.textMuted};
  margin: 0;
`;
```

Replace the suggestions calculation (currently `const suggestions = updating ? [] : filterCatalogItems(catalogItems, currentValue);`) with:

```jsx
  const isMultiline =
    currentValue.split("\n").filter((line) => line.trim()).length > 1;
  const suggestions =
    updating || isMultiline ? [] : filterCatalogItems(catalogItems, currentValue);
```

Add the hint right after the closing `/>` of `ListEditorFormTextarea` and before the `{errorMessage && (...)}` block:

```jsx
      {!updating && !readOnly && <Hint>{t("item.multilineHint")}</Hint>}
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npx vitest run src/components/ListEditorForm/ListEditorForm.test.jsx`
Expected: PASS, all tests green.

- [ ] **Step 6: Commit**

```bash
git add src/components/ListEditorForm/ListEditorForm.jsx \
  src/components/ListEditorForm/ListEditorForm.test.jsx \
  src/locales/sk.json src/locales/en.json
git commit -m "feat: hide catalog chips and add a hint for multiline item entry"
```

---

### Task 4: Wire batch mode into `ListDetailsPage`

**Files:**
- Modify: `src/pages/ListDetailsPage.jsx`
- Test: `src/pages/ListDetailsPage.test.jsx`
- Modify: `src/locales/sk.json`
- Modify: `src/locales/en.json`

**Interfaces:**
- Consumes: `splitBatchLines`, `findInvalidBatchLine` from `../utils/listValidation` (Task 1); `AssignBatchCategoryModal` from `../components/modals/AssignBatchCategoryModal` (Task 2); the page's existing `findOwnCatalogItemByText`, `resolveCategoryId`, `saveToCatalog`, `moveCatalogItemToCategory`, `createItem`, `categories`, `categorySuggestionNames`, `catalogError`.
- Produces: no new exports (page component only). New internal state `pendingBatchAssignment`.

- [ ] **Step 1: Add the new locale keys**

`src/locales/sk.json`:

```json
"item.batchTextTooShort": "Riadok \"{{line}}\" je príliš krátky.",
"item.batchDuplicateExisting": "Riadok \"{{line}}\" sa už v zozname nachádza.",
"item.batchDuplicateInBatch": "Riadok \"{{line}}\" je v zozname duplicitne viackrát.",
```

`src/locales/en.json`:

```json
"item.batchTextTooShort": "Line \"{{line}}\" is too short.",
"item.batchDuplicateExisting": "Line \"{{line}}\" is already on the list.",
"item.batchDuplicateInBatch": "Line \"{{line}}\" appears more than once.",
```

- [ ] **Step 2: Write the failing tests**

Add a new `describe` block to `src/pages/ListDetailsPage.test.jsx`, right after the closing of the `describe("ListDetailsPage add item from category header", ...)` block (before `describe("ListDetailsPage catalog prompt on mark-done and delete", ...)`):

```jsx
describe("ListDetailsPage add multiple items at once", () => {
  const LIST = {
    listName: "Nákup",
    ownerId: "user-1",
    listSlug: "nakup",
    members: ["user-1"],
  };

  function setup(catalogOverrides = {}, listsOverrides = {}) {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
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

  async function openAddForm() {
    await userEvent.click(screen.getByText("Pridať novú položku do zoznamu"));
  }

  it("does not create anything and opens the batch review modal for a 2+ line submission", async () => {
    const createItem = vi.fn();
    setup({}, { createItem });

    await openAddForm();
    await userEvent.type(screen.getByRole("textbox"), "Mlieko{enter}Chlieb");
    await userEvent.click(screen.getByText("Pridať"));

    expect(createItem).not.toHaveBeenCalled();
    expect(
      screen.getByText("Priradiť kategórie novým položkám"),
    ).toBeInTheDocument();
  });

  it("still routes a single-line submission through the existing single-item modal, not the batch one", async () => {
    setup();

    await openAddForm();
    await userEvent.type(screen.getByRole("textbox"), "Mlieko");
    await userEvent.click(screen.getByText("Pridať"));

    expect(screen.getByPlaceholderText("Kategória")).toBeInTheDocument();
    expect(
      screen.queryByText("Priradiť kategórie novým položkám"),
    ).not.toBeInTheDocument();
  });

  it("blocks the whole batch on a duplicate-of-existing-item line, naming it, and keeps the textarea intact", async () => {
    const createItem = vi.fn();
    setup(
      {},
      { createItem, items: { item1: { listItemText: "Chlieb", listItemDone: false } } },
    );

    await openAddForm();
    await userEvent.type(screen.getByRole("textbox"), "Mlieko{enter}Chlieb");
    await userEvent.click(screen.getByText("Pridať"));

    expect(createItem).not.toHaveBeenCalled();
    expect(
      screen.getByText('Chyba: Riadok "Chlieb" sa už v zozname nachádza.'),
    ).toBeInTheDocument();
    expect(screen.getByRole("textbox")).toHaveValue("Mlieko\nChlieb");
  });

  it("blocks the whole batch on a too-short line, naming it", async () => {
    const createItem = vi.fn();
    setup({}, { createItem });

    await openAddForm();
    await userEvent.type(screen.getByRole("textbox"), "Mlieko{enter}ab");
    await userEvent.click(screen.getByText("Pridať"));

    expect(createItem).not.toHaveBeenCalled();
    expect(
      screen.getByText('Chyba: Riadok "ab" je príliš krátky.'),
    ).toBeInTheDocument();
  });

  it("blocks the whole batch on a line duplicated within the pasted block itself", async () => {
    const createItem = vi.fn();
    setup({}, { createItem });

    await openAddForm();
    await userEvent.type(screen.getByRole("textbox"), "Mlieko{enter}Mlieko");
    await userEvent.click(screen.getByText("Pridať"));

    expect(createItem).not.toHaveBeenCalled();
    expect(
      screen.getByText('Chyba: Riadok "Mlieko" je v zozname duplicitne viackrát.'),
    ).toBeInTheDocument();
  });

  it("confirming the batch modal creates matched lines under their existing category and unmatched lines under the newly resolved one, saving the unmatched line to the catalog", async () => {
    const createItem = vi.fn();
    const saveToCatalog = vi.fn().mockResolvedValue("cat-new");
    const resolveCategoryId = vi.fn().mockResolvedValue("cat-new");
    const categories = [
      { id: "cat-1", name: "Mliečne", createdBy: "user-1", isSystem: false },
    ];
    setup(
      {
        categories,
        saveToCatalog,
        resolveCategoryId,
        findOwnCatalogItemByText: (text) =>
          text === "Mlieko"
            ? { id: "ci-1", text: "Mlieko", categoryId: "cat-1" }
            : null,
      },
      { createItem },
    );

    await openAddForm();
    await userEvent.type(screen.getByRole("textbox"), "Mlieko{enter}Jogurt");
    await userEvent.click(screen.getByText("Pridať"));
    await userEvent.type(screen.getByPlaceholderText("Kategória"), "Ovocie");
    await userEvent.click(screen.getByText("Pridať"));

    expect(resolveCategoryId).toHaveBeenCalledWith("Ovocie");
    expect(saveToCatalog).toHaveBeenCalledWith("Jogurt", "Ovocie");
    expect(createItem).toHaveBeenCalledWith("Mlieko", "cat-1");
    expect(createItem).toHaveBeenCalledWith("Jogurt", "cat-new");
  });

  it("skipping the batch modal creates matched lines under their existing category and unmatched lines with no category, touching no catalog writes", async () => {
    const createItem = vi.fn();
    const saveToCatalog = vi.fn();
    setup(
      {
        saveToCatalog,
        findOwnCatalogItemByText: (text) =>
          text === "Mlieko"
            ? { id: "ci-1", text: "Mlieko", categoryId: "cat-1" }
            : null,
      },
      { createItem },
    );

    await openAddForm();
    await userEvent.type(screen.getByRole("textbox"), "Mlieko{enter}Jogurt");
    await userEvent.click(screen.getByText("Pridať"));
    await userEvent.click(screen.getByText("Preskočiť"));

    expect(saveToCatalog).not.toHaveBeenCalled();
    expect(createItem).toHaveBeenCalledWith("Mlieko", "cat-1");
    expect(createItem).toHaveBeenCalledWith("Jogurt", undefined);
  });

  it("moves a matched line's catalog entry and list item to the newly chosen category when the move toggle is checked", async () => {
    const createItem = vi.fn();
    const moveCatalogItemToCategory = vi.fn();
    const resolveCategoryId = vi.fn().mockResolvedValue("cat-new");
    const categories = [
      { id: "cat-1", name: "Mliečne", createdBy: "user-1", isSystem: false },
    ];
    setup(
      {
        categories,
        resolveCategoryId,
        moveCatalogItemToCategory,
        findOwnCatalogItemByText: () => ({
          id: "ci-1",
          text: "Mlieko",
          categoryId: "cat-1",
        }),
      },
      { createItem },
    );

    await openAddForm();
    await userEvent.type(screen.getByRole("textbox"), "Mlieko{enter}Chlieb");
    await userEvent.click(screen.getByText("Pridať"));
    await userEvent.type(screen.getByPlaceholderText("Kategória"), "Raňajky");
    await userEvent.click(
      screen.getByRole("checkbox", {
        name: "Presunúť už katalogizované položky do tejto kategórie",
      }),
    );
    await userEvent.click(screen.getByText("Pridať"));

    expect(moveCatalogItemToCategory).toHaveBeenCalledWith("ci-1", "cat-new");
    expect(createItem).toHaveBeenCalledWith("Mlieko", "cat-new");
    expect(createItem).toHaveBeenCalledWith("Chlieb", "cat-new");
  });

  it("loops createItem once per line, with the preset category's id, when adding a multi-line batch directly into a category", async () => {
    const createItem = vi.fn();
    const categories = [
      { id: "cat-1", name: "Mliečne", createdBy: "user-1", isSystem: false },
    ];
    setup(
      { isInCatalog: () => true, categories },
      {
        createItem,
        items: {
          item1: {
            listItemText: "Existujúca",
            listItemDone: false,
            categoryId: "cat-1",
          },
        },
      },
    );

    await userEvent.click(
      screen.getByRole("button", {
        name: "Pridať položku do kategórie Mliečne",
      }),
    );
    await userEvent.type(screen.getByRole("textbox"), "Maslo{enter}Jogurt");
    await userEvent.click(screen.getByText("Pridať"));

    expect(createItem).toHaveBeenCalledTimes(2);
    expect(createItem).toHaveBeenCalledWith("Maslo", "cat-1");
    expect(createItem).toHaveBeenCalledWith("Jogurt", "cat-1");
    expect(
      screen.queryByText("Priradiť kategórie novým položkám"),
    ).not.toBeInTheDocument();
  });

  it("saves only the not-yet-catalogued lines to the catalog on the preset-category batch path", async () => {
    const createItem = vi.fn();
    const saveToCatalog = vi.fn().mockResolvedValue("cat-1");
    const categories = [
      { id: "cat-1", name: "Mliečne", createdBy: "user-1", isSystem: false },
    ];
    setup(
      {
        isInCatalog: (text) => text === "Maslo",
        saveToCatalog,
        categories,
      },
      {
        createItem,
        items: {
          item1: {
            listItemText: "Existujúca",
            listItemDone: false,
            categoryId: "cat-1",
          },
        },
      },
    );

    await userEvent.click(
      screen.getByRole("button", {
        name: "Pridať položku do kategórie Mliečne",
      }),
    );
    await userEvent.type(screen.getByRole("textbox"), "Maslo{enter}Jogurt");
    await userEvent.click(screen.getByText("Pridať"));

    expect(saveToCatalog).toHaveBeenCalledTimes(1);
    expect(saveToCatalog).toHaveBeenCalledWith("Jogurt", "Mliečne");
    expect(createItem).toHaveBeenCalledWith("Maslo", "cat-1");
    expect(createItem).toHaveBeenCalledWith("Jogurt", "cat-1");
  });
});
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `npx vitest run src/pages/ListDetailsPage.test.jsx`
Expected: FAIL — batch mode doesn't exist yet, so the batch modal never appears and multi-line submissions fall through the single-item path.

- [ ] **Step 4: Implement the orchestration changes**

In `src/pages/ListDetailsPage.jsx`:

**4a.** Add the new imports. Change:

```js
import { isDuplicateListItem, isNameTooShort } from "../utils/listValidation";
```

to:

```js
import {
  findInvalidBatchLine,
  isDuplicateListItem,
  isNameTooShort,
  splitBatchLines,
} from "../utils/listValidation";
```

Add a new import for the modal, next to the other modal imports (e.g. near the `AssignItemCategoryModal` import):

```js
import AssignBatchCategoryModal from "../components/modals/AssignBatchCategoryModal";
```

**4b.** Add a module-level constant right after the imports, mapping `findInvalidBatchLine`'s `reason` to a locale key:

```js
const BATCH_ERROR_KEYS = {
  tooShort: "item.batchTextTooShort",
  duplicateExisting: "item.batchDuplicateExisting",
  duplicateInBatch: "item.batchDuplicateInBatch",
};
```

**4c.** Add new state, right after the existing `const [pendingCatalogSave, setPendingCatalogSave] = useState(null);` line:

```js
  const [pendingBatchAssignment, setPendingBatchAssignment] = useState(null);
```

**4d.** Add two helper functions right before `listItemFormSubmitHandler` (which starts with `const listItemFormSubmitHandler = async (event) => {`):

```js
  const groupBatchLinesByCatalog = (lines) =>
    lines.reduce(
      (acc, text) => {
        const catalogItem = findOwnCatalogItemByText(text);
        if (catalogItem) acc.matched.push({ text, catalogItem });
        else acc.unmatched.push(text);
        return acc;
      },
      { matched: [], unmatched: [] },
    );

  const createItemUnderPresetCategory = async (text) => {
    const { categoryId: presetCategoryId, categoryName } = presetCategory;
    let categoryId = presetCategoryId;
    if (presetCategoryId) {
      if (!isInCatalog(text) && !skipCatalogSave) {
        categoryId = await saveToCatalog(text, categoryName);
        if (!categoryId) return false;
      }
    } else {
      const trimmedCatalogCategoryName = catalogCategoryName.trim();
      if (trimmedCatalogCategoryName) {
        categoryId = await saveToCatalog(text, trimmedCatalogCategoryName);
        if (!categoryId) return false;
      }
    }
    await createItem(text, categoryId);
    return true;
  };
```

`createItemUnderPresetCategory` factors out the "resolve categoryId under the active preset category, then create the item" logic that the single-line preset-category branch already performs, so both the single-line path and the new batch loop call the exact same code — no duplicated block, and the single-line path's behavior is unchanged because it's still the same statements, just wrapped in a function.

**4e.** Inside `listItemFormSubmitHandler`'s `else` branch (the "creating a new item" branch — currently starting `} else {` around what is currently line 302), insert batch handling right after the existing `if (!listItemText.trim()) { ...; return; }` check and before the existing `if (isNameTooShort(listItemText)) {` check, and replace the existing single-line preset-category block's body with a call to the new helper. The branch currently reads:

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
      setPendingCategoryAssignment({
        text: listItemText,
        alsoSaveToCatalog: !isInCatalog(listItemText),
        mode: "create",
      });
      setListItemText("");
      setIsCreatingListItem(false);
    }
```

Replace it with:

```js
    } else {
      if (!listItemText.trim()) {
        setLocalError(t("item.textRequired"));
        return;
      }
      const lines = splitBatchLines(listItemText);
      if (lines.length > 1) {
        const invalid = findInvalidBatchLine(items, lines);
        if (invalid) {
          setLocalError(
            t(BATCH_ERROR_KEYS[invalid.reason], { line: invalid.line }),
          );
          return;
        }
        if (presetCategory) {
          for (const line of lines) {
            const ok = await createItemUnderPresetCategory(line);
            if (!ok) return;
          }
          setPresetCategory(null);
          setSkipCatalogSave(false);
          setCatalogCategoryName("");
          setListItemText("");
          setIsCreatingListItem(false);
          return;
        }
        setPendingBatchAssignment(groupBatchLinesByCatalog(lines));
        setListItemText("");
        setIsCreatingListItem(false);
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
        const ok = await createItemUnderPresetCategory(listItemText);
        if (!ok) return;
        setPresetCategory(null);
        setSkipCatalogSave(false);
        setCatalogCategoryName("");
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

Note: the single-line preset-category branch now calls `createItemUnderPresetCategory` (Step 4d) instead of inlining the categoryId-resolution logic — same statements, same order, same early-return-on-falsy-categoryId behavior, just factored out so the batch loop can call the identical code per line. The non-preset single-item block (`setPendingCategoryAssignment`) is unchanged and reached only when `lines.length === 1`.

**4f.** Add the two new handlers, right after `handleSkipCategoryAssignment` (which ends with `setPendingCategoryAssignment(null); clearCatalogError();\n  };`):

```js
  const handleConfirmBatchAssignment = async (
    newCategoryName,
    moveMatched,
    skipBatchCatalogSave,
  ) => {
    const { matched, unmatched } = pendingBatchAssignment;
    let newCategoryId;
    if (newCategoryName) {
      newCategoryId = await resolveCategoryId(newCategoryName);
      if (!newCategoryId) return false;
    }
    for (const { text, catalogItem } of matched) {
      if (moveMatched && newCategoryId) {
        await moveCatalogItemToCategory(catalogItem.id, newCategoryId);
        await createItem(text, newCategoryId);
      } else {
        await createItem(text, catalogItem.categoryId);
      }
    }
    for (const text of unmatched) {
      if (newCategoryId && !skipBatchCatalogSave) {
        await saveToCatalog(text, newCategoryName);
      }
      await createItem(text, newCategoryId);
    }
    setPendingBatchAssignment(null);
    return true;
  };

  const handleSkipBatchAssignment = async () => {
    const { matched, unmatched } = pendingBatchAssignment;
    for (const { text, catalogItem } of matched) {
      await createItem(text, catalogItem.categoryId);
    }
    for (const text of unmatched) {
      await createItem(text, undefined);
    }
    setPendingBatchAssignment(null);
  };
```

**4g.** Render the new modal in the JSX, right after the closing `/>` of `<AssignItemCategoryModal ... />` (which ends with `onClose={() => setPendingCategoryAssignment(null)}\n      />`):

```jsx
      <AssignBatchCategoryModal
        visible={!!pendingBatchAssignment}
        matched={
          pendingBatchAssignment?.matched.map(({ text, catalogItem }) => ({
            text,
            categoryName:
              categories.find((c) => c.id === catalogItem.categoryId)
                ?.name ?? t("catalog.uncategorized"),
          })) ?? []
        }
        unmatched={pendingBatchAssignment?.unmatched ?? []}
        categories={categorySuggestionNames}
        catalogError={catalogError}
        onConfirm={handleConfirmBatchAssignment}
        onSkip={handleSkipBatchAssignment}
      />
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npx vitest run src/pages/ListDetailsPage.test.jsx`
Expected: PASS, all tests green (both the new batch suite and every pre-existing test in this file, confirming the single-line path is untouched).

- [ ] **Step 6: Run the full unit test suite**

Run: `npm test`
Expected: PASS, no regressions anywhere else in the app.

- [ ] **Step 7: Commit**

```bash
git add src/pages/ListDetailsPage.jsx src/pages/ListDetailsPage.test.jsx \
  src/locales/sk.json src/locales/en.json
git commit -m "feat: add multiple items at once via batch textarea entry"
```

---

### Task 5: End-to-end coverage

**Files:**
- Create: `e2e/add-multiple-items.spec.js`

**Interfaces:**
- Consumes: the mock-mode dev server (`npm run dev:mock`, started automatically by `playwright.config.js`) and its seeded account `alice@example.com` / `Alice1234`.

- [ ] **Step 1: Write the e2e spec**

The seeded mock account `alice@example.com` (`ALICE` in `e2e/helpers.js`) owns a list "Nákup" containing exactly three items: "Mlieko" (done), "Chlieb", and "Vajcia" (see `src/services/mockStore.js` around line 191). `e2e/categoryid-on-item.spec.js` already establishes the add-item conventions this spec reuses: `page.fill("textarea", text)` to fill the (single, unlabeled) textarea and `page.getByRole("button", { name: "Pridať", exact: true }).click()` to submit — the same button text is reused by both the add-item form and, later, the batch-review modal's confirm button, so `exact: true` matters to avoid ambiguity with `"Pridať novú položku..."`.

Create `e2e/add-multiple-items.spec.js`:

```js
import { test, expect } from "@playwright/test";
import { ALICE, login } from "./helpers.js";

async function openNakup(page) {
  await login(page, ALICE);
  await page.click("text=Nákup");
  await page.waitForSelector("text=Chlieb");
}

async function openAddForm(page) {
  await page
    .getByRole("button", { name: "Pridať novú položku do zoznamu" })
    .click();
}

test.describe("add multiple items at once", () => {
  test("blocks the whole batch when one line duplicates an existing item", async ({
    page,
  }) => {
    await openNakup(page);
    await openAddForm(page);

    await page.fill("textarea", "Maslo\nChlieb\nVajcia");
    await page.getByRole("button", { name: "Pridať", exact: true }).click();

    await expect(
      page.getByText('Riadok "Chlieb" sa už v zozname nachádza.'),
    ).toBeVisible();
    // Not `getByText("Maslo")).toHaveCount(0)`: React renders a controlled
    // <textarea>'s value as a child text node, so the still-open textarea
    // (value "Maslo\nChlieb\nVajcia") itself matches that locator — the
    // assertion would always find 1 match regardless of whether an item
    // was created. Assert on the checkbox count instead: the list started
    // with exactly 3 items (Mlieko, Chlieb, Vajcia per the mock seed), so
    // an unchanged count proves nothing was created.
    await expect(
      page.getByRole("checkbox", { name: "mark list item as done" }),
    ).toHaveCount(3);
    await expect(page.locator("textarea")).toHaveValue(
      "Maslo\nChlieb\nVajcia",
    );
  });

  test("adds a clean multi-line batch end-to-end via the review modal", async ({
    page,
  }) => {
    await openNakup(page);
    await openAddForm(page);

    await page.fill("textarea", "Syr\nRožky");
    await page.getByRole("button", { name: "Pridať", exact: true }).click();

    await expect(
      page.getByRole("heading", { name: "Priradiť kategórie novým položkám" }),
    ).toBeVisible();
    await expect(page.getByText(/Syr/)).toBeVisible();
    await expect(page.getByText(/Rožky/)).toBeVisible();

    await page.getByPlaceholder("Kategória").fill("Pekáreň");
    await page.getByRole("button", { name: "Pridať", exact: true }).click();

    await expect(
      page.getByRole("heading", { name: "Priradiť kategórie novým položkám" }),
    ).toHaveCount(0);
    await expect(page.getByText("Syr")).toBeVisible();
    await expect(page.getByText("Rožky")).toBeVisible();
  });
});
```

- [ ] **Step 2: Run the new e2e spec**

Run: `npx playwright test e2e/add-multiple-items.spec.js`
Expected: PASS. (This starts `dev:mock` automatically per `playwright.config.js`.)

- [ ] **Step 3: Commit**

```bash
git add e2e/add-multiple-items.spec.js
git commit -m "test: add e2e coverage for adding multiple items at once"
```

---

### Task 6: Version bump

**Files:**
- Modify: `package.json`

- [ ] **Step 1: Bump the version**

Change `"version": "0.25.4"` to `"version": "0.25.5"` in `package.json`.

- [ ] **Step 2: Commit**

```bash
git add package.json
git commit -m "chore: bump version to 0.25.5"
```

---

## Self-Review Notes

- **Spec coverage:** Trigger/hint (Task 3), all-or-nothing validation with in-place errors (Task 1 + Task 4 Step 4e), matched/unmatched category modal with live summary, move-toggle, and catalog-save checkbox (Task 2), preset-category loop (Task 4 Step 4e), locale keys (Tasks 2–4), testing at unit/component/e2e levels (every task) — all spec sections have a task.
- **Type/name consistency checked:** `splitBatchLines`/`findInvalidBatchLine` (Task 1) are imported with those exact names in Task 4. `AssignBatchCategoryModal`'s prop names (`matched`, `unmatched`, `categories`, `catalogError`, `onConfirm`, `onSkip`) match exactly between Task 2's component and Task 4's render call and handler signatures (`onConfirm(categoryName, moveMatched, skipCatalogSave)`). `pendingBatchAssignment` shape (`{ matched: [{text, catalogItem}], unmatched: string[] }`) is consistent between `groupBatchLinesByCatalog`'s return, the two handlers, and the JSX mapping to the modal's `matched`/`categoryName` prop shape.
- **No placeholders:** every step has literal code, not a description of code.
