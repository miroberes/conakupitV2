# Clear Done Items Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a bulk "clear done items" button to the Hotové (done) section banner in `ListOfItems.jsx` that deletes every done item the current user is allowed to delete, behind a confirm dialog that warns uncatalogued items won't get the usual catalog-save prompt.

**Architecture:** Client-side loop over the existing per-item `deleteItem` (already permission-gated server-side by Firestore rules) via `Promise.allSettled`. State lives in `ListDetailsPage.jsx` (mirroring the existing single-item delete pattern exactly); rendering lives in `ListOfItems.jsx`. `DeleteModal` gains one optional `warning` prop reused for the confirm step. No catalog-save prompt is ever opened on this path.

**Tech Stack:** React 18, styled-components, react-i18next, Vitest + Testing Library, Playwright (e2e).

## Global Constraints

- Firestore rules are unchanged — this is a client-side loop over the existing per-item delete, which is already permission-gated server-side. No `firebase deploy --only firestore` concerns.
- No undo / soft-delete / trash.
- No catalog-save prompt on this path, ever — that's the entire point of the confirm warning. `pendingCatalogSave` must never be set as a result of a clear-done delete.
- New i18n keys added to both `src/locales/sk.json` and `src/locales/en.json` — `locales.test.js` enforces exact key-set parity between the two files.
- `package.json` version bump included in this PR, per standing project practice (bump in the same PR as the change, not a follow-up).
- Design tokens come from `src/theme.js` only — this feature reuses existing styled-components (`SectionBanner`, `IconButton`, `DeleteModal`'s `Message`) and introduces no new hardcoded colors.

---

### Task 1: `DeleteModal` optional `warning` line

**Files:**
- Modify: `src/components/modals/DeleteModal.jsx`
- Test: `src/components/modals/DeleteModal.test.jsx`

**Interfaces:**
- Consumes: nothing new.
- Produces: `DeleteModal` accepts a new optional prop `warning` (string). When present, it renders as a second `<Message>` block below the existing confirm text. When absent (every existing call site), rendering is unchanged. This is consumed by Task 2's second `DeleteModal` instance in `ListOfItems.jsx`.

- [ ] **Step 1: Write the failing tests**

Add to `src/components/modals/DeleteModal.test.jsx`, inside the existing `describe("DeleteModal", ...)` block, after the "renders a plain caption string..." test:

```jsx
  it("renders an optional warning line below the confirm message when provided", () => {
    renderModal({
      visible: true,
      confirm: () => {},
      cancel: () => {},
      caption: "3 dokončených položiek",
      warning: "Nekatalogizované položky budú vymazané.",
    });

    expect(
      screen.getByText("Nekatalogizované položky budú vymazané."),
    ).toBeInTheDocument();
  });

  it("renders no warning line when the warning prop is omitted", () => {
    renderModal({
      visible: true,
      confirm: () => {},
      cancel: () => {},
      listDeleting: "Nákup",
    });

    expect(screen.queryByText(/Nekatalogizované/)).not.toBeInTheDocument();
  });
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/components/modals/DeleteModal.test.jsx`
Expected: FAIL — the first new test can't find "Nekatalogizované položky budú vymazané." (nothing renders a `warning` prop yet)

- [ ] **Step 3: Implement the `warning` prop**

In `src/components/modals/DeleteModal.jsx`, add `warning` to the destructured props and render it conditionally after the existing `<Message>`:

```jsx
function DeleteModal({
  visible,
  confirm,
  cancel,
  listDeleting,
  listItemDeleting,
  caption,
  warning,
}) {
  const { t } = useTranslation();

  if (!visible) return null;

  let resolvedCaption = caption || "";
  if (listItemDeleting) resolvedCaption = listItemDeleting.listItemText;
  if (listDeleting) resolvedCaption = listDeleting;

  return (
    <Modal onClose={cancel}>
      <Title>{t("deleteModal.title")}</Title>
      <Message>
        <Trans i18nKey="deleteModal.confirm" values={{ name: resolvedCaption }}>
          Naozaj chcete zmazať <strong>{{ name: resolvedCaption }}</strong>?
        </Trans>
      </Message>
      {warning && <Message>{warning}</Message>}
      <ButtonRow>
        <Button visible btnType="ghost" clicked={cancel}>
          {t("common.cancel")}
        </Button>
        <Button visible btnType="warning" clicked={confirm}>
          {t("deleteModal.delete")}
        </Button>
      </ButtonRow>
    </Modal>
  );
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/components/modals/DeleteModal.test.jsx`
Expected: PASS (all tests, including the two new ones)

- [ ] **Step 5: Commit**

```bash
git add src/components/modals/DeleteModal.jsx src/components/modals/DeleteModal.test.jsx
git commit -m "feat: add optional warning line to DeleteModal"
```

---

### Task 2: Clear-done button and modal in `ListOfItems.jsx`

**Files:**
- Modify: `src/components/lists/ListOfItems.jsx`
- Modify: `src/locales/sk.json`
- Modify: `src/locales/en.json`
- Test: `src/components/lists/ListOfItems.test.jsx`

**Interfaces:**
- Consumes: `DeleteModal`'s `warning` prop from Task 1.
- Produces: `ListOfItems` accepts five new props consumed by Task 3's `ListDetailsPage.jsx`:
  - `onClearDone: (ids: string[]) => void` — called with the array of deletable done-item ids when the clear-done button is clicked.
  - `isClearDoneModalVisible: boolean`
  - `clearDoneCount: number`
  - `confirmClearDone: () => void`
  - `cancelClearDone: () => void`

- [ ] **Step 1: Add the i18n keys**

`src/locales/sk.json`, at the end of the `item.*` block (after `"item.expandAllCategories"`):

```json
  "item.clearDone": "Vymazať dokončené položky",
  "item.clearDoneCaption": "{{count}} dokončených položiek",
  "item.clearDoneWarning": "Nekatalogizované položky budú vymazané bez ponuky na uloženie do katalógu. Ak na tom záleží, zmažte ich jednotlivo.",
```

`src/locales/en.json`, at the same position:

```json
  "item.clearDone": "Clear done items",
  "item.clearDoneCaption": "{{count}} done items",
  "item.clearDoneWarning": "Uncatalogued items will be deleted without the usual catalog-save prompt. If that matters, delete them individually instead.",
```

- [ ] **Step 2: Write the failing tests**

Add to `src/components/lists/ListOfItems.test.jsx`, as a new `describe` block after `describe("ListOfItems done section", ...)`:

```jsx
describe("ListOfItems clear-done button", () => {
  const CATEGORIES = [
    { id: "cat-1", name: "Mliečne", createdBy: "test-uid", isSystem: false },
  ];

  it("renders the clear-done button when at least one done item is deletable by the current user", () => {
    const listItems = {
      item1: { listItemText: "Mlieko", listItemDone: true, createdBy: "owner-uid" },
    };

    renderListOfItems({
      listItems,
      currentUserId: "owner-uid",
      isListOwner: true,
    });

    expect(
      screen.getByRole("button", { name: "Vymazať dokončené položky" }),
    ).toBeInTheDocument();
  });

  it("hides the clear-done button when the done section has no items deletable by the current user", () => {
    const listItems = {
      item1: {
        listItemText: "Mlieko",
        listItemDone: true,
        createdBy: "someone-else-uid",
      },
    };

    renderListOfItems({
      listItems,
      currentUserId: "member-uid",
      isListOwner: false,
    });

    expect(
      screen.queryByRole("button", { name: "Vymazať dokončené položky" }),
    ).not.toBeInTheDocument();
  });

  it("hides the clear-done button when there are no done items at all", () => {
    const listItems = { item1: { listItemText: "Chlieb", listItemDone: false } };

    renderListOfItems({
      listItems,
      currentUserId: "owner-uid",
      isListOwner: true,
    });

    expect(
      screen.queryByRole("button", { name: "Vymazať dokončené položky" }),
    ).not.toBeInTheDocument();
  });

  it("hides the clear-done button when the done section is collapsed", async () => {
    const listItems = {
      item1: {
        listItemText: "Mlieko",
        listItemDone: true,
        createdBy: "owner-uid",
        categoryId: "cat-1",
      },
    };

    renderListOfItems({
      listItems,
      categories: CATEGORIES,
      currentUserId: "owner-uid",
      isListOwner: true,
    });

    await userEvent.click(screen.getByText("Hotové (1)"));

    expect(
      screen.queryByRole("button", { name: "Vymazať dokončené položky" }),
    ).not.toBeInTheDocument();
  });

  it("calls onClearDone with exactly the deletable subset, not the full done set, when a non-owner has done items created by others", async () => {
    const onClearDone = vi.fn();
    const listItems = {
      item1: {
        listItemText: "Mlieko",
        listItemDone: true,
        createdBy: "member-uid",
      },
      item2: {
        listItemText: "Chlieb",
        listItemDone: true,
        createdBy: "someone-else-uid",
      },
    };

    renderListOfItems({
      listItems,
      currentUserId: "member-uid",
      isListOwner: false,
      onClearDone,
    });

    await userEvent.click(
      screen.getByRole("button", { name: "Vymazať dokončené položky" }),
    );

    expect(onClearDone).toHaveBeenCalledWith(["item1"]);
  });
});
```

- [ ] **Step 3: Run tests to verify they fail**

Run: `npx vitest run src/components/lists/ListOfItems.test.jsx`
Expected: FAIL — the new tests in "ListOfItems clear-done button" can't find a button named "Vymazať dokončené položky" (it doesn't exist yet)

- [ ] **Step 4: Implement the button and modal**

In `src/components/lists/ListOfItems.jsx`:

Add `DeleteIcon` to the icon import:

```jsx
import {
  AddIcon,
  CatalogIcon,
  ChevronIcon,
  CollapseAllIcon,
  DeleteIcon,
} from "../ui/icons";
```

Add the five new props to the function signature (after `onOpenNotes`):

```jsx
  onOpenNotes,
  onClearDone,
  isClearDoneModalVisible,
  clearDoneCount,
  confirmClearDone,
  cancelClearDone,
}) {
```

Inside `getContentComponents`, right after the `activeItems`/`doneItems` destructuring (after the `reduce` call, before `const uncategorizedLabel = ...`), compute the deletable subset once:

```jsx
      const deletableDoneIds = Object.entries(doneItems)
        .filter(([, item]) => isListOwner || item.createdBy === currentUserId)
        .map(([id]) => id);
```

Change `renderSectionBanner` to accept and use a new `deletableIds` parameter, adding the clear-done button next to the existing collapse-all button (both gated by `openSections[sectionKey]`, so the clear-done button also hides when the section is collapsed):

```jsx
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

Update both call sites to pass `deletableIds`:

```jsx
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
```

Add a second `DeleteModal` instance right after the existing one (which stays dedicated to single-item delete):

```jsx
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
            caption={t("item.clearDoneCaption", { count: clearDoneCount })}
            warning={t("item.clearDoneWarning")}
          />
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx vitest run src/components/lists/ListOfItems.test.jsx`
Expected: PASS (all tests, including the five new ones)

- [ ] **Step 6: Run the full unit suite and lint**

Run: `npm test && npm run lint`
Expected: PASS — confirms the `renderSectionBanner` signature change didn't break anything else and no new lint errors (unused vars, prop ordering, etc.)

- [ ] **Step 7: Commit**

```bash
git add src/components/lists/ListOfItems.jsx src/components/lists/ListOfItems.test.jsx src/locales/sk.json src/locales/en.json
git commit -m "feat: add clear-done button to the done items section banner"
```

---

### Task 3: Wire state and deletion flow in `ListDetailsPage.jsx`

**Files:**
- Modify: `src/pages/ListDetailsPage.jsx`
- Modify: `src/locales/sk.json`
- Modify: `src/locales/en.json`
- Test: `src/pages/ListDetailsPage.test.jsx`

**Interfaces:**
- Consumes: `ListOfItems`'s five new props from Task 2; `useLists()`'s existing `deleteItem(id)` and `setLocalError`/`t` already in scope in this file.
- Produces: nothing consumed by a later task — this completes the feature's data flow.

- [ ] **Step 1: Add the i18n key**

`src/locales/sk.json`, at the end of the `item.*` block (after `"item.clearDoneWarning"`):

```json
  "item.clearDonePartialFailure": "{{succeeded}} z {{total}} položiek vymazaných, zvyšné zlyhali.",
```

`src/locales/en.json`, at the same position:

```json
  "item.clearDonePartialFailure": "{{succeeded}} of {{total}} items deleted, the rest failed.",
```

- [ ] **Step 2: Write the failing tests**

Add to `src/pages/ListDetailsPage.test.jsx`, as a new `describe` block after `describe("ListDetailsPage catalog prompt on mark-done and delete", ...)` (i.e. right before `describe("ListDetailsPage item reassignment", ...)`):

```jsx
describe("ListDetailsPage clear done items", () => {
  const LIST = {
    listName: "Nákup",
    ownerId: "user-1",
    listSlug: "nakup",
    members: ["user-1"],
  };

  function setup(items, deleteItemImpl, catalogOverrides = {}) {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: LIST },
      items,
      findListBySlug: findListBySlugFor({ list1: LIST }),
      deleteItem: deleteItemImpl,
    });
    useCatalog.mockReturnValue({ ...baseCatalog, ...catalogOverrides });
    renderAt("/list-editor/user-1/nakup");
  }

  async function clearDone() {
    await userEvent.click(
      screen.getByRole("button", { name: "Vymazať dokončené položky" }),
    );
    await userEvent.click(screen.getByText("Zmazať", { exact: true }));
  }

  it("calls deleteItem once per deletable done item via Promise.allSettled", async () => {
    const deleteItem = vi.fn().mockResolvedValue(undefined);
    setup(
      {
        item1: {
          listItemText: "Mlieko",
          listItemDone: true,
          createdBy: "user-1",
        },
        item2: {
          listItemText: "Chlieb",
          listItemDone: true,
          createdBy: "user-1",
        },
      },
      deleteItem,
    );

    await clearDone();

    expect(deleteItem).toHaveBeenCalledTimes(2);
    expect(deleteItem).toHaveBeenCalledWith("item1");
    expect(deleteItem).toHaveBeenCalledWith("item2");
  });

  it("sets the partial-failure error with the succeeded/total counts when some deletes fail", async () => {
    const deleteItem = vi.fn((id) =>
      id === "item2" ? Promise.reject(new Error("nope")) : Promise.resolve(),
    );
    setup(
      {
        item1: {
          listItemText: "Mlieko",
          listItemDone: true,
          createdBy: "user-1",
        },
        item2: {
          listItemText: "Chlieb",
          listItemDone: true,
          createdBy: "user-1",
        },
      },
      deleteItem,
    );

    await clearDone();

    expect(
      await screen.findByText("Chyba: 1 z 2 položiek vymazaných, zvyšné zlyhali."),
    ).toBeInTheDocument();
  });

  it("does not open the catalog-save prompt for any deleted item, regardless of catalog status", async () => {
    const deleteItem = vi.fn().mockResolvedValue(undefined);
    setup(
      {
        item1: {
          listItemText: "Mlieko",
          listItemDone: true,
          createdBy: "user-1",
          categoryId: undefined,
        },
      },
      deleteItem,
      { isInCatalog: () => false },
    );

    await clearDone();

    expect(screen.queryByPlaceholderText("Kategória")).not.toBeInTheDocument();
    expect(screen.queryByText(/do katalógu\?/)).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 3: Run tests to verify they fail**

Run: `npx vitest run src/pages/ListDetailsPage.test.jsx`
Expected: FAIL — no button named "Vymazať dokončené položky" exists yet (the prop isn't wired up), so `clearDone()` throws

- [ ] **Step 4: Implement the state and handlers**

In `src/pages/ListDetailsPage.jsx`, add the new state variable after `const [isCatalogManageVisible, setIsCatalogManageVisible] = useState(false);`:

```jsx
  const [clearingDoneIds, setClearingDoneIds] = useState(null);
```

Add the three handlers after `const listItemDeleteCanceledHandler = () => setDeletingItemId(null);` (before `const isCataloguedInCategory = ...`):

```jsx
  const clearDoneClickHandler = (ids) => setClearingDoneIds(ids);

  const confirmClearDoneHandler = async () => {
    const ids = clearingDoneIds;
    const results = await Promise.allSettled(ids.map((id) => deleteItem(id)));
    const failedCount = results.filter((r) => r.status === "rejected").length;
    if (failedCount > 0) {
      setLocalError(
        t("item.clearDonePartialFailure", {
          succeeded: ids.length - failedCount,
          total: ids.length,
        }),
      );
    }
    setClearingDoneIds(null);
  };

  const cancelClearDoneHandler = () => setClearingDoneIds(null);
```

Pass the new props to `<ListOfItems ... />` (after `onOpenNotes={openNotes}`):

```jsx
        onOpenNotes={openNotes}
        onClearDone={clearDoneClickHandler}
        isClearDoneModalVisible={!!clearingDoneIds}
        clearDoneCount={clearingDoneIds?.length}
        confirmClearDone={confirmClearDoneHandler}
        cancelClearDone={cancelClearDoneHandler}
      />
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx vitest run src/pages/ListDetailsPage.test.jsx`
Expected: PASS (all tests, including the three new ones)

- [ ] **Step 6: Run the full unit suite and lint**

Run: `npm test && npm run lint`
Expected: PASS

- [ ] **Step 7: Commit**

```bash
git add src/pages/ListDetailsPage.jsx src/pages/ListDetailsPage.test.jsx src/locales/sk.json src/locales/en.json
git commit -m "feat: wire clear-done deletion flow into ListDetailsPage"
```

---

### Task 4: End-to-end scenario, manual verification, and version bump

**Files:**
- Create: `e2e/clear-done-items.spec.js`
- Modify: `package.json`

**Interfaces:**
- Consumes: the fully wired feature from Tasks 1–3, exercised against `npm run dev:mock`'s seeded data — the "Nákup" list (Alice's, `alice@example.com` / `Alice1234`), which already has "Mlieko" done and "Chlieb"/"Vajcia" active, all owned by Alice.
- Produces: nothing (terminal task).

- [ ] **Step 1: Write the e2e scenario**

Create `e2e/clear-done-items.spec.js`:

```js
import { test, expect } from "@playwright/test";
import { ALICE, login } from "./helpers.js";

test.describe("clear done items", () => {
  test("clears every deletable done item and skips the catalog-save prompt", async ({
    page,
  }) => {
    await login(page, ALICE);
    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    const chliebRow = page.locator("text=Chlieb").locator("xpath=../..");
    await chliebRow
      .getByRole("checkbox", { name: "mark list item as done" })
      .click();
    await page.getByRole("button", { name: "Preskočiť" }).click();

    const vajciaRow = page.locator("text=Vajcia").locator("xpath=../..");
    await vajciaRow
      .getByRole("checkbox", { name: "mark list item as done" })
      .click();
    await page.getByRole("button", { name: "Preskočiť" }).click();

    await page
      .getByRole("button", { name: "Vymazať dokončené položky" })
      .click();

    const confirmDialog = page.getByText(/Naozaj chcete zmazať/);
    await expect(confirmDialog).toBeVisible();
    await expect(
      page.getByText(/Nekatalogizované položky budú vymazané/),
    ).toBeVisible();

    await page.getByRole("button", { name: "Zmazať", exact: true }).click();

    await expect(page.getByText("Chlieb", { exact: true })).toHaveCount(0);
    await expect(page.getByText("Vajcia", { exact: true })).toHaveCount(0);
    await expect(page.getByText("Mlieko", { exact: true })).toHaveCount(0);
    await expect(page.getByPlaceholder("Kategória")).toHaveCount(0);
    await expect(page.getByText(/do katalógu\?/)).toHaveCount(0);
  });
});
```

- [ ] **Step 2: Run the e2e scenario**

Run: `npm run test:e2e -- clear-done-items`
Expected: PASS — `Chlieb`, `Vajcia`, and `Mlieko` (the three done items, all deletable since Alice owns the list) are gone, and neither the assign-category modal (`Kategória` placeholder) nor the save-to-catalog prompt (`do katalógu?`) ever appeared.

- [ ] **Step 3: Run the full test suite one more time**

Run: `npm test && npm run lint && npm run build`
Expected: all PASS — confirms nothing in the whole feature regressed anything else, and the production build still compiles.

- [ ] **Step 4: Bump the version**

In `package.json`, bump the `"version"` field by one patch level (e.g. `"0.22.46"` → `"0.22.47"` — check the current value first, since other branches may have bumped it since this plan was written):

```json
  "version": "0.22.47",
```

- [ ] **Step 5: Commit**

```bash
git add e2e/clear-done-items.spec.js package.json
git commit -m "test: add e2e coverage for clearing done items; bump version"
```

---

## Self-Review Notes

- **Spec coverage:** permission-filtered button visibility (Task 2), entry point + `deletableIds` threading (Task 2), state ownership mirroring single-item delete (Task 3), confirm message + `warning` prop (Tasks 1–2), deletion flow with `Promise.allSettled` and no catalog prompt (Task 3), error handling via existing `error` banner (Task 3), all four new i18n keys with sk/en parity (Tasks 2–3), unit tests for all four listed files (Tasks 1–3), e2e scenario (Task 4), version bump (Task 4). No gaps found against the spec's Design/Testing/Rollout sections.
- **Placeholder scan:** none — every step has concrete code or an exact shell command.
- **Type/signature consistency:** `onClearDone(ids)` (Task 2's button handler → Task 3's `clearDoneClickHandler`), `confirmClearDone`/`cancelClearDone` (no-arg, Task 2 → Task 3), `isClearDoneModalVisible`/`clearDoneCount` (Task 2 reads them, Task 3 computes them from `clearingDoneIds`) all match by name across the task boundary.
