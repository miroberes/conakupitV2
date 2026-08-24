# Add multiple items at once

Date: 2026-08-24

## Context

Issue #192 backlog item: "let the add-item input accept a pasted/typed
multi-line block and split it into separate items." The add-item textarea
(`ListEditorForm.jsx`) already exists as a `<textarea>`, but the submit path
in `ListDetailsPage.jsx` (`listItemFormSubmitHandler`) always treats its
value as exactly one item: one `isNameTooShort`/`isDuplicateListItem` check,
one `createItem` call.

Two existing behaviors make a naive "just split on `\n` and loop
`createItem`" insufficient:

1. **Category assignment.** Creating an item outside a preset category
   (i.e. not via "add item to this category") always opens
   `AssignItemCategoryModal`, which blocks on the user picking (or
   explicitly skipping) a category before the item is created. Looping that
   modal once per pasted line would mean N popups for an N-line paste.
2. **Catalog matching.** The app already knows, per item text, whether it
   matches something in the user's own catalog
   (`findOwnCatalogItemByText`) — that's how single-item catalog-save
   (`isInCatalog` / `SaveItemToCatalogModal`) works today. A batch add
   should use that instead of asking the user to categorize items it
   already has an answer for.

Clarified during brainstorming:
- Trigger is implicit: submitting a textarea with 2+ non-empty lines is a
  batch add; 1 line is exactly today's single-item flow, byte-for-byte
  unchanged. A short hint near the textarea tells the user multiple lines
  become multiple items.
- Validation is all-or-nothing, matching today's single-item semantics: any
  invalid line (too short, or a duplicate — of an existing list item, or of
  another line in the same paste) blocks the *entire* batch. Nothing is
  created, one error is shown, and — importantly — the dialog stays open
  with the textarea content untouched, so the user never loses what they
  typed. This already matches how the single-item error path behaves today
  (`setLocalError` without clearing state or closing the modal); batch mode
  just extends the same pattern.
- Category assignment for a batch (outside a preset-category context) goes
  through one new review modal instead of the existing
  `AssignItemCategoryModal`, replacing it for the multi-line case:
  - Lines whose text already matches an entry in the user's own catalog
    (`findOwnCatalogItemByText`) are "matched" — they default to keeping
    their existing catalog category.
    - Lines with no match are "unmatched" — they need a category from the
    user (or explicit skip → uncategorized).
  - The modal shows a live summary grouped by destination category, so the
    user sees exactly where each item will land before confirming.
  - A category field (for the unmatched lines) plus a default-off toggle
    that, when on, also moves the matched lines into that same
    newly-chosen category (both the list item and the underlying catalog
    entry, via the existing `moveCatalogItemToCategory` — the same thing
    `SaveItemToCatalogModal` already does for a single item).
- Adding a multi-line batch directly into a specific category (the
  "add item to this category" entry point, `presetCategory` already set)
  skips the review modal entirely — every line just goes into that known
  category, looping today's preset-category create path per line. No
  ambiguity to resolve there.

## Scope

In scope:
- Splitting the textarea into non-empty trimmed lines and detecting batch
  mode (2+ lines) in `listItemFormSubmitHandler`.
- A shared validation pass covering all lines before anything is created.
- The new `AssignBatchCategoryModal`, covering the non-preset-category
  batch path.
- Looping the existing preset-category create path per line when
  `presetCategory` is set.
- A short static hint near the add-item textarea about multi-line input.

Out of scope (explicit):
- Any change to the single-line path. It must remain identical — same
  functions, same modals, same error handling.
- Editing an existing item (`isUpdating`) — batch splitting only applies to
  *creating* new items. The textarea in edit mode keeps single-value
  semantics.
- Partial success ("create the valid lines, skip the bad ones"). Confirmed
  explicitly: any bad line blocks the whole batch, same as today's
  single-item all-or-nothing error.
- Per-line catalog-suggestion chips. The existing chip autocomplete
  (`filterCatalogItems`) is a single-line, substring-match feature; it's
  simply hidden once the textarea has 2+ lines (no new matching logic for
  it — the batch review modal's summary already tells the user where
  things will land).
- Any Firestore schema or rules change. Every write in this feature is an
  existing-shape `createItem`, `saveToCatalog`, or `moveCatalogItemToCategory`
  call, just called in a loop.
- A shared `writeBatch`/transaction across the created items. They're
  created sequentially via the existing per-item `createItem`, same
  non-transactional pattern already used elsewhere in this codebase (see
  `copyItemToList`/`moveItemToList` in
  `2026-08-20-copy-move-item-between-lists-design.md`). Worst case on a
  mid-batch failure: some items already created, the rest not — visible and
  fixable, not silent data loss.

## Data model / rules

No changes. Every write is the existing `createItem(text, categoryId)`
shape (already covered by `firestore.rules`'s `items/{itemId}` create
rule), plus, for unmatched lines that get a category, the existing
`saveToCatalog`/`moveCatalogItemToCategory` catalog writes — same shapes
already used by the single-item flow.

## Validation helper (`src/utils/listValidation.js`)

Two new pure functions alongside the existing `isDuplicateListItem` /
`isNameTooShort`:

```js
export function splitBatchLines(text) {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

// Returns the first invalid line found, or null if all lines are valid.
// `reason` is one of: "tooShort", "duplicateExisting", "duplicateInBatch".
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

`listItemFormSubmitHandler` uses `splitBatchLines(listItemText).length > 1`
to decide batch vs. single-item mode, and, when batch, runs
`findInvalidBatchLine` before doing anything else — on a hit, sets
`localError` from a `reason`-keyed locale string interpolating `line`
(mirrors the existing `item.textRequired`/`item.textTooShort`/
`item.duplicate` single-item errors) and returns, leaving
`listItemText`/the modal untouched.

## Category grouping (`ListDetailsPage.jsx`)

A small helper (co-located with the other handlers, not exported) splits
valid lines into matched/unmatched using the already-available
`findOwnCatalogItemByText`:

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
```

`matched[].catalogItem` carries `{ id, categoryId }`, enough to resolve a
category name for the summary (`categories.find((c) => c.id ===
categoryId)?.name`) and to call `moveCatalogItemToCategory` if the user
opts to move it.

## Orchestration (`ListDetailsPage.jsx`)

New state, reset alongside the other item-creation state in
`cancelListItemEditingHandler`:
- `pendingBatchAssignment: { matched, unmatched } | null`

`listItemFormSubmitHandler`, no-`presetCategory` branch:

```js
const lines = splitBatchLines(listItemText);
if (lines.length > 1) {
  const { matched, unmatched } = groupBatchLinesByCatalog(lines);
  setPendingBatchAssignment({ matched, unmatched });
  setListItemText("");
  setIsCreatingListItem(false);
  return;
}
// ...existing single-line path, unchanged
```

`presetCategory` branch: unchanged validation, but the final `createItem`
call becomes a loop over `lines` (still just 1 line in the non-batch case,
so behavior is identical when `lines.length === 1`):

```js
for (const line of lines) {
  // existing per-line isInCatalog/saveToCatalog logic, unchanged
  await createItem(line, categoryId);
}
```

New handler for the review modal's confirm action:

```js
const handleConfirmBatchAssignment = async (newCategoryName, moveMatched) => {
  const { matched, unmatched } = pendingBatchAssignment;
  let newCategoryId;
  if (newCategoryName?.trim()) {
    newCategoryId = await resolveCategoryId(newCategoryName);
    if (!newCategoryId) return false;
  }
  for (const { text, catalogItem } of matched) {
    if (moveMatched && newCategoryId) {
      await moveCatalogItemToCategory(catalogItem.id, newCategoryId);
    }
    await createItem(text, moveMatched && newCategoryId ? newCategoryId : catalogItem.categoryId);
  }
  for (const text of unmatched) {
    const categoryId = newCategoryId; // undefined if left blank -> uncategorized
    if (categoryId && !skipBatchCatalogSave) {
      await saveToCatalog(text, newCategoryName);
    }
    await createItem(text, categoryId);
  }
  setPendingBatchAssignment(null);
  setSkipBatchCatalogSave(false);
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

`skipBatchCatalogSave` is new boolean state (default `false`), driven by a
checkbox in the modal, same role as the existing `skipCatalogSave` in the
single-item preset-category path — it only affects whether *unmatched*
lines get saved into the catalog alongside being added to the list.

## UI

**Hint text**: a small caption under the textarea in `ListEditorForm.jsx`
(new locale key `item.multilineHint`, e.g. "Viac riadkov = viac položiek"),
shown only when not `updating` and not `readOnly` — creating a new item is
the only context batch mode applies to.

**Suggestion chips**: `filterCatalogItems` is only called (in
`ListEditorForm.jsx`) when `splitBatchLines(currentValue).length <= 1` —
single line keeps today's chip behavior, 2+ lines shows no chips.

**New `src/components/modals/AssignBatchCategoryModal.jsx`** (structural
sibling of `AssignItemCategoryModal.jsx`):

Props: `visible`, `matched` (`{ text, categoryName }[]`, categoryName
pre-resolved by the caller for display), `unmatched` (`string[]`),
`categories` (suggestion names), `catalogError`, `onConfirm(categoryName,
moveMatched, skipCatalogSave)`, `onSkip()`, `onClose()`.

Behavior:
- Summary section: groups `matched` by `categoryName` and lists `unmatched`
  under "Nezaradené" (or under the typed new category name, live, once the
  user starts typing one) — re-derived on every keystroke/toggle change so
  it always reflects what will actually happen on confirm.
- Category field (`CategoryNameField`, same component
  `AssignItemCategoryModal` uses): required to enable the confirm button
  only when `unmatched.length > 0`; optional otherwise (confirming with it
  blank when there are no unmatched lines just means "no changes to matched
  items' categories").
- "Presunúť už katalogizované položky do tejto kategórie" toggle: rendered
  only when `matched.length > 0`, disabled until a category is typed,
  default off.
- "Neukladať do katalógu" checkbox: rendered only when `unmatched.length >
  0`, mirrors the existing preset-category checkbox, default unchecked.
- Skip button: rendered only when `unmatched.length > 0` (if every line
  matched, there's nothing meaningful to skip — the confirm button already
  covers "just add them as-is" when the category field is left blank).
  Calls `onSkip`.
- Confirm button: calls `onConfirm(categoryName, moveMatched,
  skipCatalogSave)`; disabled while submitting, same spinner pattern as
  `AssignItemCategoryModal`.
- `onClose` (backdrop/escape): always wired to `handleSkipBatchAssignment`
  regardless of whether the skip *button* is shown — same as
  `AssignItemCategoryModal`, whose `Modal`'s `onClose` is wired to its own
  `handleSkip`, not a true cancel. When `unmatched.length === 0` this is a
  no-op difference from confirming with a blank category (both just create
  the matched items with their existing categories), so backdrop-dismiss
  never silently discards a valid batch — it always creates something. The
  textarea's content isn't restored after that; a user who wanted to
  cancel entirely re-opens the add-item form and retypes, consistent with
  today's single-item modal.

## Locale keys

New keys in both `sk.json`/`en.json`:
- `item.multilineHint`: "Viac riadkov = viac položiek" / "Multiple lines =
  multiple items"
- `item.batchTextTooShort`: "Riadok „{{line}}“ je príliš krátky." / "Line
  „{{line}}“ is too short."
- `item.batchDuplicateExisting`: "Riadok „{{line}}“ sa už v zozname
  nachádza." / "Line „{{line}}“ is already on the list."
- `item.batchDuplicateInBatch`: "Riadok „{{line}}“ je v zozname
  duplicitne viackrát." / "Line „{{line}}“ appears more than once."
- `catalog.assignBatchModalTitle`: "Priradiť kategórie" / "Assign
  categories"
- `catalog.assignBatchSummaryUncategorized`: "Nezaradené" (reuses
  `catalog.uncategorized` if identical — confirm during implementation)
- `catalog.moveMatchedToggle`: "Presunúť už katalogizované položky do
  tejto kategórie" / "Move already-catalogued items into this category too"
- `item.dontSaveToCatalog` already exists and is reused for the batch
  modal's checkbox (same label as the preset-category checkbox).

## Testing

- `listValidation.test.js`: `splitBatchLines` (blank-line filtering,
  trimming, single vs. multi-line); `findInvalidBatchLine` for each
  `reason` (too short, duplicate-existing, duplicate-in-batch), and the
  all-valid case.
- `AssignBatchCategoryModal.test.jsx`: summary grouping renders matched
  items under their existing categories and unmatched under
  "Nezaradené"/typed category; toggle and checkbox default states; confirm
  disabled/enabled per the `unmatched.length` rule; skip only rendered when
  there are unmatched lines; confirm/skip call the right props with the
  right arguments.
- `ListDetailsPage.test.jsx`: submitting a 2+ line textarea (no preset
  category) opens the batch modal instead of creating anything; a single
  line still goes through the existing single-item path untouched;
  submitting into a preset category loops `createItem` once per line; a
  batch with one duplicate/too-short line blocks entirely, shows the
  right error, and leaves the textarea content in place.
- `e2e/`: new spec pasting a 3-line block (one matched-to-catalog item, one
  new item, one duplicate of an existing list item) — asserts the
  duplicate blocks the whole batch first, then asserts a clean 3-line batch
  (no duplicates) creates all three items with the review modal's summary
  reflecting the right destinations.
