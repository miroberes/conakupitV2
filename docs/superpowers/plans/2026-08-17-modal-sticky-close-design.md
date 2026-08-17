# Always-visible modal close affordance Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the close affordance always visible on every modal — a persistent X icon button built into `Modal.jsx`, plus a sticky (non-scrolling) footer for the 8 modals whose trailing content is a button row, so users never have to scroll past a growing list just to dismiss a modal.

**Architecture:** `Modal.jsx` gains an absolutely-positioned `CloseButtonWrapper` (holding an `IconButton` wired to the existing `onClose` prop) as the first child of `ModalInner`, outside the `flex:1; overflow-y:auto` `ModalContent` region — so it never scrolls away. It also gains an optional `footer` prop rendered as a `flex-shrink:0` `ModalFooter` sibling of `ModalContent`; ordinary flexbox column layout keeps it pinned below the scrolling content with no `position: sticky` needed. 8 modals then migrate their existing trailing button row from `children` into that `footer` prop.

**Tech Stack:** React 18, styled-components (tokens from `src/theme.js`), react-i18next, Vitest + @testing-library/react + @testing-library/user-event for tests.

## Global Constraints

- No new i18n keys — the X button's `altName` reuses the existing `common.close` key ("Zatvoriť"), same as every modal's current Close button.
- Styling values come from `props.theme` (`src/theme.js`) — never hardcode colors/radii.
- This codebase does not use `prop-types` on function components (confirmed: only `ErrorBoundary.jsx` uses it) — do not add PropTypes to any touched file.
- Every PR bumps the `version` field in `package.json` by one patch version — do this in the same PR, as the final task, after pulling `main` fresh to avoid colliding with another in-flight bump.
- `ListDetailsPage`'s item add/edit modal and `ListModal.jsx` are explicitly **out of scope** — do not touch `ListEditorForm` or `ListModal.jsx`.
- Test files are colocated as `ComponentName.test.jsx` next to the component, using `render`/`screen` from `@testing-library/react`, `userEvent` from `@testing-library/user-event`, wrapped in `<ThemeProvider theme={theme}>`, importing `"../../i18n"` once at the top for real Slovak translations.

---

## File Structure

- Modify `src/components/ui/icons.jsx` — add `CloseIcon` (new export, same file, no new file).
- Modify `src/components/ui/Modal.jsx` — add the always-visible X button and the optional `footer` prop.
- Create `src/components/ui/Modal.test.jsx` — first unit test coverage for `Modal.jsx` (none exists today).
- Modify `src/components/modals/DeleteModal.jsx` + `DeleteModal.test.jsx`
- Modify `src/components/modals/DeleteListWarningModal.jsx` + `DeleteListWarningModal.test.jsx`
- Modify `src/components/modals/ShareListModal.jsx` + `ShareListModal.test.jsx`
- Modify `src/components/modals/AssignItemCategoryModal.jsx` + `AssignItemCategoryModal.test.jsx`
- Modify `src/components/modals/SaveItemToCatalogModal.jsx`; create `SaveItemToCatalogModal.test.jsx` (none exists today)
- Modify `src/components/modals/CatalogPickerModal.jsx` + `CatalogPickerModal.test.jsx`
- Modify `src/components/modals/CatalogManageModal.jsx` + `CatalogManageModal.test.jsx`
- Modify `src/components/modals/NotesModal.jsx` + `NotesModal.test.jsx`
- Modify `package.json` — version bump (last task).

---

### Task 1: `Modal.jsx` — always-visible X button + optional sticky footer

**Files:**
- Modify: `src/components/ui/icons.jsx` (append `CloseIcon` export)
- Modify: `src/components/ui/Modal.jsx:1-49` (full rewrite)
- Test: `src/components/ui/Modal.test.jsx` (new)

**Interfaces:**
- Consumes: `IconButton({ clicked, icon, altName })` from `./IconButton` (existing); `useTranslation()` from `react-i18next` (existing pattern used throughout `src/components/modals/*`).
- Produces: `Modal({ onClose, wide, footer, children })` — `footer` is a new optional `ReactNode` prop. Every existing caller (`<Modal onClose={...}>...</Modal>`) keeps working unchanged since `footer` defaults to absent.

- [ ] **Step 1: Add `CloseIcon` to `icons.jsx`**

Append to `src/components/ui/icons.jsx` (after the last export, `SearchIcon`):

```jsx
export function CloseIcon(props) {
  return (
    <svg {...base} {...props}>
      <path
        d="M5 5l10 10M15 5L5 15"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}
```

- [ ] **Step 2: Write the failing test for `Modal.jsx`**

Create `src/components/ui/Modal.test.jsx`:

```jsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../../i18n";
import theme from "../../theme";
import Modal from "./Modal";

function renderModal(props = {}) {
  const onClose = vi.fn();
  const { container } = render(
    <ThemeProvider theme={theme}>
      <Modal onClose={onClose} {...props}>
        <p>obsah</p>
      </Modal>
    </ThemeProvider>,
  );
  return { onClose, container };
}

describe("Modal", () => {
  it("renders an always-visible close (X) button labeled Zatvoriť", () => {
    renderModal();
    expect(
      screen.getByRole("button", { name: "Zatvoriť" }),
    ).toBeInTheDocument();
  });

  it("calls onClose when the X button is clicked", async () => {
    const { onClose } = renderModal();
    await userEvent.click(screen.getByRole("button", { name: "Zatvoriť" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("renders footer content after the modal content when footer is provided", () => {
    const { container } = renderModal({ footer: <span>päta</span> });
    const contentIndex = container.innerHTML.indexOf("obsah");
    const footerIndex = container.innerHTML.indexOf("päta");
    expect(contentIndex).toBeGreaterThan(-1);
    expect(footerIndex).toBeGreaterThan(contentIndex);
  });

  it("renders no extra footer region when the footer prop is omitted", () => {
    const { container } = renderModal();
    expect(container.querySelectorAll("button")).toHaveLength(1);
  });

  it("renders the X button regardless of whether footer is provided", () => {
    renderModal({ footer: <span>päta</span> });
    expect(
      screen.getByRole("button", { name: "Zatvoriť" }),
    ).toBeInTheDocument();
  });
});
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `npx vitest run src/components/ui/Modal.test.jsx`
Expected: FAIL — `Modal.jsx` doesn't export a component with an X button or `footer` support yet (import of `Modal` still resolves, but `getByRole("button", { name: "Zatvoriť" })` finds nothing).

- [ ] **Step 4: Rewrite `Modal.jsx`**

Replace the full contents of `src/components/ui/Modal.jsx`:

```jsx
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import IconButton from "./IconButton";
import { CloseIcon } from "./icons";

const Overlay = styled.div`
  position: fixed;
  inset: 0;
  z-index: 2000;
  background-color: rgba(20, 19, 18, 0.4);
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding: 4vh 16px;
  overflow-y: auto;
`;

const ModalInner = styled.div`
  width: 100%;
  max-width: ${(props) => (props.$wide ? "600px" : "440px")};
  max-height: 85vh;
  display: flex;
  flex-direction: column;
  position: relative;
  background: ${(props) => props.theme.colors.surface};
  border: 1px solid ${(props) => props.theme.colors.border};
  border-radius: ${(props) => props.theme.radius.lg};
  box-shadow: ${(props) => props.theme.shadow};
  overflow: hidden;
`;

const CloseButtonWrapper = styled.div`
  position: absolute;
  top: 8px;
  right: 8px;
  z-index: 1;
`;

const ModalContent = styled.div`
  flex: 1;
  overflow-y: auto;
  padding: 20px 52px 20px 20px;
`;

const ModalFooter = styled.div`
  flex-shrink: 0;
  border-top: 1px solid ${(props) => props.theme.colors.border};
  background: ${(props) => props.theme.colors.surface};
  padding: 12px 20px 20px;
`;

function Modal({ onClose, wide, footer, children }) {
  const { t } = useTranslation();

  return (
    <Overlay onClick={onClose}>
      <ModalInner
        $wide={wide}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <CloseButtonWrapper>
          <IconButton icon={CloseIcon} altName={t("common.close")} clicked={onClose} />
        </CloseButtonWrapper>
        <ModalContent>{children}</ModalContent>
        {footer && <ModalFooter>{footer}</ModalFooter>}
      </ModalInner>
    </Overlay>
  );
}

export default Modal;
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `npx vitest run src/components/ui/Modal.test.jsx`
Expected: PASS (5/5)

- [ ] **Step 6: Run the full unit suite to check for regressions across every modal**

Run: `npm test`
Expected: PASS — every existing modal test still passes, since they all pass `onClose`/`cancel`/`onSkip`/`handleSkip` to `<Modal>` already, and the new X button reuses that same handler. `ModalContent`'s new right padding and the absolutely-positioned X button are layout-only and don't change any queried text/role.

- [ ] **Step 7: Lint**

Run: `npm run lint`
Expected: no new errors from `icons.jsx` or `Modal.jsx`.

- [ ] **Step 8: Commit**

```bash
git add src/components/ui/icons.jsx src/components/ui/Modal.jsx src/components/ui/Modal.test.jsx
git commit -m "feat: always-visible X close button + optional sticky footer on Modal"
```

---

### Task 2: Migrate `DeleteModal.jsx` to the sticky footer

**Files:**
- Modify: `src/components/modals/DeleteModal.jsx:19-61`
- Test: `src/components/modals/DeleteModal.test.jsx`

**Interfaces:**
- Consumes: `Modal({ onClose, footer, children })` from Task 1.
- No change to `DeleteModal`'s own props (`visible, confirm, cancel, listDeleting, listItemDeleting, caption, countLabel, warning`).

- [ ] **Step 1: Write the failing test**

Add to `src/components/modals/DeleteModal.test.jsx`, inside the existing `describe("DeleteModal", ...)` block (after the last `it`):

```jsx
  it("calls cancel when the new X button is clicked", async () => {
    const confirm = vi.fn();
    const cancel = vi.fn();
    renderModal({
      visible: true,
      confirm,
      cancel,
      listDeleting: "Nákup",
    });

    await userEvent.click(screen.getByRole("button", { name: "Zatvoriť" }));
    expect(cancel).toHaveBeenCalledTimes(1);
  });
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run src/components/modals/DeleteModal.test.jsx`
Expected: FAIL — no button named "Zatvoriť" exists yet (the Cancel/Delete buttons are "Zrušiť"/"Zmazať"; the X button doesn't reach `DeleteModal` until `Modal.jsx` renders it, which it already does after Task 1 — this test currently fails only if Task 1 isn't merged yet. Since Task 1 precedes this task, expect this to actually PASS immediately after Step 1. Run it anyway to confirm `cancel` (not some other handler) is what's wired.)

- [ ] **Step 3: Move the button row into the `footer` prop**

Replace lines 43-62 of `src/components/modals/DeleteModal.jsx`:

```jsx
  return (
    <Modal
      onClose={cancel}
      footer={
        <ButtonRow>
          <Button visible btnType="ghost" clicked={cancel}>
            {t("common.cancel")}
          </Button>
          <Button visible btnType="warning" clicked={confirm}>
            {t("deleteModal.delete")}
          </Button>
        </ButtonRow>
      }
    >
      <Title>{t("deleteModal.title")}</Title>
      <Message>
        <Trans i18nKey="deleteModal.confirm" values={{ name: resolvedCaption }}>
          Naozaj chcete zmazať <strong>{{ name: resolvedCaption }}</strong>?
        </Trans>
      </Message>
      {countLabel && <Message>{countLabel}</Message>}
      {warning && <Message>{warning}</Message>}
    </Modal>
  );
}
```

(`ButtonRow`'s styled definition at lines 19-23 has no `margin-top` to remove — leave it as-is.)

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/components/modals/DeleteModal.test.jsx`
Expected: PASS (all, including the new one)

- [ ] **Step 5: Commit**

```bash
git add src/components/modals/DeleteModal.jsx src/components/modals/DeleteModal.test.jsx
git commit -m "feat: sticky footer for DeleteModal"
```

---

### Task 3: Migrate `DeleteListWarningModal.jsx` to the sticky footer

**Files:**
- Modify: `src/components/modals/DeleteListWarningModal.jsx:39-60`
- Test: `src/components/modals/DeleteListWarningModal.test.jsx`

- [ ] **Step 1: Write the failing test**

Add to `src/components/modals/DeleteListWarningModal.test.jsx`, inside `describe("DeleteListWarningModal", ...)`:

```jsx
  it("calls cancel when the new X button is clicked", async () => {
    const cancel = vi.fn();
    renderModal({ ...baseProps, cancel });

    await userEvent.click(screen.getByRole("button", { name: "Zatvoriť" }));
    expect(cancel).toHaveBeenCalledTimes(1);
  });
```

- [ ] **Step 2: Run it**

Run: `npx vitest run src/components/modals/DeleteListWarningModal.test.jsx`
Expected: PASS (Task 1's `Modal.jsx` already wires the X button to `cancel` via `onClose={cancel}`; this step just confirms it).

- [ ] **Step 3: Move the button row into the `footer` prop**

Replace lines 39-59 of `src/components/modals/DeleteListWarningModal.jsx`:

```jsx
  return (
    <Modal
      onClose={cancel}
      footer={
        <ButtonRow>
          <Button visible btnType="ghost" clicked={cancel}>
            {t("common.cancel")}
          </Button>
          <Button visible clicked={onContinue}>
            {t("deleteListWarning.continue")}
          </Button>
        </ButtonRow>
      }
    >
      <Title>{t("deleteListWarning.title")}</Title>
      <Message>
        {t("deleteListWarning.body", {
          name: listName,
          count: itemCount,
          done: doneCount,
          undone: undoneCount,
        })}
      </Message>
    </Modal>
  );
}
```

(`ButtonRow`'s styled definition at lines 20-24 has no `margin-top` — leave it as-is.)

- [ ] **Step 4: Run the tests**

Run: `npx vitest run src/components/modals/DeleteListWarningModal.test.jsx`
Expected: PASS (all)

- [ ] **Step 5: Commit**

```bash
git add src/components/modals/DeleteListWarningModal.jsx src/components/modals/DeleteListWarningModal.test.jsx
git commit -m "feat: sticky footer for DeleteListWarningModal"
```

---

### Task 4: Migrate `ShareListModal.jsx` to the sticky footer

**Files:**
- Modify: `src/components/modals/ShareListModal.jsx:67-144`
- Test: `src/components/modals/ShareListModal.test.jsx`

- [ ] **Step 1: Write the failing test**

Add to `src/components/modals/ShareListModal.test.jsx` as a new `describe` block (after the existing one):

```jsx
describe("ShareListModal close affordance", () => {
  it("calls onClose when the new X button is clicked (distinct from the footer Close button)", async () => {
    const { onClose } = renderModal();

    const closeButtons = screen.getAllByRole("button", { name: "Zatvoriť" });
    expect(closeButtons).toHaveLength(2);

    await userEvent.click(closeButtons[0]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run src/components/modals/ShareListModal.test.jsx`
Expected: FAIL on the `toHaveLength(2)` assertion — today there's only 1 "Zatvoriť" button (the footer one); the X button exists too after Task 1, so this should actually already be 2. Run it to confirm both are present and `closeButtons[0]` (DOM-first, i.e. the X button in `CloseButtonWrapper`) triggers `onClose`.

- [ ] **Step 3: Remove `CloseRow`'s own top margin and move it into the `footer` prop**

Replace line 67-71 (the `CloseRow` styled definition):

```jsx
const CloseRow = styled.div`
  display: flex;
  justify-content: flex-end;
`;
```

Then replace lines 105-144 (the `return` statement):

```jsx
  return (
    <Modal
      onClose={onClose}
      footer={
        <CloseRow>
          <Button visible btnType="ghost" clicked={onClose}>
            {t("common.close")}
          </Button>
        </CloseRow>
      }
    >
      <Title>{t("list.share")}</Title>

      <Field>
        <Input
          type="email"
          placeholder={t("common.emailPlaceholder")}
          value={email}
          inputChanged={(e) => setEmail(e.target.value)}
        />
        {localError && <ErrorText>{localError}</ErrorText>}
        <Button visible clicked={handleShare} disabled={submitting}>
          {t("share.invite")}
        </Button>
      </Field>

      {memberUids.length > 0 && (
        <MembersList>
          <MembersHeading>{t("share.sharedWith")}</MembersHeading>
          {memberUids.map((uid) => (
            <MemberRow key={uid}>
              <MemberNickname>{nicknames[uid] ?? "…"}</MemberNickname>
              {uid !== ownerId && (
                <RemoveBtn onClick={() => onRemoveShare(listId, uid)}>
                  {t("share.remove")}
                </RemoveBtn>
              )}
            </MemberRow>
          ))}
        </MembersList>
      )}
    </Modal>
  );
}
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run src/components/modals/ShareListModal.test.jsx`
Expected: PASS (all)

- [ ] **Step 5: Commit**

```bash
git add src/components/modals/ShareListModal.jsx src/components/modals/ShareListModal.test.jsx
git commit -m "feat: sticky footer for ShareListModal"
```

---

### Task 5: Migrate `AssignItemCategoryModal.jsx` to the sticky footer

**Files:**
- Modify: `src/components/modals/AssignItemCategoryModal.jsx:35-138`
- Test: `src/components/modals/AssignItemCategoryModal.test.jsx`

- [ ] **Step 1: Write the failing test**

Add to `src/components/modals/AssignItemCategoryModal.test.jsx`, inside `describe("AssignItemCategoryModal", ...)`:

```jsx
  it("calls onSkip when the new X button is clicked", async () => {
    const onSkip = vi.fn();
    renderModal({ onSkip });

    await userEvent.click(screen.getByRole("button", { name: "Zatvoriť" }));
    expect(onSkip).toHaveBeenCalledTimes(1);
  });
```

- [ ] **Step 2: Run it**

Run: `npx vitest run src/components/modals/AssignItemCategoryModal.test.jsx`
Expected: PASS (the X button already calls `handleSkip`, which calls `onSkip`, via `Modal`'s `onClose={handleSkip}` from Task 1).

- [ ] **Step 3: Remove `ButtonRow`'s top margin and move it into the `footer` prop**

Replace lines 35-40 (the `ButtonRow` styled definition):

```jsx
const ButtonRow = styled.div`
  display: flex;
  justify-content: flex-end;
  gap: 8px;
`;
```

Then replace lines 98-137 (the `return` statement):

```jsx
  return (
    <Modal
      onClose={handleSkip}
      footer={
        <ButtonRow>
          <Button visible btnType="ghost" clicked={handleSkip}>
            {t("catalog.skip")}
          </Button>
          <Button
            visible
            clicked={handleConfirm}
            disabled={submitting || !trimmedCategory}
          >
            {t("catalog.save")}
          </Button>
        </ButtonRow>
      }
    >
      <Title>{t("catalog.assignModalTitle")}</Title>
      <Message>
        <Trans i18nKey="catalog.assignModalPrompt" values={{ itemText }}>
          Priradiť <strong>{{ itemText }}</strong> do kategórie:
        </Trans>
      </Message>
      <Field>
        {submitting ? (
          <Spinner />
        ) : (
          <CategoryNameField
            value={category}
            onChange={setCategory}
            categories={categories}
            onSelect={handleCategorySelect}
            placeholder={t("catalog.categoryPlaceholder")}
          />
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
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run src/components/modals/AssignItemCategoryModal.test.jsx`
Expected: PASS (all)

- [ ] **Step 5: Commit**

```bash
git add src/components/modals/AssignItemCategoryModal.jsx src/components/modals/AssignItemCategoryModal.test.jsx
git commit -m "feat: sticky footer for AssignItemCategoryModal"
```

---

### Task 6: Migrate `SaveItemToCatalogModal.jsx` to the sticky footer (new test file)

**Files:**
- Modify: `src/components/modals/SaveItemToCatalogModal.jsx:27-94`
- Test: `src/components/modals/SaveItemToCatalogModal.test.jsx` (new — this modal has no existing test coverage)

**Interfaces:**
- Consumes: `Modal({ onClose, footer, children })` from Task 1.

- [ ] **Step 1: Write the failing test**

Create `src/components/modals/SaveItemToCatalogModal.test.jsx`:

```jsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../../i18n";
import theme from "../../theme";
import SaveItemToCatalogModal from "./SaveItemToCatalogModal";

function renderModal(props = {}) {
  const onSave = vi.fn();
  const onSkip = vi.fn();
  render(
    <ThemeProvider theme={theme}>
      <SaveItemToCatalogModal
        visible
        itemText="Mlieko"
        categories={["Mliečne", "Pekáreň"]}
        onSave={onSave}
        onSkip={onSkip}
        {...props}
      />
    </ThemeProvider>,
  );
  return { onSave, onSkip };
}

describe("SaveItemToCatalogModal", () => {
  it("renders nothing when not visible", () => {
    renderModal({ visible: false });
    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
  });

  it("renders the item text and both footer buttons", () => {
    renderModal();
    expect(screen.getByText("Mlieko")).toBeInTheDocument();
    expect(screen.getByText("Preskočiť")).toBeInTheDocument();
    expect(screen.getByText("Uložiť")).toBeInTheDocument();
  });

  it("calls onSkip when Preskočiť is clicked", async () => {
    const { onSkip } = renderModal();
    await userEvent.click(screen.getByText("Preskočiť"));
    expect(onSkip).toHaveBeenCalledTimes(1);
  });

  it("calls onSave with the category name when Uložiť is clicked", async () => {
    const { onSave } = renderModal({ categoryName: "Mliečne" });
    await userEvent.click(screen.getByText("Uložiť"));
    expect(onSave).toHaveBeenCalledWith("Mliečne");
  });

  it("calls onSkip when the new X button is clicked", async () => {
    const { onSkip } = renderModal();
    await userEvent.click(screen.getByRole("button", { name: "Zatvoriť" }));
    expect(onSkip).toHaveBeenCalledTimes(1);
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run src/components/modals/SaveItemToCatalogModal.test.jsx`
Expected: FAIL — `categoryName` prop is named `categoryName: initialCategoryName = ""` in the component, so the "calls onSave" test should actually pass once rendered; check output and adjust only if a prop name mismatch surfaces (it shouldn't — this mirrors the component's own destructuring). The X-button assertion is what's expected to already pass thanks to Task 1.

- [ ] **Step 3: Remove `ButtonRow`'s top margin and move it into the `footer` prop**

Replace lines 27-32 (the `ButtonRow` styled definition):

```jsx
const ButtonRow = styled.div`
  display: flex;
  justify-content: flex-end;
  gap: 8px;
`;
```

Then replace lines 60-91 (the `return` statement):

```jsx
  return (
    <Modal
      onClose={onSkip}
      footer={
        <ButtonRow>
          <Button visible btnType="ghost" clicked={onSkip}>
            {t("catalog.skip")}
          </Button>
          <Button
            visible
            clicked={() => onSave(categoryName)}
            disabled={!categoryName.trim()}
          >
            {t("catalog.save")}
          </Button>
        </ButtonRow>
      }
    >
      <Title>{t("catalog.saveModalTitle")}</Title>
      <Prompt>
        <Trans i18nKey="catalog.saveModalPrompt" values={{ itemText }}>
          Uložiť položku <strong>{{ itemText }}</strong> aj do katalógu?
        </Trans>
      </Prompt>
      <Explanation>{t("catalog.itemNotInCatalogExplanation")}</Explanation>
      <CategorySection>
        <CategoryNameField
          value={categoryName}
          onChange={setCategoryName}
          categories={categories}
          excludeCategory={initialCategoryName}
          placeholder={t("catalog.categoryPlaceholder")}
        />
      </CategorySection>
    </Modal>
  );
}
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run src/components/modals/SaveItemToCatalogModal.test.jsx`
Expected: PASS (all 5)

- [ ] **Step 5: Commit**

```bash
git add src/components/modals/SaveItemToCatalogModal.jsx src/components/modals/SaveItemToCatalogModal.test.jsx
git commit -m "feat: sticky footer for SaveItemToCatalogModal; add first unit tests for it"
```

---

### Task 7: Migrate `CatalogPickerModal.jsx` to the sticky footer

**Files:**
- Modify: `src/components/modals/CatalogPickerModal.jsx:65-211`
- Test: `src/components/modals/CatalogPickerModal.test.jsx`

- [ ] **Step 1: Write the failing test**

Add to `src/components/modals/CatalogPickerModal.test.jsx`, inside `describe("CatalogPickerModal", ...)`:

```jsx
  it("calls onClose when the new X button is clicked (distinct from the footer Close button)", async () => {
    const onClose = vi.fn();
    renderModal(vi.fn(), { onClose });

    const closeButtons = screen.getAllByRole("button", { name: "Zatvoriť" });
    expect(closeButtons).toHaveLength(2);

    await userEvent.click(closeButtons[0]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
```

- [ ] **Step 2: Run it**

Run: `npx vitest run src/components/modals/CatalogPickerModal.test.jsx`
Expected: PASS (Task 1 already wires the X button to `onClose`; confirms 2 distinct "Zatvoriť" buttons and DOM-first ordering).

- [ ] **Step 3: Remove `FooterRow`'s top margin and move it into the `footer` prop**

Replace lines 65-70 (the `FooterRow` styled definition):

```jsx
const FooterRow = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
`;
```

Then replace lines 145-211 (the `return` statement):

```jsx
  return (
    <Modal
      onClose={onClose}
      wide
      footer={
        <FooterRow>
          <ManageLink type="button" onClick={onManage}>
            {t("catalog.manage")}
          </ManageLink>
          <Button visible btnType="ghost" clicked={onClose}>
            {t("common.close")}
          </Button>
        </FooterRow>
      }
    >
      <Title>{t("item.pickFromCatalog")}</Title>
      {errorMessage && (
        <ErrorText>
          {t("common.errorPrefix", { message: errorMessage })}
        </ErrorText>
      )}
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
    </Modal>
  );
}
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run src/components/modals/CatalogPickerModal.test.jsx`
Expected: PASS (all)

- [ ] **Step 5: Commit**

```bash
git add src/components/modals/CatalogPickerModal.jsx src/components/modals/CatalogPickerModal.test.jsx
git commit -m "feat: sticky footer for CatalogPickerModal"
```

---

### Task 8: Migrate `CatalogManageModal.jsx` to the sticky footer

**Files:**
- Modify: `src/components/modals/CatalogManageModal.jsx:87-482`
- Test: `src/components/modals/CatalogManageModal.test.jsx`

Note: this modal renders two nested `<DeleteModal>` instances for confirming item/category deletion. They stay as regular children of `<Modal>` (unrelated to the `footer` prop) and automatically got their own X button + footer in Task 2 — no extra work needed for them here.

- [ ] **Step 1: Write the failing test**

Add to `src/components/modals/CatalogManageModal.test.jsx`, inside `describe("CatalogManageModal", ...)` (check the existing `describe` name in the file and use it):

```jsx
  it("calls onClose when the new X button is clicked (distinct from the footer Close button)", async () => {
    const onClose = vi.fn();
    renderModal({ onClose });

    const closeButtons = screen.getAllByRole("button", { name: "Zatvoriť" });
    expect(closeButtons).toHaveLength(2);

    await userEvent.click(closeButtons[0]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
```

- [ ] **Step 2: Run it**

Run: `npx vitest run src/components/modals/CatalogManageModal.test.jsx`
Expected: PASS (Task 1 already wires the X button to `onClose`).

- [ ] **Step 3: Remove `CloseRow`'s top margin and move it into the `footer` prop**

Replace lines 87-91 (the `CloseRow` styled definition):

```jsx
const CloseRow = styled.div`
  display: flex;
  justify-content: flex-end;
`;
```

Then replace lines 374-483 (the `return` statement) — the body of `<Modal>` is unchanged except the trailing `<CloseRow>` moves out into `footer`:

```jsx
  return (
    <Modal
      onClose={onClose}
      wide
      footer={
        <CloseRow>
          <Button visible btnType="ghost" clicked={onClose}>
            {t("common.close")}
          </Button>
        </CloseRow>
      }
    >
      <Title>{t("catalog.manageTitle")}</Title>
      {(catalogError || localError) && (
        <ErrorText>
          {t("common.errorPrefix", { message: catalogError || localError })}
        </ErrorText>
      )}
      <SearchRow>
        <Input
          type="search"
          placeholder={t("catalog.searchPlaceholder")}
          value={searchQuery}
          inputChanged={(e) => setSearchQuery(e.target.value)}
        />
      </SearchRow>
      <NewCategoryRow>
        {creatingCategory ? (
          <NewCategoryForm>
            <Input
              placeholder={t("catalog.categoryPlaceholder")}
              value={newCategoryName}
              inputChanged={(e) => setNewCategoryName(e.target.value)}
            />
            {isAdmin && (
              <CheckboxLabel>
                <input
                  type="checkbox"
                  checked={newCategoryIsSystem}
                  onChange={(e) => setNewCategoryIsSystem(e.target.checked)}
                />
                {t("catalog.systemCategory")}
              </CheckboxLabel>
            )}
            {newCategoryError && <ErrorText>{newCategoryError}</ErrorText>}
            <EditButtonRow>
              <Button visible btnType="ghost" clicked={cancelCreateCategory}>
                {t("common.cancel")}
              </Button>
              <Button visible clicked={saveNewCategory}>
                {t("catalog.createCategorySubmit")}
              </Button>
            </EditButtonRow>
          </NewCategoryForm>
        ) : (
          <Button visible btnType="ghost" clicked={startCreateCategory}>
            {t("catalog.newCategory")}
          </Button>
        )}
      </NewCategoryRow>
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
      <DeleteModal
        visible={!!deletingId}
        confirm={async () => {
          await onDelete(deletingId);
          setDeletingId(null);
        }}
        cancel={() => setDeletingId(null)}
        caption={deletingItem?.text}
      />
      <DeleteModal
        visible={!!deletingCategoryId}
        confirm={async () => {
          await onDeleteCategory(deletingCategoryId);
          setDeletingCategoryId(null);
        }}
        cancel={() => setDeletingCategoryId(null)}
        caption={deletingCategory?.name}
      />
    </Modal>
  );
}
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run src/components/modals/CatalogManageModal.test.jsx`
Expected: PASS (all)

- [ ] **Step 5: Commit**

```bash
git add src/components/modals/CatalogManageModal.jsx src/components/modals/CatalogManageModal.test.jsx
git commit -m "feat: sticky footer for CatalogManageModal"
```

---

### Task 9: Migrate `NotesModal.jsx` to the sticky footer

**Files:**
- Modify: `src/components/modals/NotesModal.jsx:79-83,167-267`
- Test: `src/components/modals/NotesModal.test.jsx`

Note: the nested `<DeleteModal>` for note deletion stays as a regular child of `<Modal>` — it already got its own X button + footer in Task 2.

- [ ] **Step 1: Write the failing test**

Add to `src/components/modals/NotesModal.test.jsx`, inside `describe("NotesModal", ...)`:

```jsx
  it("calls onClose when the new X button is clicked (distinct from the footer Close button)", async () => {
    const { onClose } = renderModal();

    const closeButtons = screen.getAllByRole("button", { name: "Zatvoriť" });
    expect(closeButtons).toHaveLength(2);

    await userEvent.click(closeButtons[0]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
```

- [ ] **Step 2: Run it**

Run: `npx vitest run src/components/modals/NotesModal.test.jsx`
Expected: PASS (Task 1 already wires the X button to `onClose`).

- [ ] **Step 3: Move `ButtonRow` into the `footer` prop**

`ButtonRow`'s styled definition at lines 79-83 has no `margin-top` — leave it as-is.

Replace lines 167-267 (the `return` statement):

```jsx
  return (
    <Modal
      onClose={onClose}
      footer={
        <ButtonRow>
          {!disabledScope && (
            <Button visible clicked={handleSubmit} disabled={submitting}>
              {t("notes.submit")}
            </Button>
          )}
          <ButtonGroup>
            <Button visible btnType="ghost" clicked={onMarkUnread}>
              {t("notes.markUnread")}
            </Button>
            <Button visible btnType="ghost" clicked={onClose}>
              {t("common.close")}
            </Button>
          </ButtonGroup>
        </ButtonRow>
      }
    >
      <Title>{t("notes.title", { itemText })}</Title>

      {!loadingNotes && entries.length === 0 && (
        <EmptyMessage>{t("notes.empty")}</EmptyMessage>
      )}

      {entries.length > 0 && (
        <NoteList>
          {entries.map(([id, note]) => {
            const canDelete = note.createdBy === currentUserId || isListOwner;
            return (
              <NoteRow key={id}>
                <NoteBody>
                  <NoteText>{note.noteText}</NoteText>
                  <NoteMeta>
                    {note.createdByNickname ??
                      note.createdByEmail?.split("@")[0] ??
                      note.createdBy}
                    {" – "}
                    {formatRelativeTime(
                      noteTimestampMs(note.createdAt),
                      i18n.language,
                    )}
                  </NoteMeta>
                </NoteBody>
                {canDelete && (
                  <IconButton
                    icon={DeleteIcon}
                    altName={t("notes.delete")}
                    clicked={() => setDeletingNoteId(id)}
                  />
                )}
              </NoteRow>
            );
          })}
        </NoteList>
      )}

      {disabledScope ? (
        <DisabledBanner>
          {t(
            disabledScope === "list"
              ? "notes.disabledByList"
              : "notes.disabledByItem",
          )}
        </DisabledBanner>
      ) : (
        <NoteTextarea
          placeholder={t("notes.placeholder")}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      )}

      {isListOwner && listNotesEnabled !== false && (
        <OwnerCheckboxRow>
          <Checkbox
            checked={itemNotesEnabled !== false}
            onChange={() => onSetItemNotesEnabled(itemNotesEnabled === false)}
            label={t("notes.allowForItem")}
          />
          {t("notes.allowForItem")}
        </OwnerCheckboxRow>
      )}

      {localError && <ErrorText>{localError}</ErrorText>}

      <DeleteModal
        visible={!!deletingNoteId}
        caption={notes?.[deletingNoteId]?.noteText}
        confirm={async () => {
          try {
            await onDeleteNote(deletingNoteId);
          } catch (err) {
            setLocalError(err.message);
          } finally {
            setDeletingNoteId(null);
          }
        }}
        cancel={() => setDeletingNoteId(null)}
      />
    </Modal>
  );
}
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run src/components/modals/NotesModal.test.jsx`
Expected: PASS (all)

- [ ] **Step 5: Commit**

```bash
git add src/components/modals/NotesModal.jsx src/components/modals/NotesModal.test.jsx
git commit -m "feat: sticky footer for NotesModal"
```

---

### Task 10: Full-suite verification + version bump

**Files:**
- Modify: `package.json` (version field only)

- [ ] **Step 1: Pull `main` fresh and rebase, to avoid colliding with another in-flight version bump**

```bash
git fetch origin main
git rebase origin/main
```

- [ ] **Step 2: Check the current version and bump the patch number by 1**

Run: `grep '"version"' package.json`

Edit `package.json`: increment the patch segment of `"version"` by 1 (e.g. `"0.22.63"` → `"0.22.64"` — use whatever the actual current value is after the rebase in Step 1, since another PR may have bumped it in the meantime).

- [ ] **Step 3: Run the full unit suite**

Run: `npm test`
Expected: PASS — all pre-existing modal tests (which query buttons by role/name) plus every new test added in Tasks 1-9.

- [ ] **Step 4: Lint**

Run: `npm run lint`
Expected: no errors.

- [ ] **Step 5: Production build sanity check**

Run: `npm run build`
Expected: builds cleanly (catches any stray JSX/import mistake across the 8 migrated files that tests might not surface).

- [ ] **Step 6: Manually verify in the running app**

Run: `npm run dev:mock`, log in as `alice@example.com` / `Alice1234`, and check:
- Any modal (e.g. delete-item confirm) shows the new X in its top-right corner and closes it.
- Open the catalog manage modal (or notes modal) with enough items to overflow — scroll down, confirm the footer button row and the X button both stay visible without scrolling.
- Confirm backdrop-click-to-close still works.

- [ ] **Step 7: Commit the version bump**

```bash
git add package.json
git commit -m "chore: bump version to <new-version>"
```

- [ ] **Step 8: Push and open a PR (do not merge — per project convention, only the user merges)**

```bash
git push -u origin HEAD
gh pr create --title "Always-visible modal close affordance" --body "$(cat <<'EOF'
## Summary
- Every modal now shows a persistent X close button in the top-right corner, always visible regardless of scroll position.
- 8 modals with a trailing button row (Delete/DeleteListWarning/ShareList/AssignItemCategory/SaveItemToCatalog/CatalogPicker/CatalogManage/Notes) now pin that row in a sticky, non-scrolling footer.
- Spec: docs/superpowers/specs/2026-08-17-modal-sticky-close-design.md

## Test plan
- [x] npm test
- [x] npm run lint
- [x] npm run build
- [x] Manually verified in npm run dev:mock: X button visible/functional on every modal; footer stays pinned while catalog/notes lists scroll; backdrop-click close still works.
EOF
)"
```

---

## Self-Review

**Spec coverage:**
- Persistent X icon button on `Modal.jsx`, reusing `onClose`, `common.close` i18n key → Task 1.
- `ModalInner` `position: relative`, `CloseButtonWrapper` as first child before `ModalContent`, `ModalContent` padding update → Task 1.
- Optional `footer` prop / `ModalFooter` flex-shrink:0 sibling, border-top + surface background + padding → Task 1.
- All 8 modals migrated, each dropping its own row's `margin-top` → Tasks 2-9.
- `CatalogManageModal`/`NotesModal` nested `DeleteModal` instances get automatic coverage → called out explicitly in Tasks 8 and 9, achieved by ordering `DeleteModal`'s own migration (Task 2) before them.
- `ListEditorForm` item-add/edit modal and `ListModal.jsx` explicitly out of scope → not touched anywhere in this plan.
- No new i18n keys → confirmed, every task reuses `t("common.close")`.
- Unit test for `Modal.jsx` (new) → Task 1.
- Per-modal test additions confirming X button + footer reachability → Tasks 2-9 (plus a brand-new suite for `SaveItemToCatalogModal` in Task 6, since it had none).
- No new E2E scenario → correctly omitted from every task.
- Version bump in the same PR → Task 10.

**Placeholder scan:** no TBD/TODO, no "add appropriate X", no "similar to Task N" — every step contains literal, buildable code.

**Type/name consistency:** `Modal({ onClose, wide, footer, children })` signature (Task 1) is what every subsequent task's `<Modal ... footer={...}>` call site conforms to; `IconButton({ clicked, icon, altName })` prop names match the existing component exactly; `CloseIcon` name matches between Task 1's `icons.jsx` addition and its `Modal.jsx` import.
