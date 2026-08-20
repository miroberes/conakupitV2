# Copy or Move Item Between Lists Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a user copy or move a single item from the list they're editing into a different list of theirs (owned or shared), via a new button in the item-edit modal.

**Architecture:** `ListsContext` gains two list-id-explicit primitives, `copyItemToList`/`moveItemToList`, alongside the existing `currentListId`-bound `createItem`/`deleteItem`. Category carry-over resolution (by name, into the acting user's own catalog via the existing `resolveOwnCategoryId`) is orchestrated at the page level in `ListDetailsPage.jsx`, mirroring the existing `handleReassignItemCategory` pattern. A new `MoveOrCopyItemToListForm` renders inline inside the same edit `Modal` as `ListEditorForm`, structurally a sibling of `MoveItemCategoryForm`, triggered by a new icon button next to the existing move-to-category button.

**Tech Stack:** React 18, Firestore (`firebase/firestore`), styled-components, react-i18next, Vitest + Testing Library, Playwright (mock mode).

## Global Constraints

- All new UI strings need both `sk.json` and `en.json` entries — `src/locales/locales.test.js` fails the build if the key sets diverge.
- Design tokens (colors, spacing, radius) come from `src/theme.js` — never hardcode a color/shadow/radius.
- No Firestore rules changes — copy/move reuses the existing `createItem` (any member can create) and `deleteItem` (owner or creator only) write shapes, both already covered by `firestore.rules`.
- No transactional guarantee across the two list docs — move is create-then-delete sequentially, not a `writeBatch` (category resolution in between is a read, and Firestore batches can't read).
- The new item in the target list always starts fresh: `listItemDone: false`, no `doneBy`/`undoneBy`, no notes carried over.
- Every PR bumps `package.json`'s version — this feature bumps it once, in the final task.
- Run `npm run lint` and the relevant `npx vitest run <file>` after each task; run the full `npm test`, `npm run lint`, and `npm run build` in the final task.

---

### Task 1: `ListsContext` — `copyItemToList` and `moveItemToList`

**Files:**
- Modify: `src/contexts/ListsContext.jsx`
- Test: `src/contexts/ListsContext.test.jsx`

**Interfaces:**
- Produces: `copyItemToList(itemId, targetListId, categoryId) -> Promise<void>` and `moveItemToList(itemId, targetListId, categoryId) -> Promise<void>`, both exposed via `useLists()`. `categoryId` may be `undefined`/`null`/falsy — the item lands uncategorized in that case (matches `serviceCreateItem`'s existing `if (categoryId) fields.categoryId = categoryId;` guard). Task 6 calls both of these with an explicit `targetListId` that is NOT the currently-open list.

- [ ] **Step 1: Write the failing tests**

In `src/contexts/ListsContext.test.jsx`, add `deleteItem` to the existing top-level import from `../services/lists` (it's currently only referenced inside the `vi.mock` factory, never imported directly):

```js
import {
  createItem,
  createList,
  createNote,
  deleteItem,
  deleteList,
  deleteNote,
  findUserByEmail,
  markItemDone,
  markItemUndone,
  markNotesUnread,
  markNotesViewed,
  shareList,
  subscribeToItems,
  subscribeToLists,
  subscribeToNotes,
  updateItem,
  updateList,
} from "../services/lists";
```

In the `beforeEach` block, add a reset for it, next to the other service mocks (after `deleteList.mockReset();`):

```js
  deleteItem.mockReset();
```

Add a new probe component after `CreateItemProbe` (which ends right before `function MarkDoneProbe`):

```js
function CopyOrMoveItemToListProbe({ itemId, targetListId, categoryId }) {
  const {
    copyItemToList: contextCopyItemToList,
    moveItemToList: contextMoveItemToList,
  } = useLists();
  return (
    <div>
      <button
        type="button"
        onClick={() => contextCopyItemToList(itemId, targetListId, categoryId)}
      >
        copy to list
      </button>
      <button
        type="button"
        onClick={() => contextMoveItemToList(itemId, targetListId, categoryId)}
      >
        move to list
      </button>
    </div>
  );
}
```

Add a new `describe` block at the end of the file (after the `describe("ListsContext createItem", ...)` block, i.e. right after its closing `});` at line 755):

```js
describe("ListsContext copyItemToList / moveItemToList", () => {
  it("copyItemToList creates the item in the target list with the acting user's uid and the given categoryId", async () => {
    render(
      <ListsProvider>
        <CanDeleteListProbe listId="list-1" listName="Nákup" />
        <CopyOrMoveItemToListProbe
          itemId="item-1"
          targetListId="list-2"
          categoryId="cat-9"
        />
      </ListsProvider>,
    );
    emitLists({ "list-1": { listName: "Nákup" }, "list-2": { listName: "Darčeky" } });
    await userEvent.click(screen.getByText("select"));
    emitItems({ "item-1": { listItemText: "Mlieko", listItemDone: false } });

    await userEvent.click(screen.getByText("copy to list"));

    expect(createItem).toHaveBeenCalledWith(
      "list-2",
      "Mlieko",
      "test-uid",
      "cat-9",
    );
    expect(deleteItem).not.toHaveBeenCalled();
  });

  it("moveItemToList copies to the target list, then deletes the source item from currentListId", async () => {
    render(
      <ListsProvider>
        <CanDeleteListProbe listId="list-1" listName="Nákup" />
        <CopyOrMoveItemToListProbe
          itemId="item-1"
          targetListId="list-2"
          categoryId="cat-9"
        />
      </ListsProvider>,
    );
    emitLists({ "list-1": { listName: "Nákup" }, "list-2": { listName: "Darčeky" } });
    await userEvent.click(screen.getByText("select"));
    emitItems({ "item-1": { listItemText: "Mlieko", listItemDone: false } });

    await userEvent.click(screen.getByText("move to list"));

    expect(createItem).toHaveBeenCalledWith(
      "list-2",
      "Mlieko",
      "test-uid",
      "cat-9",
    );
    expect(deleteItem).toHaveBeenCalledWith("list-1", "item-1");
  });

  it("copyItemToList does nothing when the source item isn't in the currently-loaded items", async () => {
    render(
      <ListsProvider>
        <CanDeleteListProbe listId="list-1" listName="Nákup" />
        <CopyOrMoveItemToListProbe
          itemId="missing-item"
          targetListId="list-2"
          categoryId={undefined}
        />
      </ListsProvider>,
    );
    emitLists({ "list-1": { listName: "Nákup" }, "list-2": { listName: "Darčeky" } });
    await userEvent.click(screen.getByText("select"));
    emitItems({ "item-1": { listItemText: "Mlieko", listItemDone: false } });

    await userEvent.click(screen.getByText("copy to list"));

    expect(createItem).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/contexts/ListsContext.test.jsx`
Expected: FAIL — `contextCopyItemToList`/`contextMoveItemToList` are `undefined` (not yet returned from `useLists()`).

- [ ] **Step 3: Implement `copyItemToList`/`moveItemToList`**

In `src/contexts/ListsContext.jsx`, add these two functions immediately after the existing `deleteItem` (currently lines 258-260):

```js
  const copyItemToList = async (itemId, targetListId, categoryId) => {
    const item = items?.[itemId];
    if (!item || !user) return;
    await serviceCreateItem(targetListId, item.listItemText, user.uid, categoryId);
  };

  const moveItemToList = async (itemId, targetListId, categoryId) => {
    await copyItemToList(itemId, targetListId, categoryId);
    await deleteItem(itemId);
  };
```

Add both to the context's `value` object, right after `deleteItem,` (currently line 447):

```js
    createItem,
    updateItem,
    setItemNotesEnabled,
    deleteItem,
    copyItemToList,
    moveItemToList,
    markItemDone,
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/contexts/ListsContext.test.jsx`
Expected: PASS.

- [ ] **Step 5: Lint and commit**

Run: `npm run lint`
Expected: no errors.

```bash
git add src/contexts/ListsContext.jsx src/contexts/ListsContext.test.jsx
git commit -m "feat: add copyItemToList/moveItemToList to ListsContext"
```

---

### Task 2: Locale keys

**Files:**
- Modify: `src/locales/sk.json`
- Modify: `src/locales/en.json`

**Interfaces:**
- Produces: the 8 new `item.moveOrCopy*` keys every later UI task (3, 4, 5, 6, 7) renders via `t(...)`.

- [ ] **Step 1: Add the keys to `sk.json`**

In `src/locales/sk.json`, insert these 8 lines right after `"item.noSearchResults": "Žiadne položky nezodpovedajú hľadaniu",` (currently line 50), before the `catalog.*` block starts:

```json
  "item.moveOrCopyToList": "Kopírovať alebo presunúť do iného zoznamu",
  "item.moveOrCopyModalTitle": "Kopírovať alebo presunúť do zoznamu",
  "item.moveOrCopyModalPrompt": "Kopírovať alebo presunúť <1>{{itemText}}</1> do zoznamu:",
  "item.moveOrCopyNoOtherLists": "Nemáte žiadny iný zoznam.",
  "item.moveOrCopyCopyButton": "Kopírovať",
  "item.moveOrCopyMoveButton": "Presunúť",
  "item.moveOrCopySuccessCopied": "Položka bola skopírovaná do zoznamu {{list}}.",
  "item.moveOrCopySuccessMoved": "Položka bola presunutá do zoznamu {{list}}.",
```

- [ ] **Step 2: Add the matching keys to `en.json`**

In `src/locales/en.json`, insert these 8 lines at the same position (right after `"item.noSearchResults": "No items match your search",`, currently line 50):

```json
  "item.moveOrCopyToList": "Copy or move to another list",
  "item.moveOrCopyModalTitle": "Copy or move to list",
  "item.moveOrCopyModalPrompt": "Copy or move <1>{{itemText}}</1> to list:",
  "item.moveOrCopyNoOtherLists": "You don't have any other list.",
  "item.moveOrCopyCopyButton": "Copy",
  "item.moveOrCopyMoveButton": "Move",
  "item.moveOrCopySuccessCopied": "Item copied to {{list}}.",
  "item.moveOrCopySuccessMoved": "Item moved to {{list}}.",
```

- [ ] **Step 3: Verify key-set parity**

Run: `npx vitest run src/locales/locales.test.js`
Expected: PASS.

- [ ] **Step 4: Lint and commit**

Run: `npm run lint`
Expected: no errors.

```bash
git add src/locales/sk.json src/locales/en.json
git commit -m "feat: add locale keys for copy/move item to list"
```

---

### Task 3: `MoveToListIcon`

**Files:**
- Modify: `src/components/ui/icons.jsx`

**Interfaces:**
- Produces: `export function MoveToListIcon(props)`, a plain SVG icon component following this file's existing pattern (spreads `{...base} {...props}`, `stroke="currentColor"`, no fill). Task 4 imports this by name.

- [ ] **Step 1: Add the icon**

In `src/components/ui/icons.jsx`, insert this new export right after `MoveToCategoryIcon`'s closing brace (currently line 225), before `export function HistoryIcon`:

```jsx
export function MoveToListIcon(props) {
  return (
    <svg {...base} {...props}>
      <rect
        x="3"
        y="6"
        width="10"
        height="10"
        rx="2"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <rect
        x="7"
        y="3"
        width="10"
        height="10"
        rx="2"
        stroke="currentColor"
        strokeWidth="1.5"
      />
    </svg>
  );
}
```

- [ ] **Step 2: Lint and commit**

Run: `npm run lint`
Expected: no errors. (No dedicated icon test exists in this codebase — icons are exercised indirectly through the components that render them, covered in Task 4.)

```bash
git add src/components/ui/icons.jsx
git commit -m "feat: add MoveToListIcon"
```

---

### Task 4: `ListEditorForm` — move-to-list button

**Files:**
- Modify: `src/components/ListEditorForm/ListEditorForm.jsx`
- Test: `src/components/ListEditorForm/ListEditorForm.test.jsx`

**Interfaces:**
- Consumes: `MoveToListIcon` from Task 3; `item.moveOrCopyToList` locale key from Task 2.
- Produces: new optional prop `onOpenMoveToList` on `ListEditorForm`. When provided, renders an `IconButton` with `aria-label`/`title` = `t("item.moveOrCopyToList")` ("Kopírovať alebo presunúť do iného zoznamu"), inside the existing `LeadingButtonGroup`, alongside the move-category button. Task 6 passes this prop only while editing an existing item (`isUpdating`).

- [ ] **Step 1: Write the failing tests**

In `src/components/ListEditorForm/ListEditorForm.test.jsx`, add a new `describe` block right after the existing `describe("ListEditorForm move-category button", ...)` block closes (currently ends at line 160, followed by a blank line and `describe("ListEditorForm catalog checkbox", ...)` at line 194):

```js
describe("ListEditorForm move-to-list button", () => {
  it("renders the move-to-list button when onOpenMoveToList is provided", () => {
    renderForm({
      updating: true,
      listItemUpdating: { listItemText: "Mlieko", id: "x" },
      onOpenMoveToList: () => {},
    });
    expect(
      screen.getByRole("button", {
        name: "Kopírovať alebo presunúť do iného zoznamu",
      }),
    ).toBeInTheDocument();
  });

  it("does not render the move-to-list button when onOpenMoveToList is not provided", () => {
    renderForm({
      updating: true,
      listItemUpdating: { listItemText: "Mlieko", id: "x" },
    });
    expect(
      screen.queryByRole("button", {
        name: "Kopírovať alebo presunúť do iného zoznamu",
      }),
    ).not.toBeInTheDocument();
  });

  it("calls onOpenMoveToList when clicked", async () => {
    const onOpenMoveToList = vi.fn();
    renderForm({
      updating: true,
      listItemUpdating: { listItemText: "Mlieko", id: "x" },
      onOpenMoveToList,
    });

    await userEvent.click(
      screen.getByRole("button", {
        name: "Kopírovať alebo presunúť do iného zoznamu",
      }),
    );

    expect(onOpenMoveToList).toHaveBeenCalledTimes(1);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/components/ListEditorForm/ListEditorForm.test.jsx`
Expected: FAIL — button not found (component doesn't accept/render `onOpenMoveToList` yet).

- [ ] **Step 3: Implement the button**

In `src/components/ListEditorForm/ListEditorForm.jsx`, change the icons import (line 5) from:

```js
import { CatalogIcon, MoveToCategoryIcon } from "../ui/icons";
```

to:

```js
import { CatalogIcon, MoveToCategoryIcon, MoveToListIcon } from "../ui/icons";
```

Add `onOpenMoveToList` to the prop destructure (currently lines 105-122), right after `onOpenMoveCategory,`:

```js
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
  onOpenMoveToList,
  currentCategory,
  catalogCheckbox = null,
  catalogCategoryField = null,
  errorMessage,
}) {
```

Update the `ButtonRow`'s `$hasLeadingButtons` (currently lines 175-177) to also account for the new button:

```jsx
      <ButtonRow
        $hasLeadingButtons={
          !!onOpenCatalogPicker || !!onOpenMoveCategory || !!onOpenMoveToList
        }
      >
```

Add the new `IconButton` inside `LeadingButtonGroup`, right after the `onOpenMoveCategory &&` block closes (currently lines 186-197), before `</LeadingButtonGroup>`:

```jsx
          {onOpenMoveCategory && (
            <>
              <CurrentCategoryChip>
                {currentCategory || t("catalog.uncategorized")}
              </CurrentCategoryChip>
              <IconButton
                icon={MoveToCategoryIcon}
                altName={t("catalog.moveItem")}
                clicked={onOpenMoveCategory}
              />
            </>
          )}
          {onOpenMoveToList && (
            <IconButton
              icon={MoveToListIcon}
              altName={t("item.moveOrCopyToList")}
              clicked={onOpenMoveToList}
            />
          )}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/components/ListEditorForm/ListEditorForm.test.jsx`
Expected: PASS.

- [ ] **Step 5: Lint and commit**

Run: `npm run lint`
Expected: no errors.

```bash
git add src/components/ListEditorForm/ListEditorForm.jsx src/components/ListEditorForm/ListEditorForm.test.jsx
git commit -m "feat: add move-to-list button to ListEditorForm"
```

---

### Task 5: `MoveOrCopyItemToListForm` component

**Files:**
- Create: `src/components/modals/MoveOrCopyItemToListForm.jsx`
- Test: `src/components/modals/MoveOrCopyItemToListForm.test.jsx`

**Interfaces:**
- Consumes: `item.moveOrCopy*` locale keys from Task 2.
- Produces: `export default function MoveOrCopyItemToListForm({ itemText, lists, currentUserId, ownerNicknames, onCopy, onMove, onCancel, onDone })`, where `lists` is `{ id: string, listName: string, ownerId: string }[]` and `ownerNicknames` is `{ [uid]: string }`. `onCopy(targetListId)`/`onMove(targetListId)` are async and throw on failure; `onCancel()` closes just this sub-form; `onDone()` closes the whole parent modal (called only after a successful copy/move, when the user dismisses the success state). Task 6 renders this component and supplies all of these props.

- [ ] **Step 1: Write the failing tests**

Create `src/components/modals/MoveOrCopyItemToListForm.test.jsx`:

```jsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../../i18n";
import theme from "../../theme";
import MoveOrCopyItemToListForm from "./MoveOrCopyItemToListForm";

const LISTS = [
  { id: "list-1", listName: "Darčeky", ownerId: "user-1" },
  { id: "list-2", listName: "Drogéria", ownerId: "user-2" },
];

function renderForm(props = {}) {
  return render(
    <ThemeProvider theme={theme}>
      <MoveOrCopyItemToListForm
        itemText="Mlieko"
        lists={LISTS}
        currentUserId="user-1"
        ownerNicknames={{ "user-2": "bob" }}
        onCopy={vi.fn().mockResolvedValue(undefined)}
        onMove={vi.fn().mockResolvedValue(undefined)}
        onCancel={vi.fn()}
        onDone={vi.fn()}
        {...props}
      />
    </ThemeProvider>,
  );
}

describe("MoveOrCopyItemToListForm", () => {
  it("renders as a labeled group, not a separate dialog", () => {
    renderForm();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(
      screen.getByRole("group", { name: "Kopírovať alebo presunúť do zoznamu" }),
    ).toBeInTheDocument();
  });

  it("shows the item's own name in the prompt", () => {
    renderForm();
    expect(screen.getByText("Mlieko")).toBeInTheDocument();
  });

  it("renders one row per list, tagging a list not owned by the current user with the owner's nickname", () => {
    renderForm();
    expect(screen.getByRole("button", { name: /Darčeky/ })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Drogéria.*bob/ }),
    ).toBeInTheDocument();
  });

  it("shows the empty-state message and only a Cancel button when there are no other lists", () => {
    renderForm({ lists: [] });
    expect(screen.getByText("Nemáte žiadny iný zoznam.")).toBeInTheDocument();
    expect(screen.getByText("Zrušiť")).toBeInTheDocument();
    expect(screen.queryByText("Kopírovať")).not.toBeInTheDocument();
    expect(screen.queryByText("Presunúť")).not.toBeInTheDocument();
  });

  it("disables Copy and Move until a list row is selected", () => {
    renderForm();
    expect(screen.getByText("Kopírovať")).toBeDisabled();
    expect(screen.getByText("Presunúť")).toBeDisabled();
  });

  it("selecting a row enables Copy and Move", async () => {
    renderForm();
    await userEvent.click(screen.getByRole("button", { name: /Darčeky/ }));
    expect(screen.getByText("Kopírovať")).not.toBeDisabled();
    expect(screen.getByText("Presunúť")).not.toBeDisabled();
  });

  it("clicking Copy calls onCopy with the selected list id, then shows the copied-success message with a Close button", async () => {
    const onCopy = vi.fn().mockResolvedValue(undefined);
    const onDone = vi.fn();
    renderForm({ onCopy, onDone });

    await userEvent.click(screen.getByRole("button", { name: /Darčeky/ }));
    await userEvent.click(screen.getByText("Kopírovať"));

    expect(onCopy).toHaveBeenCalledWith("list-1");
    expect(
      screen.getByText("Položka bola skopírovaná do zoznamu Darčeky."),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByText("Zatvoriť"));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("clicking Move calls onMove with the selected list id, then shows the moved-success message with a Close button", async () => {
    const onMove = vi.fn().mockResolvedValue(undefined);
    const onDone = vi.fn();
    renderForm({ onMove, onDone });

    await userEvent.click(screen.getByRole("button", { name: /Darčeky/ }));
    await userEvent.click(screen.getByText("Presunúť"));

    expect(onMove).toHaveBeenCalledWith("list-1");
    expect(
      screen.getByText("Položka bola presunutá do zoznamu Darčeky."),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByText("Zatvoriť"));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("shows the thrown error and keeps the form usable when onCopy rejects", async () => {
    const onCopy = vi.fn().mockRejectedValue(new Error("Zlyhalo kopírovanie"));
    renderForm({ onCopy });

    await userEvent.click(screen.getByRole("button", { name: /Darčeky/ }));
    await userEvent.click(screen.getByText("Kopírovať"));

    expect(
      await screen.findByText("Chyba: Zlyhalo kopírovanie"),
    ).toBeInTheDocument();
    expect(screen.getByText("Kopírovať")).not.toBeDisabled();
  });

  it("calls onCancel when the cancel button is clicked", async () => {
    const onCancel = vi.fn();
    renderForm({ onCancel });

    await userEvent.click(screen.getByText("Zrušiť"));

    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/components/modals/MoveOrCopyItemToListForm.test.jsx`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the component**

Create `src/components/modals/MoveOrCopyItemToListForm.jsx`:

```jsx
import { useState } from "react";
import styled from "styled-components";
import { Trans, useTranslation } from "react-i18next";
import Button from "../ui/Button";

const Form = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
  margin-top: 16px;
  padding-top: 16px;
  border-top: 1px solid ${(props) => props.theme.colors.border};
`;

const ButtonRow = styled.div`
  display: flex;
  justify-content: flex-end;
  gap: 8px;
`;

const Error = styled.p`
  font-size: 0.85rem;
  font-weight: 600;
  color: ${(props) => props.theme.colors.danger};
  margin: 0;
`;

const Title = styled.h3`
  font-family: ${(props) => props.theme.font.display};
  margin: 0 0 8px;
  font-size: 1.05rem;
  color: ${(props) => props.theme.colors.text};
`;

const Prompt = styled.p`
  font-size: 0.9rem;
  color: ${(props) => props.theme.colors.text};
  margin: 0;
`;

const SuccessText = styled.p`
  font-size: 0.9rem;
  font-weight: 600;
  color: ${(props) => props.theme.colors.fresh};
  margin: 0;
`;

const ListRows = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
`;

const ListRow = styled.button`
  display: block;
  width: 100%;
  text-align: left;
  border: none;
  border-radius: ${(props) => props.theme.radius.sm};
  padding: 10px 12px;
  cursor: pointer;
  font: inherit;
  font-size: 0.9rem;
  background: ${(props) =>
    props.$selected ? props.theme.colors.ink : props.theme.colors.surfaceSunken};
  color: ${(props) =>
    props.$selected ? props.theme.colors.surface : props.theme.colors.text};

  &:hover {
    background: ${(props) =>
      props.$selected ? props.theme.colors.inkHover : props.theme.colors.inkTint};
    color: ${(props) => (props.$selected ? props.theme.colors.surface : props.theme.colors.ink)};
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.7;
  }
`;

const OwnerTag = styled.span`
  font-weight: 400;
  opacity: 0.8;
`;

function MoveOrCopyItemToListForm({
  itemText,
  lists,
  currentUserId,
  ownerNicknames,
  onCopy,
  onMove,
  onCancel,
  onDone,
}) {
  const { t } = useTranslation();
  const [selectedListId, setSelectedListId] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);

  const runAction = async (mode, action) => {
    setSubmitting(true);
    setError(null);
    try {
      await action(selectedListId);
      const listName = lists.find((l) => l.id === selectedListId)?.listName;
      setResult({ mode, listName });
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (result) {
    return (
      <Form role="group" aria-label={t("item.moveOrCopyModalTitle")}>
        <Title>{t("item.moveOrCopyModalTitle")}</Title>
        <SuccessText>
          {t(
            result.mode === "copy"
              ? "item.moveOrCopySuccessCopied"
              : "item.moveOrCopySuccessMoved",
            { list: result.listName },
          )}
        </SuccessText>
        <ButtonRow>
          <Button visible clicked={onDone}>
            {t("common.close")}
          </Button>
        </ButtonRow>
      </Form>
    );
  }

  return (
    <Form role="group" aria-label={t("item.moveOrCopyModalTitle")}>
      <Title>{t("item.moveOrCopyModalTitle")}</Title>
      <Prompt>
        <Trans i18nKey="item.moveOrCopyModalPrompt" values={{ itemText }}>
          Kopírovať alebo presunúť <strong>{{ itemText }}</strong> do zoznamu:
        </Trans>
      </Prompt>
      {lists.length === 0 ? (
        <>
          <Prompt>{t("item.moveOrCopyNoOtherLists")}</Prompt>
          <ButtonRow>
            <Button visible btnType="ghost" clicked={onCancel}>
              {t("common.cancel")}
            </Button>
          </ButtonRow>
        </>
      ) : (
        <>
          <ListRows>
            {lists.map((l) => (
              <ListRow
                key={l.id}
                type="button"
                $selected={selectedListId === l.id}
                aria-pressed={selectedListId === l.id}
                disabled={submitting}
                onClick={() => setSelectedListId(l.id)}
              >
                {l.listName}
                {l.ownerId !== currentUserId && ownerNicknames[l.ownerId] && (
                  <OwnerTag> ({ownerNicknames[l.ownerId]})</OwnerTag>
                )}
              </ListRow>
            ))}
          </ListRows>
          {error && <Error>{t("common.errorPrefix", { message: error })}</Error>}
          <ButtonRow>
            <Button
              visible
              btnType="ghost"
              clicked={onCancel}
              disabled={submitting}
            >
              {t("common.cancel")}
            </Button>
            <Button
              visible
              clicked={() => runAction("copy", onCopy)}
              disabled={!selectedListId || submitting}
            >
              {t("item.moveOrCopyCopyButton")}
            </Button>
            <Button
              visible
              clicked={() => runAction("move", onMove)}
              disabled={!selectedListId || submitting}
            >
              {t("item.moveOrCopyMoveButton")}
            </Button>
          </ButtonRow>
        </>
      )}
    </Form>
  );
}

export default MoveOrCopyItemToListForm;
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/components/modals/MoveOrCopyItemToListForm.test.jsx`
Expected: PASS.

- [ ] **Step 5: Lint and commit**

Run: `npm run lint`
Expected: no errors.

```bash
git add src/components/modals/MoveOrCopyItemToListForm.jsx src/components/modals/MoveOrCopyItemToListForm.test.jsx
git commit -m "feat: add MoveOrCopyItemToListForm component"
```

---

### Task 6: `ListDetailsPage` orchestration

**Files:**
- Modify: `src/pages/ListDetailsPage.jsx`
- Test: `src/pages/ListDetailsPage.test.jsx`

**Interfaces:**
- Consumes: `copyItemToList`/`moveItemToList` from `useLists()` (Task 1); `MoveOrCopyItemToListForm` (Task 5); `onOpenMoveToList` prop on `ListEditorForm` (Task 4); `resolveOwnCategoryId`/`categories` already destructured from `useCatalog()` (line 133/128); `useUserNicknames` (already imported, line 8).
- Produces: nothing consumed by a later task — this is the final wiring task before e2e coverage.

- [ ] **Step 1: Write the failing tests**

In `src/pages/ListDetailsPage.test.jsx`, add `copyItemToList: vi.fn()` and `moveItemToList: vi.fn()` to the `baseLists` fixture (currently lines 43-72), right after `deleteItem: vi.fn(),`:

```js
const baseLists = {
  lists: {},
  loadingLists: false,
  items: null,
  itemsListId: null,
  loadingItems: false,
  listsError: null,
  selectList: vi.fn(),
  findListBySlug: findListBySlugFor({}),
  updateList: vi.fn(),
  deleteList: vi.fn(),
  createItem: vi.fn(),
  updateItem: vi.fn(),
  deleteItem: vi.fn(),
  copyItemToList: vi.fn(),
  moveItemToList: vi.fn(),
  markItemDone: vi.fn(),
  markItemUndone: vi.fn(),
  shareList: vi.fn(),
  sendList: vi.fn(),
  removeShare: vi.fn(),
  clearListsError: vi.fn(),
  openNotesItemId: null,
  notes: null,
  loadingNotes: false,
  openNotes: vi.fn(),
  closeNotes: vi.fn(),
  addNote: vi.fn(),
  removeNote: vi.fn(),
  setItemNotesEnabled: vi.fn(),
  markNotesUnreadAndClose: vi.fn(),
};
```

Add a new `describe` block at the end of the file:

```js
describe("ListDetailsPage move/copy item to another list", () => {
  const LIST = {
    listName: "Nákup",
    ownerId: "user-1",
    listSlug: "nakup",
    members: ["user-1"],
  };
  const OTHER_LIST = {
    listName: "Darčeky",
    ownerId: "user-1",
    listSlug: "darceky",
    members: ["user-1"],
  };

  it("does not show the move-to-list button while adding a brand-new item", async () => {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: LIST, list2: OTHER_LIST },
      items: {},
      findListBySlug: findListBySlugFor({ list1: LIST, list2: OTHER_LIST }),
    });
    useCatalog.mockReturnValue(baseCatalog);
    useNavigate.mockReturnValue(vi.fn());

    renderAt("/list-editor/user-1/nakup");

    await userEvent.click(
      screen.getByRole("button", { name: "Pridať novú položku do zoznamu" }),
    );

    expect(
      screen.queryByRole("button", {
        name: "Kopírovať alebo presunúť do iného zoznamu",
      }),
    ).not.toBeInTheDocument();
  });

  it("clicking the move-to-list button swaps in the picker and closes the category form if open", async () => {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: LIST, list2: OTHER_LIST },
      items: {
        item1: {
          listItemText: "Mlieko",
          listItemDone: false,
          createdBy: "user-1",
        },
      },
      findListBySlug: findListBySlugFor({ list1: LIST, list2: OTHER_LIST }),
    });
    useCatalog.mockReturnValue(baseCatalog);
    useNavigate.mockReturnValue(vi.fn());

    renderAt("/list-editor/user-1/nakup");

    await userEvent.click(screen.getByText("Mlieko"));
    await userEvent.click(
      screen.getByRole("button", {
        name: "presunúť položku do inej kategórie",
      }),
    );
    expect(
      screen.getByRole("group", { name: "Presunúť do kategórie" }),
    ).toBeInTheDocument();

    await userEvent.click(
      screen.getByRole("button", {
        name: "Kopírovať alebo presunúť do iného zoznamu",
      }),
    );

    expect(
      screen.queryByRole("group", { name: "Presunúť do kategórie" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("group", { name: "Kopírovať alebo presunúť do zoznamu" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Darčeky" })).toBeInTheDocument();
  });

  it("resolves categoryId via resolveOwnCategoryId when the item has one, and copies", async () => {
    const resolveOwnCategoryId = vi.fn().mockResolvedValue("cat-resolved");
    const copyItemToList = vi.fn().mockResolvedValue(undefined);
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: LIST, list2: OTHER_LIST },
      items: {
        item1: {
          listItemText: "Mlieko",
          listItemDone: false,
          createdBy: "user-1",
          categoryId: "cat-1",
        },
      },
      copyItemToList,
      findListBySlug: findListBySlugFor({ list1: LIST, list2: OTHER_LIST }),
    });
    useCatalog.mockReturnValue({
      ...baseCatalog,
      categories: [
        { id: "cat-1", name: "Mliečne", createdBy: "user-1", isSystem: false },
      ],
      resolveOwnCategoryId,
    });
    useNavigate.mockReturnValue(vi.fn());

    renderAt("/list-editor/user-1/nakup");

    await userEvent.click(screen.getByText("Mlieko"));
    await userEvent.click(
      screen.getByRole("button", {
        name: "Kopírovať alebo presunúť do iného zoznamu",
      }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Darčeky" }));
    await userEvent.click(screen.getByText("Kopírovať"));

    expect(resolveOwnCategoryId).toHaveBeenCalledWith("Mliečne");
    expect(copyItemToList).toHaveBeenCalledWith("item1", "list2", "cat-resolved");
  });

  it("passes undefined categoryId when the item has none", async () => {
    const resolveOwnCategoryId = vi.fn().mockResolvedValue("cat-resolved");
    const moveItemToList = vi.fn().mockResolvedValue(undefined);
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: LIST, list2: OTHER_LIST },
      items: {
        item1: {
          listItemText: "Mlieko",
          listItemDone: false,
          createdBy: "user-1",
        },
      },
      moveItemToList,
      findListBySlug: findListBySlugFor({ list1: LIST, list2: OTHER_LIST }),
    });
    useCatalog.mockReturnValue({ ...baseCatalog, resolveOwnCategoryId });
    useNavigate.mockReturnValue(vi.fn());

    renderAt("/list-editor/user-1/nakup");

    await userEvent.click(screen.getByText("Mlieko"));
    await userEvent.click(
      screen.getByRole("button", {
        name: "Kopírovať alebo presunúť do iného zoznamu",
      }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Darčeky" }));
    await userEvent.click(screen.getByText("Presunúť"));

    expect(resolveOwnCategoryId).not.toHaveBeenCalled();
    expect(moveItemToList).toHaveBeenCalledWith("item1", "list2", undefined);
  });

  it("closing the modal after a successful move/copy resets the move-to-list picker too", async () => {
    const copyItemToList = vi.fn().mockResolvedValue(undefined);
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: LIST, list2: OTHER_LIST },
      items: {
        item1: {
          listItemText: "Mlieko",
          listItemDone: false,
          createdBy: "user-1",
        },
      },
      copyItemToList,
      findListBySlug: findListBySlugFor({ list1: LIST, list2: OTHER_LIST }),
    });
    useCatalog.mockReturnValue(baseCatalog);
    useNavigate.mockReturnValue(vi.fn());

    renderAt("/list-editor/user-1/nakup");

    await userEvent.click(screen.getByText("Mlieko"));
    await userEvent.click(
      screen.getByRole("button", {
        name: "Kopírovať alebo presunúť do iného zoznamu",
      }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Darčeky" }));
    await userEvent.click(screen.getByText("Kopírovať"));
    await userEvent.click(screen.getByText("Zatvoriť"));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/pages/ListDetailsPage.test.jsx`
Expected: FAIL — the move-to-list button/picker don't exist yet.

- [ ] **Step 3: Wire up the state, handlers, and JSX**

In `src/pages/ListDetailsPage.jsx`, add the import for the new component, right after the `MoveItemCategoryForm` import (currently line 17):

```js
import MoveItemCategoryForm from "../components/modals/MoveItemCategoryForm";
import MoveOrCopyItemToListForm from "../components/modals/MoveOrCopyItemToListForm";
```

Add `copyItemToList` and `moveItemToList` to the `useLists()` destructure (currently lines 96-125), right after `deleteItem,`:

```js
    createItem,
    updateItem,
    deleteItem,
    copyItemToList,
    moveItemToList,
    markItemDone,
```

Right after the existing `ownerNicknames` hook call (currently lines 154-156), add the target-lists computation and a second `useUserNicknames` call. This must stay before the `if (loadingLists) return <Spinner />` early return (currently line 256) to respect the Rules of Hooks:

```js
  const ownerNicknames = useUserNicknames(
    list && list.ownerId !== user.uid ? [list.ownerId] : [],
  );

  const otherLists = Object.entries(lists || {})
    .filter(([id]) => id !== list?.id)
    .map(([id, l]) => ({ id, listName: l.listName, ownerId: l.ownerId }));

  const otherListsOwnerNicknames = useUserNicknames(
    otherLists
      .filter((l) => l.ownerId !== user.uid)
      .map((l) => l.ownerId),
  );
```

Add the new `isMovingToList` state, right after `isReassigningCategory` (currently line 235):

```js
  const [isReassigningCategory, setIsReassigningCategory] = useState(false);
  const [isMovingToList, setIsMovingToList] = useState(false);
```

Reset it in `cancelListItemEditingHandler` (currently lines 333-343):

```js
  const cancelListItemEditingHandler = (event) => {
    event.preventDefault();
    setIsCreatingListItem(false);
    setListItemText("");
    setEditingItem(null);
    setIsReassigningCategory(false);
    setIsMovingToList(false);
    setPresetCategory(null);
    setSkipCatalogSave(false);
    setCatalogCategoryName("");
    setLocalError(null);
  };
```

Reset it in `listItemClickHandler` (currently lines 355-361):

```js
  const listItemClickHandler = (id) => {
    setEditingItem({ ...items[id], id });
    setIsCreatingListItem(true);
    setIsReassigningCategory(false);
    setIsMovingToList(false);
    setDeletingItemId(null);
    setLocalError(null);
  };
```

Add the category-resolution helper and the two page-level handlers right after `handleReassignItemCategory` (currently ends at line 503):

```js
  const resolveCategoryIdForOwnCatalog = async (item) => {
    if (!item.categoryId) return undefined;
    const categoryName = categories.find((c) => c.id === item.categoryId)?.name;
    return categoryName ? resolveOwnCategoryId(categoryName) : undefined;
  };

  const handleCopyItemToList = async (itemId, targetListId) => {
    const categoryId = await resolveCategoryIdForOwnCatalog(items[itemId]);
    await copyItemToList(itemId, targetListId, categoryId);
  };

  const handleMoveItemToList = async (itemId, targetListId) => {
    const categoryId = await resolveCategoryIdForOwnCatalog(items[itemId]);
    await moveItemToList(itemId, targetListId, categoryId);
  };
```

Update the `onOpenMoveCategory` prop passed to `ListEditorForm` (currently lines 821-823) so opening it also closes the move-to-list picker, and add the new `onOpenMoveToList` prop right after it:

```jsx
            onOpenMoveCategory={
              isUpdating
                ? () => {
                    setIsMovingToList(false);
                    setIsReassigningCategory(true);
                  }
                : undefined
            }
            onOpenMoveToList={
              isUpdating
                ? () => {
                    setIsReassigningCategory(false);
                    setIsMovingToList(true);
                  }
                : undefined
            }
```

Finally, render the new form right after the `{isUpdating && isReassigningCategory && (...)}` block closes (currently lines 852-872), still inside the same `<Modal>`:

```jsx
          {isUpdating && isMovingToList && (
            <MoveOrCopyItemToListForm
              itemText={editingItem.listItemText}
              lists={otherLists}
              currentUserId={user.uid}
              ownerNicknames={otherListsOwnerNicknames}
              onCopy={(targetListId) =>
                handleCopyItemToList(editingItem.id, targetListId)
              }
              onMove={(targetListId) =>
                handleMoveItemToList(editingItem.id, targetListId)
              }
              onCancel={() => setIsMovingToList(false)}
              onDone={cancelListItemEditingHandler}
            />
          )}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/pages/ListDetailsPage.test.jsx`
Expected: PASS.

- [ ] **Step 5: Lint and commit**

Run: `npm run lint`
Expected: no errors.

```bash
git add src/pages/ListDetailsPage.jsx src/pages/ListDetailsPage.test.jsx
git commit -m "feat: wire copy/move item to another list into ListDetailsPage"
```

---

### Task 7: e2e coverage

**Files:**
- Create: `e2e/move-or-copy-item-to-list.spec.js`

**Interfaces:**
- Consumes: `ALICE`/`login` from `./helpers.js`; the mock store's seeded "Nákup" (`nakupId`, items include "Chlieb") and "Darčeky" (`darcekyId`, items include "Sviečka") lists, both owned by Alice, requiring no new seed data.

- [ ] **Step 1: Write the e2e spec**

Create `e2e/move-or-copy-item-to-list.spec.js`:

```js
import { test, expect } from "@playwright/test";
import { ALICE, login } from "./helpers.js";

async function openList(page, listName) {
  await login(page, ALICE);
  await page.click(`text=${listName}`);
}

test.describe("copy or move item to another list", () => {
  test("moving an item removes it from the source list and adds it to the target list", async ({
    page,
  }) => {
    await openList(page, "Nákup");
    await page.getByText("Chlieb", { exact: true }).click();
    await page
      .getByRole("button", { name: "Kopírovať alebo presunúť do iného zoznamu" })
      .click();

    const picker = page.getByRole("group", {
      name: "Kopírovať alebo presunúť do zoznamu",
    });
    await picker.getByRole("button", { name: "Darčeky" }).click();
    await picker.getByRole("button", { name: "Presunúť", exact: true }).click();

    await expect(
      picker.getByText("Položka bola presunutá do zoznamu Darčeky."),
    ).toBeVisible();
    await picker.getByRole("button", { name: "Zatvoriť" }).click();

    await expect(page.getByText("Chlieb")).not.toBeVisible();

    await page.click("text=Moje zoznamy");
    await page.click("text=Darčeky");
    await expect(page.getByText("Chlieb")).toBeVisible();
  });

  test("copying an item leaves the source list unchanged and adds it to the target list", async ({
    page,
  }) => {
    await openList(page, "Nákup");
    await page.getByText("Vajcia", { exact: true }).click();
    await page
      .getByRole("button", { name: "Kopírovať alebo presunúť do iného zoznamu" })
      .click();

    const picker = page.getByRole("group", {
      name: "Kopírovať alebo presunúť do zoznamu",
    });
    await picker.getByRole("button", { name: "Darčeky" }).click();
    await picker.getByRole("button", { name: "Kopírovať", exact: true }).click();

    await expect(
      picker.getByText("Položka bola skopírovaná do zoznamu Darčeky."),
    ).toBeVisible();
    await picker.getByRole("button", { name: "Zatvoriť" }).click();

    await expect(page.getByText("Vajcia")).toBeVisible();

    await page.click("text=Moje zoznamy");
    await page.click("text=Darčeky");
    await expect(page.getByText("Vajcia")).toBeVisible();
  });
});
```

- [ ] **Step 2: Run the e2e spec**

Run: `npx playwright test e2e/move-or-copy-item-to-list.spec.js`
Expected: PASS. (This starts `dev:mock` automatically per `playwright.config.js`.)

- [ ] **Step 3: Commit**

```bash
git add e2e/move-or-copy-item-to-list.spec.js
git commit -m "test: add e2e coverage for copy/move item to another list"
```

---

### Task 8: Version bump and final verification

**Files:**
- Modify: `package.json`

- [ ] **Step 1: Bump the version**

In `package.json`, change:

```json
  "version": "0.23.4",
```

to:

```json
  "version": "0.24.0",
```

(Minor bump — this is a feature addition, per this project's semver convention.)

- [ ] **Step 2: Run the full unit/component test suite**

Run: `npm test`
Expected: PASS, no failures anywhere (not just the files touched by this plan).

- [ ] **Step 3: Run lint**

Run: `npm run lint`
Expected: no errors.

- [ ] **Step 4: Run the production build**

Run: `npm run build`
Expected: builds successfully with no errors.

- [ ] **Step 5: Run the full e2e suite**

Run: `npm run test:e2e`
Expected: PASS (aside from the 16 pre-existing failures tracked in issue #221, unrelated to this feature).

- [ ] **Step 6: Commit**

```bash
git add package.json
git commit -m "chore: bump version to 0.24.0"
```
