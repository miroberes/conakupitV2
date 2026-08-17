# Always-visible modal close affordance

Date: 2026-08-17

## Context

Every modal in the app renders its own "Zatvoriť" (Close) `<Button>` — or a semantically equivalent "Preskočiť"/skip button — as the last element of its own content, which is passed as `children` into the shared `Modal.jsx` component. `Modal.jsx` wraps all children in `ModalContent`, a single `flex: 1; overflow-y: auto;` scroll region. On modals with enough content to overflow `ModalInner`'s `max-height: 85vh` (chiefly `CatalogManageModal` and `NotesModal`, both of which render a growing list), that close button scrolls out of view with everything else — the only way to dismiss the modal without scrolling all the way down is to click the backdrop, which isn't discoverable.

This spec covers making the close affordance always visible, two ways:

1. A persistent close (X) icon button, built into `Modal.jsx` itself, present on every modal in the app regardless of content.
2. A sticky (non-scrolling) footer for the 8 modals whose trailing content is a plain button row, so their existing Close/Skip/primary-action buttons stay visible without needing to scroll.

## Non-goals

- `ListDetailsPage`'s item add/edit modal (wraps `ListEditorForm`, whose submit button lives inside its own `<form>` for native Enter-to-submit) is **not** migrated to the sticky-footer pattern. Its content is short and rarely overflows, so the scrolling problem barely applies there, and pulling the submit button out of the `<form>` (via the HTML `form="id"` attribute trick) is more invasive than the payoff justifies right now. It still gets the new X button for free, since that's built into `Modal.jsx` itself and doesn't depend on the `footer` prop.
- `ListModal.jsx` (list rename/create) doesn't use the shared `Modal` overlay component at all — it's rendered inline in the page flow, not as a dialog — so it's unaffected and out of scope.

## `Modal.jsx` changes

### Always-visible X button

- New `CloseIcon` added to `src/components/ui/icons.jsx`, following the existing icon file's pattern (`viewBox="0 0 20 20"`, `base` props spread, a simple two-line X glyph).
- `ModalInner` becomes `position: relative`.
- A new `CloseButtonWrapper` (`position: absolute; top: 8px; right: 8px; z-index: 1;`) sits as the **first** child of `ModalInner`, before `ModalContent` — outside the scrollable region, so it never moves when the content scrolls. It wraps an `IconButton` (`icon={CloseIcon}`, `altName={t("common.close")}`) whose `clicked` handler is the modal's existing `onClose` prop — no new prop needed; every modal already passes `onClose` (or an equivalently-named handler wired to the same prop) for the backdrop-click dismiss, and the X button just reuses it.
- `ModalContent`'s padding gets extra right-side room (`padding: 20px 52px 20px 20px;`, up from a flat `20px`) so a long modal title doesn't visually collide with the button in the corner.

### Optional sticky footer

- `Modal` gains a new optional `footer` prop (a `ReactNode`). When provided, it renders as a `ModalFooter` — a `flex-shrink: 0` sibling of `ModalContent`, placed after it inside `ModalInner`. Because `ModalInner` is already `display: flex; flex-direction: column;` and `ModalContent` is the only `flex: 1` (scrolling) child, `ModalFooter` is naturally pinned outside the scrollable area by ordinary flex layout — no `position: sticky` needed.
- `ModalFooter` styling: `border-top: 1px solid ${colors.border}`, background matching `colors.surface` (so scrolled content doesn't show through), and its own padding (`padding: 12px 20px 20px;`) — consistent regardless of which modal is using it, so individual modals no longer need their own top-margin on their button row once migrated.
- Modals that don't pass `footer` behave exactly as before (button row stays as trailing `children`, inside the scroll region) — this is what keeps the item-edit modal's `ListEditorForm` usage unchanged.

## Per-modal migration (8 modals)

Each of these currently renders a trailing button-row component (`ButtonRow`/`CloseRow`/`FooterRow`, names vary per file) as the last child inside `<Modal>`. Migration is mechanical and identical in shape for all 8: move that trailing JSX out of `children` and into a `footer={...}` prop passed to `<Modal>`, and drop the button row's own `margin-top` (now redundant — `ModalFooter` supplies consistent spacing).

- `DeleteModal.jsx` — footer: Cancel (ghost) + Delete (warning) `ButtonRow`.
- `DeleteListWarningModal.jsx` — footer: Cancel (ghost) + Continue `ButtonRow`.
- `ShareListModal.jsx` — footer: single Close (ghost) button, currently in a `CloseRow`.
- `AssignItemCategoryModal.jsx` — footer: Skip (ghost) + Save `ButtonRow`.
- `SaveItemToCatalogModal.jsx` — footer: Skip (ghost) + Save `ButtonRow`.
- `CatalogPickerModal.jsx` — footer: a `FooterRow` containing a "manage catalog" link *and* the Close button — the whole `FooterRow` moves into `footer`, not just the Close button, since they're laid out together (`justify-content: space-between` between the manage-link and the close button).
- `CatalogManageModal.jsx` — footer: single Close (ghost) button, currently in a `CloseRow`. (This modal also renders two nested `<DeleteModal>` instances for confirming item/category deletion — those automatically pick up their own X button and footer once `DeleteModal.jsx` itself is migrated; no extra work needed here.)
- `NotesModal.jsx` — footer: a `ButtonRow` containing a conditional Submit button plus a `ButtonGroup` of "mark unread" (ghost) + Close (ghost) — the whole `ButtonRow` moves into `footer`. (Also renders one nested `<DeleteModal>` for note deletion — same automatic coverage as above.)

## i18n

No new keys — the X button reuses the existing `common.close` ("Zatvoriť") key as its `altName`/accessible label, consistent with every modal's existing Close button wording.

## Testing

- **Unit — `Modal.jsx`** (new `Modal.test.jsx`, none exists today): renders the X button and calls `onClose` when clicked; renders `footer` content outside/after `children` when provided; renders nothing extra when `footer` is omitted; X button present regardless of `footer`.
- **Unit — per migrated modal**: existing tests for each of the 8 files query buttons by role/name (`getByRole("button", { name: "Zatvoriť" })` etc.), which remain valid regardless of DOM position — expect these to keep passing unmodified. Add one assertion per modal (or a shared pattern) confirming the close button is still reachable/clickable via the new footer structure, and that clicking the new X button (`altName` "Zatvoriť") also calls the modal's close handler.
- **E2E**: no new scenario required — this is a layout-only change with no new user-facing flow; existing e2e coverage that already opens/closes each of these modals continues to exercise the close button, just via its new location.

## Rollout

No schema change, no Firestore change, no new dependency. Version bump per standing project practice, included in the same PR (or PRs, if split — see plan).
