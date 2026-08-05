# Item notes: owner disable-toggle (Issue #72, Slice 3) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a list owner disable item notes for a whole list (via `ListModal`) or for an individual item (via `NotesModal`), with list-level disable overriding item-level, while existing notes stay visible and deletable.

**Architecture:** Two new optional boolean fields (`notesEnabled` on `lists/{listId}` and on `lists/{listId}/items/{itemId}`, both absent-means-enabled) drive an effective-disabled computation done client-side and mirrored in a Firestore security-rule helper for note creation. The discussion `IconButton` gets a purely-visual muted/strike-through state; `NotesModal` swaps its add-note form for an explanatory banner when disabled, but leaves note reading/deleting untouched.

**Tech Stack:** React 18, styled-components, react-i18next, Firestore security rules, Vitest + Testing Library, Playwright (`dev:mock`).

Spec: `docs/superpowers/specs/2026-08-05-item-notes-owner-disable-design.md`

## Global Constraints

- Both new fields are optional booleans, absent-means-enabled — no backfill/migration script needed (per spec §"Data model & security rules").
- `effectiveNotesEnabled(list, item) = list.notesEnabled !== false && item.notesEnabled !== false` — list-level always overrides item-level.
- The discussion icon must remain a normal, clickable button when notes are disabled — never use the HTML `disabled` attribute for this (per spec §Scope).
- Disabling notes never deletes or hides existing notes; it only blocks new note creation (per spec §Scope).
- Every new/changed user-facing string needs both a Slovak (`src/locales/sk.json`) and English (`src/locales/en.json`) entry — `locales.test.js` asserts the two files have identical key sets.
- Design tokens (colors, radius, etc.) come from `src/theme.js` only — never hardcode colors.
- Firestore rules-unit-testing is out of scope for this slice (tracked separately as issue #114) — Task 1 has no automated test.
- Bump the `version` field in `package.json` (currently `0.20.3`) as part of this change, per project convention (one bump per feature PR).

---

### Task 1: Firestore security rules — owner-gated `notesEnabled` fields

**Files:**
- Modify: `firestore.rules`

**Interfaces:**
- Produces: the `notesEnabled()` helper function inside `match /items/{itemId}`, consumed by the notes `allow create` rule in the same file. No other task depends on this file.

No automated test accompanies this task — Firestore rules-unit-testing is out of scope for this slice (issue #114). Task 2's mock-store guard is the testable stand-in for this same business rule in `dev:mock`/Vitest.

- [ ] **Step 1: Add `notesEnabled` to the list update rule's owner-gated field set**

In `firestore.rules`, find the `lists/{listId}` `allow update` rule:

```
allow update: if request.auth != null && request.auth.uid in resource.data.members
              && (
                !request.resource.data.diff(resource.data).affectedKeys().hasAny(['sharedWith', 'members'])
                || resource.data.ownerId == request.auth.uid
              );
```

Change it to:

```
allow update: if request.auth != null && request.auth.uid in resource.data.members
              && (
                !request.resource.data.diff(resource.data).affectedKeys().hasAny(['sharedWith', 'members', 'notesEnabled'])
                || resource.data.ownerId == request.auth.uid
              );
```

- [ ] **Step 2: Add the `notesEnabled()` helper inside `match /items/{itemId}`**

Immediately after the existing `isOwnNotesViewedByKeyOnly()` function (still inside `match /items/{itemId}`, before `allow read`), add:

```
        function notesEnabled() {
          let list = get(/databases/$(database)/documents/lists/$(listId)).data;
          let item = get(/databases/$(database)/documents/lists/$(listId)/items/$(itemId)).data;
          return list.get('notesEnabled', true) != false && item.get('notesEnabled', true) != false;
        }
```

- [ ] **Step 3: Require `notesEnabled()` on note creation**

Find, inside `match /notes/{noteId}`:

```
          allow create: if request.auth != null && isMember()
                        && request.resource.data.createdBy == request.auth.uid;
```

Change it to:

```
          allow create: if request.auth != null && isMember()
                        && request.resource.data.createdBy == request.auth.uid
                        && notesEnabled();
```

Leave `allow read` and `allow delete` on `notes/{noteId}` unchanged — existing notes must stay reachable/deletable regardless of the disabled state.

- [ ] **Step 4: Commit**

```bash
git add firestore.rules
git commit -m "feat: gate note creation on owner-controlled notesEnabled flags"
```

---

### Task 2: Service layer — `notesEnabled` on list update + mock-enforced note creation

**Files:**
- Modify: `src/services/lists.real.js:94-99` (`updateList`)
- Modify: `src/services/lists.mock.js:15-17` (`updateList`)
- Modify: `src/services/mockStore.js:375-383` (`updateListName`), `src/services/mockStore.js:509-530` (`createNote`)
- Test: `src/services/mockStore.test.js`

**Interfaces:**
- Consumes: nothing new from earlier tasks.
- Produces: `updateList(listId, name, listSlug, notesEnabled)` (real + mock service signature — 4th positional param), `store.updateListName(listId, name, listSlug, notesEnabled)`, and `store.createNote(...)` now throws `Error("Poznámky sú pre túto položku alebo zoznam vypnuté.")` when disabled. `ListsContext` (Task 3) calls `updateList` with this 4-arg signature and `addNote`/`serviceCreateNote` unchanged in shape — the mock's new throw is what `NotesModal`'s existing `catch (err) { setLocalError(err.message) }` path (already in `NotesModal.jsx:135-136`) surfaces.

- [ ] **Step 1: Write the failing test for `notesEnabled` defaulting to enabled**

In `src/services/mockStore.test.js`, inside `describe("mockStore notes", ...)`, add (after the existing `setupListWithItem` helper, before its first `it`):

```javascript
  it("defaults notesEnabled to enabled when absent on both list and item", () => {
    const { alice, listId, itemId } = setupListWithItem();

    expect(() =>
      store.createNote(listId, itemId, "Skús eshop X", alice.uid, alice.email),
    ).not.toThrow();
  });

  it("rejects note creation when the list has notesEnabled: false", () => {
    const { alice, listId, itemId } = setupListWithItem();
    store.updateListName(listId, "Zoznam s poznámkami", "zoznam-s-poznamkami", false);

    expect(() =>
      store.createNote(listId, itemId, "Skús eshop X", alice.uid, alice.email),
    ).toThrow();
  });

  it("rejects note creation when the item has notesEnabled: false", () => {
    const { alice, listId, itemId } = setupListWithItem();
    store.updateItem(listId, itemId, { notesEnabled: false });

    expect(() =>
      store.createNote(listId, itemId, "Skús eshop X", alice.uid, alice.email),
    ).toThrow();
  });

  it("allows note creation again after re-enabling a disabled list", () => {
    const { alice, listId, itemId } = setupListWithItem();
    store.updateListName(listId, "Zoznam s poznámkami", "zoznam-s-poznamkami", false);
    store.updateListName(listId, "Zoznam s poznámkami", "zoznam-s-poznamkami", true);

    expect(() =>
      store.createNote(listId, itemId, "Skús eshop X", alice.uid, alice.email),
    ).not.toThrow();
  });

  it("allows note creation again after re-enabling a disabled item", () => {
    const { alice, listId, itemId } = setupListWithItem();
    store.updateItem(listId, itemId, { notesEnabled: false });
    store.updateItem(listId, itemId, { notesEnabled: true });

    expect(() =>
      store.createNote(listId, itemId, "Skús eshop X", alice.uid, alice.email),
    ).not.toThrow();
  });
```

- [ ] **Step 2: Run the tests to verify the new ones fail**

Run: `npm test -- mockStore.test.js`
Expected: the four new "rejects"/"re-enabling" tests FAIL (creation currently never throws); "defaults to enabled" passes trivially.

- [ ] **Step 3: Implement `notesEnabled` storage on `updateListName` and enforcement in `createNote`**

In `src/services/mockStore.js`, change `updateListName`:

```javascript
export function updateListName(listId, name, listSlug, notesEnabled) {
  ensureStore();
  const list = listsById.get(listId);
  const next = { ...list, listName: name, listSlug };
  if (notesEnabled === false) {
    next.notesEnabled = false;
  } else {
    delete next.notesEnabled;
  }
  listsById.set(listId, next);
  listsTopic.publish();
}
```

And add a guard at the top of `createNote`:

```javascript
export function createNote(listId, itemId, noteText, uid, email) {
  ensureStore();
  const list = listsById.get(listId);
  const item = itemsByListId.get(listId).get(itemId);
  if (list.notesEnabled === false || item.notesEnabled === false) {
    throw new Error("Poznámky sú pre túto položku alebo zoznam vypnuté.");
  }
  const key = noteKey(listId, itemId);
  // ...unchanged from here down
```

(Leave the rest of the existing `createNote` body — the `notesByItemKey` set, `getNotesTopic(...).publish()`, and the `lastNoteAt`/`notesViewedBy` stamping — exactly as-is, just below the new guard.)

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm test -- mockStore.test.js`
Expected: all pass, including the four new ones.

- [ ] **Step 5: Thread `notesEnabled` through the service-layer `updateList` wrappers**

In `src/services/lists.mock.js`, change:

```javascript
export async function updateList(listId, name, listSlug) {
  store.updateListName(listId, name, listSlug);
}
```

to:

```javascript
export async function updateList(listId, name, listSlug, notesEnabled) {
  store.updateListName(listId, name, listSlug, notesEnabled);
}
```

In `src/services/lists.real.js`, change:

```javascript
export async function updateList(listId, name, listSlug) {
  await updateDoc(doc(getFirebaseDb(), "lists", listId), {
    listName: name,
    listSlug,
  });
}
```

to:

```javascript
export async function updateList(listId, name, listSlug, notesEnabled) {
  const fields = { listName: name, listSlug };
  if (notesEnabled === false) {
    fields.notesEnabled = false;
  } else {
    fields.notesEnabled = deleteField();
  }
  await updateDoc(doc(getFirebaseDb(), "lists", listId), fields);
}
```

`deleteField` is already imported at the top of `lists.real.js` (used by `removeShare`), so no new import is needed.

- [ ] **Step 6: Run the full test suite**

Run: `npm test`
Expected: all pass (no other suite calls the 3-arg `updateList` mock in a way that breaks — `ListsContext.test.jsx` mocks the whole `../services/lists` module, so its `updateList: vi.fn()` accepts any arity).

- [ ] **Step 7: Commit**

```bash
git add src/services/lists.real.js src/services/lists.mock.js src/services/mockStore.js src/services/mockStore.test.js
git commit -m "feat: enforce notesEnabled on list/item in the note-creation service layer"
```

---

### Task 3: `ListsContext` — `updateList` signature + `setItemNotesEnabled`

**Files:**
- Modify: `src/contexts/ListsContext.jsx:135-140` (`updateList`), `:287-317` (context value)
- Test: `src/contexts/ListsContext.test.jsx`

**Interfaces:**
- Consumes: `serviceUpdateList(listId, name, listSlug, notesEnabled)` and `serviceUpdateItem(listId, itemId, fields)` from Task 2 (already generic, no change needed to `serviceUpdateItem`/`updateItem` itself).
- Produces: `updateList(listId, name, listSlug, notesEnabled)` and `setItemNotesEnabled(itemId, enabled)` on the context value. Task 11 (`ListDetailsPage`) calls both; `setItemNotesEnabled` is also what Task 8 (`NotesModal`'s `onSetItemNotesEnabled` prop) ultimately wires to.

- [ ] **Step 1: Write the failing tests**

In `src/contexts/ListsContext.test.jsx`, find the block of `describe(...)` sections and add a new one (a natural spot is right after `describe("ListsContext createList", ...)`, since both are list-mutation tests — see existing file structure for the `CanDeleteListProbe`/probe-component pattern used for `updateList`-adjacent calls). First, check the existing probe components already declared near the top of the file (they render buttons like `"select"` that call context methods) — reuse that pattern:

```javascript
describe("ListsContext updateList", () => {
  it("forwards notesEnabled to the service layer", async () => {
    function UpdateListProbe() {
      const { updateList } = useLists();
      return (
        <button type="button" onClick={() => updateList("list-1", "Nákup", "nakup", false)}>
          update list
        </button>
      );
    }
    render(
      <ListsProvider>
        <UpdateListProbe />
      </ListsProvider>,
    );

    await userEvent.click(screen.getByText("update list"));

    expect(updateList).toHaveBeenCalledWith("list-1", "Nákup", "nakup", false);
  });
});

describe("ListsContext setItemNotesEnabled", () => {
  it("calls updateItem with the current list id, item id, and notesEnabled field", async () => {
    render(
      <ListsProvider>
        <CanDeleteListProbe listId="list-1" listName="Nákup" />
        <NotesProbe itemId="item-1" />
      </ListsProvider>,
    );
    emitLists({ "list-1": { listName: "Nákup" } });
    await userEvent.click(screen.getByText("select"));

    function SetItemNotesEnabledProbe() {
      const { setItemNotesEnabled } = useLists();
      return (
        <button type="button" onClick={() => setItemNotesEnabled("item-1", false)}>
          disable item notes
        </button>
      );
    }
    render(
      <ListsProvider>
        <CanDeleteListProbe listId="list-1" listName="Nákup" />
        <SetItemNotesEnabledProbe />
      </ListsProvider>,
    );
```

This nested-render approach is awkward — instead, follow the file's actual established pattern precisely. Read the top of `src/contexts/ListsContext.test.jsx` (helper probes like `CanDeleteListProbe` and `NotesProbe`, and how `emitLists`/`emitItems` work) before writing these two tests, and place `setItemNotesEnabled`'s probe/button inside the *same* provider tree as `CanDeleteListProbe`/`NotesProbe` (one `render(...)` call, not two), matching how every other context-method test in this file is structured. The two tests are:

1. `updateList` (called directly via a tiny inline probe component, no list-selection needed since it takes `listId` explicitly) forwards its 4th argument to the mocked `updateList` service function.
2. `setItemNotesEnabled`, called after selecting `"list-1"` (via the existing `CanDeleteListProbe`'s `"select"` button), calls the mocked `updateItem` service function with `("list-1", "item-1", { notesEnabled: false })`.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test -- ListsContext.test.jsx`
Expected: FAIL — `updateList` isn't called with a 4th arg yet, and `setItemNotesEnabled` doesn't exist on the context value (destructuring it in the probe throws or yields `undefined`, so the click handler throws when invoked).

- [ ] **Step 3: Implement `updateList` 4th param and `setItemNotesEnabled`**

In `src/contexts/ListsContext.jsx`, change:

```javascript
  const updateList = async (listId, name, listSlug) => {
    await serviceUpdateList(listId, name, listSlug);
    if (currentListId === listId) {
      setCurrentListName(name);
    }
  };
```

to:

```javascript
  const updateList = async (listId, name, listSlug, notesEnabled) => {
    await serviceUpdateList(listId, name, listSlug, notesEnabled);
    if (currentListId === listId) {
      setCurrentListName(name);
    }
  };
```

Add, near `updateItem` (after its definition):

```javascript
  const setItemNotesEnabled = async (itemId, enabled) => {
    await serviceUpdateItem(currentListId, itemId, { notesEnabled: enabled });
  };
```

Add `setItemNotesEnabled` to the context `value` object (next to `updateItem`):

```javascript
    createItem,
    updateItem,
    setItemNotesEnabled,
    deleteItem,
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm test -- ListsContext.test.jsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/contexts/ListsContext.jsx src/contexts/ListsContext.test.jsx
git commit -m "feat: add notesEnabled to ListsContext.updateList and add setItemNotesEnabled"
```

---

### Task 4: i18n strings

**Files:**
- Modify: `src/locales/sk.json`
- Modify: `src/locales/en.json`

**Interfaces:**
- Produces: the translation keys `listModal.notesEnabledLabel`, `notes.disabledByList`, `notes.disabledByItem`, `notes.disableForItem`, `item.discussionDisabledByList`, `item.discussionDisabledByItem`, consumed by Tasks 7–10.

- [ ] **Step 1: Write the failing test**

`src/locales/locales.test.js` already asserts `sk.json`/`en.json` have identical key sets — no new test file needed. Confirm it currently passes (it will keep passing through this task since both files are edited together); the "failure" this task's own change would have caused — divergent keys — is what that test exists to catch, so there's nothing to add.

Run: `npm test -- locales.test.js`
Expected: PASS (baseline, before edits).

- [ ] **Step 2: Add the new keys to `src/locales/sk.json`**

In the `listModal.*` block, after `"listModal.createTitle": "Vytvorte nový zoznam",`, add:

```json
  "listModal.notesEnabledLabel": "Povoliť poznámky k položkám",
```

In the `notes.*` block, after `"notes.markUnread": "označiť ako neprečítané",`, add:

```json
  "notes.disabledByList": "Vlastník vypol poznámky pre celý zoznam.",
  "notes.disabledByItem": "Vlastník vypol poznámky pre túto položku.",
  "notes.disableForItem": "Zakázať poznámky pre túto položku",
```

In the `item.*` block, after `"item.discussionToggle": "diskusia k položke",`, add:

```json
  "item.discussionDisabledByList": "poznámky vypnuté vlastníkom zoznamu",
  "item.discussionDisabledByItem": "poznámky vypnuté pre túto položku vlastníkom zoznamu",
```

- [ ] **Step 3: Add the matching keys to `src/locales/en.json`**

In the `listModal.*` block, after `"listModal.createTitle": "Create a new list",`, add:

```json
  "listModal.notesEnabledLabel": "Allow notes on items",
```

In the `notes.*` block, after `"notes.markUnread": "mark as unread",`, add:

```json
  "notes.disabledByList": "The owner has turned off notes for the whole list.",
  "notes.disabledByItem": "The owner has turned off notes for this item.",
  "notes.disableForItem": "Disable notes for this item",
```

In the `item.*` block, after `"item.discussionToggle": "item discussion",`, add:

```json
  "item.discussionDisabledByList": "notes disabled by list owner",
  "item.discussionDisabledByItem": "notes disabled for this item by list owner",
```

- [ ] **Step 4: Run the test to verify parity holds**

Run: `npm test -- locales.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/locales/sk.json src/locales/en.json
git commit -m "feat: add i18n strings for the notes owner disable-toggle"
```

---

### Task 5: `notesDisabledScope` util

**Files:**
- Create: `src/utils/notesDisabledScope.js`
- Test: `src/utils/notesDisabledScope.test.js`

**Interfaces:**
- Consumes: nothing.
- Produces: `export default function notesDisabledScope(listNotesEnabled, itemNotesEnabled)` returning `"list"` (list-wide disable, overrides everything), `"item"` (only this item is disabled), or `null` (notes enabled). This is the single place the list-overrides-item precedence rule lives; Task 10 (`ListOfItems`) and Task 8 (`NotesModal`) both call it.

- [ ] **Step 1: Write the failing test**

Create `src/utils/notesDisabledScope.test.js`:

```javascript
import { describe, expect, it } from "vitest";
import notesDisabledScope from "./notesDisabledScope";

describe("notesDisabledScope", () => {
  it("is null when both list and item are enabled (or unset)", () => {
    expect(notesDisabledScope(undefined, undefined)).toBeNull();
    expect(notesDisabledScope(true, true)).toBeNull();
  });

  it("is 'item' when only the item is disabled", () => {
    expect(notesDisabledScope(undefined, false)).toBe("item");
    expect(notesDisabledScope(true, false)).toBe("item");
  });

  it("is 'list' when the list is disabled, regardless of the item's own flag", () => {
    expect(notesDisabledScope(false, undefined)).toBe("list");
    expect(notesDisabledScope(false, true)).toBe("list");
  });

  it("is 'list' (not 'item') when both list and item are disabled — list takes precedence", () => {
    expect(notesDisabledScope(false, false)).toBe("list");
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- notesDisabledScope.test.js`
Expected: FAIL with "Failed to resolve import" / module not found.

- [ ] **Step 3: Implement the util**

Create `src/utils/notesDisabledScope.js`:

```javascript
export default function notesDisabledScope(listNotesEnabled, itemNotesEnabled) {
  if (listNotesEnabled === false) return "list";
  if (itemNotesEnabled === false) return "item";
  return null;
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test -- notesDisabledScope.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/utils/notesDisabledScope.js src/utils/notesDisabledScope.test.js
git commit -m "feat: add notesDisabledScope util for list-overrides-item precedence"
```

---

### Task 6: `IconButton` — `notesDisabled` visual (muted + strike-through)

**Files:**
- Modify: `src/components/ui/IconButton.jsx`
- Test: `src/components/ui/IconButton.test.jsx`

**Interfaces:**
- Consumes: nothing.
- Produces: a new optional `notesDisabled` boolean prop on `IconButton`. When true: icon color becomes `theme.colors.textMuted` regardless of `accent`, and a diagonal strike-through line renders across the icon. The button stays a normal clickable `<button>` — `notesDisabled` never sets the HTML `disabled` attribute. Consumed by Task 9 (`ListRow`'s discussion icon).

- [ ] **Step 1: Write the failing tests**

In `src/components/ui/IconButton.test.jsx`, add a new `describe` block at the end of the file:

```javascript
describe("IconButton notesDisabled visual", () => {
  it("renders no strike-through line by default", () => {
    const { container } = renderButton();
    expect(
      container.querySelector('[data-testid="notes-disabled-strike"]'),
    ).toBeNull();
  });

  it("renders a strike-through line when notesDisabled is true", () => {
    const { container } = renderButton({ notesDisabled: true });
    expect(
      container.querySelector('[data-testid="notes-disabled-strike"]'),
    ).toBeInTheDocument();
  });

  it("forces the muted icon color when notesDisabled is true, even with an accent set", () => {
    const { container } = renderButton({ notesDisabled: true, accent: "ink" });
    expect(container.querySelector("button")).toHaveStyle({
      color: theme.colors.textMuted,
    });
  });

  it("remains a clickable, non-disabled button when notesDisabled is true", async () => {
    const { clicked, container } = renderButton({ notesDisabled: true });
    const button = container.querySelector("button");
    expect(button).not.toBeDisabled();

    await userEvent.click(button);

    expect(clicked).toHaveBeenCalledTimes(1);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test -- IconButton.test.jsx`
Expected: the first three FAIL (no strike element, color not forced); the fourth passes trivially (button was already clickable).

- [ ] **Step 3: Implement the `notesDisabled` prop**

In `src/components/ui/IconButton.jsx`, change the `StyledIconButton`'s `color` to account for `$notesDisabled`:

```javascript
  color: ${(props) =>
    props.$notesDisabled
      ? props.theme.colors.textMuted
      : props.$accent
        ? props.theme.colors[props.$accent]
        : props.theme.colors.textMuted};
```

Add a new styled strike-through element, next to `Badge`:

```javascript
const NotesDisabledStrike = styled.span`
  position: absolute;
  top: 50%;
  left: 50%;
  width: 26px;
  height: 1.6px;
  background: ${(props) => props.theme.colors.textMuted};
  transform: translate(-50%, -50%) rotate(-45deg);
  pointer-events: none;
`;
```

Update the component:

```javascript
function IconButton({
  clicked,
  icon: Icon,
  altName,
  open,
  accent,
  badge,
  notesDisabled,
}) {
  return (
    <StyledIconButton
      type="button"
      onClick={clicked}
      aria-label={altName}
      title={altName}
      $open={open}
      $accent={accent}
      $notesDisabled={notesDisabled}
    >
      <Icon />
      {badge && <Badge data-testid="unread-dot" />}
      {notesDisabled && (
        <NotesDisabledStrike data-testid="notes-disabled-strike" />
      )}
    </StyledIconButton>
  );
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm test -- IconButton.test.jsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/components/ui/IconButton.jsx src/components/ui/IconButton.test.jsx
git commit -m "feat: add notesDisabled muted/strike-through visual to IconButton"
```

---

### Task 7: `ListModal` — list-wide notes-enabled checkbox

**Files:**
- Modify: `src/components/modals/ListModal.jsx`
- Test: `src/components/modals/ListModal.test.jsx`

**Interfaces:**
- Consumes: `Checkbox` from `src/components/ui/Checkbox.jsx` (existing component: `<Checkbox checked={bool} onChange={fn} label={string} />`).
- Produces: two new props on `ListModal` — `notesEnabled` (boolean, current list state) and `onNotesEnabledChange` (fn called with the next boolean value on toggle). Consumed by Task 11 (`ListDetailsPage`), which owns the actual form-state boolean and passes it through to `updateList`'s 4th argument on submit.

- [ ] **Step 1: Write the failing tests**

In `src/components/modals/ListModal.test.jsx`, add a new `describe` block:

```javascript
describe("ListModal notes-enabled checkbox", () => {
  it("does not render the checkbox in create mode", () => {
    renderModal({
      isListModalVisible: true,
      listModalInputChangeHandler: () => {},
      listNameModalInputValue: "",
      onListSubmit: () => {},
      onListModalCancel: () => {},
      listModalAction: "createList",
      notesEnabled: true,
      onNotesEnabledChange: () => {},
    });
    expect(
      screen.queryByRole("checkbox", { name: "Povoliť poznámky k položkám" }),
    ).not.toBeInTheDocument();
  });

  it("renders the checkbox, checked, in rename/edit mode when notes are enabled", () => {
    renderModal({
      isListModalVisible: true,
      listModalInputChangeHandler: () => {},
      listNameModalInputValue: "Nákup",
      onListSubmit: () => {},
      onListModalCancel: () => {},
      listModalAction: "updateList",
      notesEnabled: true,
      onNotesEnabledChange: () => {},
    });
    const checkbox = screen.getByRole("checkbox", {
      name: "Povoliť poznámky k položkám",
    });
    expect(checkbox).toHaveAttribute("aria-checked", "true");
  });

  it("renders the checkbox unchecked when notes are disabled for the list", () => {
    renderModal({
      isListModalVisible: true,
      listModalInputChangeHandler: () => {},
      listNameModalInputValue: "Nákup",
      onListSubmit: () => {},
      onListModalCancel: () => {},
      listModalAction: "updateList",
      notesEnabled: false,
      onNotesEnabledChange: () => {},
    });
    expect(
      screen.getByRole("checkbox", { name: "Povoliť poznámky k položkám" }),
    ).toHaveAttribute("aria-checked", "false");
  });

  it("calls onNotesEnabledChange with the toggled value when clicked", async () => {
    const onNotesEnabledChange = vi.fn();
    renderModal({
      isListModalVisible: true,
      listModalInputChangeHandler: () => {},
      listNameModalInputValue: "Nákup",
      onListSubmit: () => {},
      onListModalCancel: () => {},
      listModalAction: "updateList",
      notesEnabled: true,
      onNotesEnabledChange,
    });

    await userEvent.click(
      screen.getByRole("checkbox", { name: "Povoliť poznámky k položkám" }),
    );

    expect(onNotesEnabledChange).toHaveBeenCalledWith(false);
  });
});
```

This requires importing `userEvent` and `vi` in the test file — add `import userEvent from "@testing-library/user-event";` and add `vi` to the existing `import { describe, expect, it } from "vitest";` line (making it `{ describe, expect, it, vi }`).

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test -- ListModal.test.jsx`
Expected: FAIL — no checkbox exists yet.

- [ ] **Step 3: Implement the checkbox**

In `src/components/modals/ListModal.jsx`, add imports:

```javascript
import Checkbox from "../ui/Checkbox";
```

Add a styled row, next to `ButtonRow`:

```javascript
const CheckboxRow = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 0.9rem;
  color: ${(props) => props.theme.colors.text};
`;
```

Update the function signature and body:

```javascript
function ListModal({
  isListModalVisible,
  listModalInputChangeHandler,
  listNameModalInputValue,
  onListSubmit,
  onListModalCancel,
  listModalAction,
  notesEnabled,
  onNotesEnabledChange,
}) {
  const { t } = useTranslation();

  if (!isListModalVisible) return null;

  const submitCaption =
    listModalAction === "updateList"
      ? t("listModal.renameSubmit")
      : t("listModal.createSubmit");
  const title =
    listModalAction === "updateList"
      ? t("listModal.renameTitle")
      : t("listModal.createTitle");

  return (
    <StyledListModal>
      <Title>{title}</Title>
      <Input
        inputChanged={listModalInputChangeHandler}
        value={listNameModalInputValue}
      />
      {listModalAction === "updateList" && (
        <CheckboxRow>
          <Checkbox
            checked={notesEnabled !== false}
            onChange={() => onNotesEnabledChange(notesEnabled === false)}
            label={t("listModal.notesEnabledLabel")}
          />
          {t("listModal.notesEnabledLabel")}
        </CheckboxRow>
      )}
      <ButtonRow>
        <Button visible btnType="ghost" clicked={onListModalCancel}>
          {t("common.cancel")}
        </Button>
        <Button visible clicked={onListSubmit}>
          {submitCaption}
        </Button>
      </ButtonRow>
    </StyledListModal>
  );
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm test -- ListModal.test.jsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/components/modals/ListModal.jsx src/components/modals/ListModal.test.jsx
git commit -m "feat: add notes-enabled checkbox to ListModal's rename/edit mode"
```

---

### Task 8: `NotesModal` — disabled banner + owner per-item checkbox

**Files:**
- Modify: `src/components/modals/NotesModal.jsx`
- Test: `src/components/modals/NotesModal.test.jsx`

**Interfaces:**
- Consumes: `notesDisabledScope` from Task 5 (`src/utils/notesDisabledScope.js`), `Checkbox` from `src/components/ui/Checkbox.jsx`.
- Produces: three new props on `NotesModal` — `listNotesEnabled` (raw list flag), `itemNotesEnabled` (raw item flag), `onSetItemNotesEnabled(enabled)`. Consumed by Task 11 (`ListDetailsPage`), which passes the current list's `notesEnabled`, the open item's `notesEnabled`, and a closure wrapping `setItemNotesEnabled(openNotesItemId, enabled)` from Task 3.

- [ ] **Step 1: Write the failing tests**

In `src/components/modals/NotesModal.test.jsx`, add a new `describe` block at the end of the file:

```javascript
describe("NotesModal disabled state", () => {
  it("shows the add-note form and no banner when notes are enabled", () => {
    renderModal({ listNotesEnabled: true, itemNotesEnabled: true });

    expect(
      screen.getByPlaceholderText("Napíšte poznámku..."),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Vlastník vypol poznámky pre celý zoznam."),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText("Vlastník vypol poznámky pre túto položku."),
    ).not.toBeInTheDocument();
  });

  it("hides the add-note form and shows the list-disabled banner when the list disables notes", () => {
    renderModal({ listNotesEnabled: false, itemNotesEnabled: true });

    expect(
      screen.queryByPlaceholderText("Napíšte poznámku..."),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText("Vlastník vypol poznámky pre celý zoznam."),
    ).toBeInTheDocument();
  });

  it("hides the add-note form and shows the item-disabled banner when only the item disables notes", () => {
    renderModal({ listNotesEnabled: true, itemNotesEnabled: false });

    expect(
      screen.queryByPlaceholderText("Napíšte poznámku..."),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText("Vlastník vypol poznámky pre túto položku."),
    ).toBeInTheDocument();
  });

  it("shows the list-disabled banner (not the item one) when both list and item are disabled", () => {
    renderModal({ listNotesEnabled: false, itemNotesEnabled: false });

    expect(
      screen.getByText("Vlastník vypol poznámky pre celý zoznam."),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Vlastník vypol poznámky pre túto položku."),
    ).not.toBeInTheDocument();
  });

  it("still renders existing notes and their delete buttons when disabled", () => {
    renderModal({
      listNotesEnabled: false,
      itemNotesEnabled: true,
      currentUserId: "alice-uid",
      notes: {
        "note-1": {
          noteText: "Moja poznámka",
          createdBy: "alice-uid",
          createdByEmail: "alice@example.com",
          createdAt: 1000,
        },
      },
    });

    expect(screen.getByText("Moja poznámka")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "zmazať poznámku" }),
    ).toBeInTheDocument();
  });

  it("hides the owner per-item checkbox for a non-owner", () => {
    renderModal({
      isListOwner: false,
      listNotesEnabled: true,
      itemNotesEnabled: true,
    });

    expect(
      screen.queryByRole("checkbox", {
        name: "Zakázať poznámky pre túto položku",
      }),
    ).not.toBeInTheDocument();
  });

  it("shows the owner per-item checkbox, checked, when the item is enabled and the list is enabled", () => {
    renderModal({
      isListOwner: true,
      listNotesEnabled: true,
      itemNotesEnabled: true,
    });

    expect(
      screen.getByRole("checkbox", {
        name: "Zakázať poznámky pre túto položku",
      }),
    ).toHaveAttribute("aria-checked", "true");
  });

  it("shows the owner per-item checkbox, unchecked, when the item itself is disabled but the list is enabled", () => {
    renderModal({
      isListOwner: true,
      listNotesEnabled: true,
      itemNotesEnabled: false,
    });

    expect(
      screen.getByRole("checkbox", {
        name: "Zakázať poznámky pre túto položku",
      }),
    ).toHaveAttribute("aria-checked", "false");
  });

  it("hides the owner per-item checkbox when the list itself has notes disabled, since it would be moot", () => {
    renderModal({
      isListOwner: true,
      listNotesEnabled: false,
      itemNotesEnabled: true,
    });

    expect(
      screen.queryByRole("checkbox", {
        name: "Zakázať poznámky pre túto položku",
      }),
    ).not.toBeInTheDocument();
  });

  it("calls onSetItemNotesEnabled with the toggled value when the owner clicks the per-item checkbox", async () => {
    const onSetItemNotesEnabled = vi.fn();
    renderModal({
      isListOwner: true,
      listNotesEnabled: true,
      itemNotesEnabled: true,
      onSetItemNotesEnabled,
    });

    await userEvent.click(
      screen.getByRole("checkbox", {
        name: "Zakázať poznámky pre túto položku",
      }),
    );

    expect(onSetItemNotesEnabled).toHaveBeenCalledWith(false);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test -- NotesModal.test.jsx`
Expected: FAIL — the add-note form always renders today, no banners or owner checkbox exist.

- [ ] **Step 3: Implement the banner and owner checkbox**

In `src/components/modals/NotesModal.jsx`, add imports:

```javascript
import Checkbox from "../ui/Checkbox";
import notesDisabledScope from "../../utils/notesDisabledScope";
```

Add a styled banner, next to `ErrorText`:

```javascript
const DisabledBanner = styled.p`
  font-size: 0.88rem;
  color: ${(props) => props.theme.colors.textMuted};
  background: ${(props) => props.theme.colors.surfaceSunken};
  border-radius: ${(props) => props.theme.radius.sm};
  padding: 10px 12px;
  margin: 0 0 12px;
`;

const OwnerCheckboxRow = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 0.85rem;
  color: ${(props) => props.theme.colors.textMuted};
  margin-bottom: 12px;
`;
```

Update the function signature (add the three new props) and the render body:

```javascript
function NotesModal({
  itemText,
  notes,
  loadingNotes,
  currentUserId,
  isListOwner,
  listNotesEnabled,
  itemNotesEnabled,
  onAddNote,
  onDeleteNote,
  onMarkUnread,
  onSetItemNotesEnabled,
  onClose,
}) {
  const { t, i18n } = useTranslation();
  const [text, setText] = useState("");
  const [deletingNoteId, setDeletingNoteId] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState(null);

  const disabledScope = notesDisabledScope(listNotesEnabled, itemNotesEnabled);

  const entries = notes
    ? Object.entries(notes).sort(
        (a, b) =>
          noteTimestampMs(a[1].createdAt) - noteTimestampMs(b[1].createdAt),
      )
    : [];

  const handleSubmit = async () => {
    if (!text.trim()) return;
    setLocalError(null);
    setSubmitting(true);
    try {
      await onAddNote(text.trim());
      setText("");
      onClose();
    } catch (err) {
      setLocalError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal onClose={onClose}>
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
                    {note.createdByEmail}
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
            label={t("notes.disableForItem")}
          />
          {t("notes.disableForItem")}
        </OwnerCheckboxRow>
      )}

      {localError && <ErrorText>{localError}</ErrorText>}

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

The owner checkbox's `checked` state reflects `itemNotesEnabled !== false` — i.e. checked means this item's own notes are currently enabled — per the spec's "reflecting `itemNotesEnabled !== false`" wording. It is rendered based on `listNotesEnabled !== false` alone (not on `disabledScope`), so it stays visible even when `disabledScope === "item"` (the item itself is the thing being toggled) and disappears only when the list-wide flag is off (`disabledScope === "list"`), matching the spec's "hidden when the list itself is disabled, since it would be moot" rule.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm test -- NotesModal.test.jsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/components/modals/NotesModal.jsx src/components/modals/NotesModal.test.jsx
git commit -m "feat: add disabled-notes banner and owner per-item checkbox to NotesModal"
```

---

### Task 9: `ListRow` — forward `notesDisabled` + scope-aware tooltip

**Files:**
- Modify: `src/components/lists/ListRow.jsx`
- Test: `src/components/lists/ListRow.test.jsx`

**Interfaces:**
- Consumes: nothing new (the `IconButton` `notesDisabled` prop from Task 6).
- Produces: two new props on `ListRow` — `notesDisabled` (boolean) and `discussionTooltip` (string, pre-resolved by the caller — see spec §3 `ListRow.jsx` bullet: "passed down as a prop from `ListOfItems` rather than computed inline"). When absent, `discussionTooltip` falls back to the existing `t("item.discussionToggle")`. Consumed by Task 10 (`ListOfItems`).

- [ ] **Step 1: Write the failing tests**

In `src/components/lists/ListRow.test.jsx`, add to the existing `describe("ListRow discussion icon", ...)` block (append these `it`s inside it):

```javascript
  it("uses the default discussion tooltip when notesDisabled is false or omitted", () => {
    render(
      <ThemeProvider theme={theme}>
        <ListRow
          itemKey="item-1"
          content="Mlieko"
          done={false}
          clicked={vi.fn()}
          markdone={vi.fn()}
          onDelete={vi.fn()}
          onOpenNotes={vi.fn()}
        />
      </ThemeProvider>,
    );

    expect(
      screen.getByRole("button", { name: "diskusia k položke" }),
    ).toBeInTheDocument();
  });

  it("uses discussionTooltip and shows the strike-through visual when notesDisabled is true", () => {
    const { container } = render(
      <ThemeProvider theme={theme}>
        <ListRow
          itemKey="item-1"
          content="Mlieko"
          done={false}
          clicked={vi.fn()}
          markdone={vi.fn()}
          onDelete={vi.fn()}
          onOpenNotes={vi.fn()}
          notesDisabled
          discussionTooltip="poznámky vypnuté vlastníkom zoznamu"
        />
      </ThemeProvider>,
    );

    expect(
      screen.getByRole("button", {
        name: "poznámky vypnuté vlastníkom zoznamu",
      }),
    ).toBeInTheDocument();
    expect(
      container.querySelector('[data-testid="notes-disabled-strike"]'),
    ).toBeInTheDocument();
  });

  it("stays clickable and still calls onOpenNotes when notesDisabled is true", async () => {
    const onOpenNotes = vi.fn();
    render(
      <ThemeProvider theme={theme}>
        <ListRow
          itemKey="item-1"
          content="Mlieko"
          done={false}
          clicked={vi.fn()}
          markdone={vi.fn()}
          onDelete={vi.fn()}
          onOpenNotes={onOpenNotes}
          notesDisabled
          discussionTooltip="poznámky vypnuté vlastníkom zoznamu"
        />
      </ThemeProvider>,
    );

    const button = screen.getByRole("button", {
      name: "poznámky vypnuté vlastníkom zoznamu",
    });
    expect(button).not.toBeDisabled();
    await userEvent.click(button);

    expect(onOpenNotes).toHaveBeenCalledTimes(1);
  });
```

- [ ] **Step 2: Run the tests to verify the new ones fail**

Run: `npm test -- ListRow.test.jsx`
Expected: the first passes trivially (unchanged behavior); the other two FAIL — `notesDisabled`/`discussionTooltip` aren't wired to the `IconButton` yet.

- [ ] **Step 3: Wire the props through**

In `src/components/lists/ListRow.jsx`, add `notesDisabled` and `discussionTooltip` to the destructured props:

```javascript
function ListRow({
  clicked,
  content,
  done,
  markdone,
  onDelete,
  itemKey,
  canEditOrDelete = true,
  doneBy = [],
  undoneBy = [],
  isSharedList = false,
  hasUnreadNotes = false,
  notesDisabled = false,
  discussionTooltip,
  onOpenNotes,
}) {
```

Update the discussion `IconButton`:

```javascript
            <IconButton
              icon={DiscussionIcon}
              altName={discussionTooltip || t("item.discussionToggle")}
              clicked={onOpenNotes}
              badge={hasUnreadNotes}
              notesDisabled={notesDisabled}
            />
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm test -- ListRow.test.jsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/components/lists/ListRow.jsx src/components/lists/ListRow.test.jsx
git commit -m "feat: forward notesDisabled and a scope-aware tooltip through ListRow"
```

---

### Task 10: `ListOfItems` — compute per-item `notesDisabled`/tooltip

**Files:**
- Modify: `src/components/lists/ListOfItems.jsx`
- Test: `src/components/lists/ListOfItems.test.jsx`

**Interfaces:**
- Consumes: `notesDisabledScope` from Task 5, `ListRow`'s `notesDisabled`/`discussionTooltip` props from Task 9.
- Produces: a new prop on `ListOfItems` — `listNotesEnabled` (boolean, the current list's flag). For each rendered item, computes `notesDisabledScope(listNotesEnabled, item.notesEnabled)` and passes the resulting `notesDisabled` boolean + the matching translated tooltip string down to `ListRow`. Consumed by Task 11 (`ListDetailsPage`), which passes `list.notesEnabled` in as `listNotesEnabled`.

- [ ] **Step 1: Write the failing tests**

In `src/components/lists/ListOfItems.test.jsx`, add a new `describe` block at the end of the file:

```javascript
describe("ListOfItems notesDisabled computation", () => {
  it("shows no strike-through when the list and item both have notes enabled", () => {
    const listItems = {
      item1: { listItemText: "Mlieko", listItemDone: false },
    };
    const { container } = renderListOfItems({
      listItems,
      listNotesEnabled: true,
    });

    const discussionButton = screen.getByRole("button", {
      name: "diskusia k položke",
    });
    expect(
      discussionButton.querySelector('[data-testid="notes-disabled-strike"]'),
    ).toBeNull();
    expect(container).toBeInTheDocument();
  });

  it("marks every item's icon disabled, with the list-wide tooltip, when the list disables notes", () => {
    const listItems = {
      item1: { listItemText: "Mlieko", listItemDone: false },
      item2: { listItemText: "Chlieb", listItemDone: false, notesEnabled: true },
    };
    renderListOfItems({ listItems, listNotesEnabled: false });

    const buttons = screen.getAllByRole("button", {
      name: "poznámky vypnuté vlastníkom zoznamu",
    });
    expect(buttons).toHaveLength(2);
    buttons.forEach((button) => {
      expect(
        button.querySelector('[data-testid="notes-disabled-strike"]'),
      ).toBeInTheDocument();
    });
  });

  it("marks only the flagged item disabled, with the item-level tooltip, when just that item disables notes", () => {
    const listItems = {
      item1: { listItemText: "Mlieko", listItemDone: false, notesEnabled: false },
      item2: { listItemText: "Chlieb", listItemDone: false },
    };
    renderListOfItems({ listItems, listNotesEnabled: true });

    expect(
      screen.getByRole("button", {
        name: "poznámky vypnuté pre túto položku vlastníkom zoznamu",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "diskusia k položke" }),
    ).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test -- ListOfItems.test.jsx`
Expected: the first passes trivially; the other two FAIL — `ListOfItems` doesn't compute or forward `notesDisabled`/tooltip yet.

- [ ] **Step 3: Compute and forward `notesDisabled`**

In `src/components/lists/ListOfItems.jsx`, add the import:

```javascript
import notesDisabledScope from "../../utils/notesDisabledScope";
```

Add `listNotesEnabled` to the destructured props:

```javascript
function ListOfItems({
  loadingListItems,
  currentListName,
  listItems,
  categories = [],
  currentUserId,
  isListOwner,
  isSharedList = false,
  listNotesEnabled,
  clicked,
  markdone,
  onDelete,
  isDeleteModalVisible,
  listItemDeletingKey,
  confirmDelete,
  cancelDelete,
  isCreateListItemButtonHidden,
  onCreateButtonClick,
  isListModalVisible,
  onOpenCatalogPicker,
  onOpenNotes,
}) {
```

Inside `renderGroups`, next to the existing `canEditOrDelete`/`itemHasUnreadNotes` computation, add:

```javascript
                  const canEditOrDelete =
                    isListOwner || item.createdBy === currentUserId;
                  const itemHasUnreadNotes = hasUnreadNotes(item, currentUserId);
                  const scope = notesDisabledScope(
                    listNotesEnabled,
                    item.notesEnabled,
                  );
                  const discussionTooltip =
                    scope === "list"
                      ? t("item.discussionDisabledByList")
                      : scope === "item"
                        ? t("item.discussionDisabledByItem")
                        : undefined;
                  return (
                    <ListRow
                      key={id}
                      itemKey={id}
                      clicked={() => clicked(id)}
                      content={item.listItemText}
                      done={item.listItemDone}
                      onDelete={onDelete}
                      markdone={markdone}
                      canEditOrDelete={canEditOrDelete}
                      doneBy={item.doneBy}
                      undoneBy={item.undoneBy}
                      isSharedList={isSharedList}
                      hasUnreadNotes={itemHasUnreadNotes}
                      notesDisabled={!!scope}
                      discussionTooltip={discussionTooltip}
                      onOpenNotes={() => onOpenNotes(id)}
                    />
                  );
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm test -- ListOfItems.test.jsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/components/lists/ListOfItems.jsx src/components/lists/ListOfItems.test.jsx
git commit -m "feat: compute per-item notesDisabled scope and tooltip in ListOfItems"
```

---

### Task 11: `ListDetailsPage` — wire it all together

**Files:**
- Modify: `src/pages/ListDetailsPage.jsx`

**Interfaces:**
- Consumes: `updateList(listId, name, listSlug, notesEnabled)` and `setItemNotesEnabled(itemId, enabled)` from Task 3; `notesEnabled`/`onNotesEnabledChange` props on `ListModal` from Task 7; `listNotesEnabled`/`itemNotesEnabled`/`onSetItemNotesEnabled` props on `NotesModal` from Task 8; `listNotesEnabled` prop on `ListOfItems` from Task 10.
- Produces: nothing consumed by later tasks — this is the final integration point. No new automated test file: this page's existing tests (if any at this layer — check `pages/` for a `ListDetailsPage.test.jsx`; if absent, this is consistent with the current codebase, which covers this page's behavior through E2E instead) are out of scope; Task 12's E2E specs are this task's test coverage.

- [ ] **Step 1: Confirm there's no existing `ListDetailsPage.test.jsx` to keep in sync**

Run: `ls src/pages/*.test.jsx 2>/dev/null || echo "none"`
Expected: `none` (or, if one exists, read it now and add/adjust its assertions to match the wiring below before proceeding — do not skip a pre-existing test file).

- [ ] **Step 2: Add local form state for the notes-enabled checkbox**

In `src/pages/ListDetailsPage.jsx`, add a new piece of state next to `newListName`:

```javascript
  const [newListName, setNewListName] = useState("");
  const [newListNotesEnabled, setNewListNotesEnabled] = useState(true);
```

- [ ] **Step 3: Seed and submit the notes-enabled state around the rename flow**

Update `listUpdateClickHandler` to seed the checkbox from the current list:

```javascript
  const listUpdateClickHandler = () => {
    setNewListName(list.listName);
    setNewListNotesEnabled(list.notesEnabled !== false);
    setIsListModalVisible(true);
    setLocalError(null);
  };
```

Update `listUpdateSubmitHandler`'s call to `updateList` to pass the 4th argument:

```javascript
    await updateList(list.id, newListName, slug, newListNotesEnabled);
```

- [ ] **Step 4: Wire the new `ListModal` props**

Update the `<ListModal ... />` element:

```jsx
      <ListModal
        isListModalVisible={isListModalVisible}
        listModalAction="updateList"
        onListModalCancel={listModalCancelHandler}
        listModalInputChangeHandler={(e) => setNewListName(e.target.value)}
        listNameModalInputValue={newListName}
        onListSubmit={listUpdateSubmitHandler}
        notesEnabled={newListNotesEnabled}
        onNotesEnabledChange={setNewListNotesEnabled}
      />
```

- [ ] **Step 5: Pass `listNotesEnabled` into `ListOfItems`**

Update the `<ListOfItems ... />` element, adding one prop:

```jsx
      <ListOfItems
        currentListName={list.listName}
        listItems={items}
        categories={categories}
        currentUserId={user.uid}
        isListOwner={isCurrentListOwner}
        isSharedList={list.members.length > 1}
        listNotesEnabled={list.notesEnabled}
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
          setDeletingItemId(null);
          setLocalError(null);
        }}
        isCreateListItemButtonHidden={
          isCreatingListItem || isUpdating || !!deletingItemId
        }
        isListModalVisible={isListModalVisible}
        onOpenCatalogPicker={handleOpenCatalogPicker}
        onOpenNotes={openNotes}
      />
```

- [ ] **Step 6: Wire `NotesModal`'s new props**

`useLists()` already destructures `openNotesItemId`. Add `setItemNotesEnabled` to that destructuring block:

```javascript
    openNotesItemId,
    notes,
    loadingNotes,
    openNotes,
    closeNotes,
    addNote,
    removeNote,
    setItemNotesEnabled,
    markNotesUnreadAndClose,
  } = useLists();
```

Update the `<NotesModal ... />` element:

```jsx
      {openNotesItemId && (
        <NotesModal
          itemText={items?.[openNotesItemId]?.listItemText ?? ""}
          notes={notes}
          loadingNotes={loadingNotes}
          currentUserId={user.uid}
          isListOwner={isCurrentListOwner}
          listNotesEnabled={list.notesEnabled}
          itemNotesEnabled={items?.[openNotesItemId]?.notesEnabled}
          onAddNote={addNote}
          onDeleteNote={removeNote}
          onMarkUnread={markNotesUnreadAndClose}
          onSetItemNotesEnabled={(enabled) =>
            setItemNotesEnabled(openNotesItemId, enabled)
          }
          onClose={closeNotes}
        />
      )}
```

- [ ] **Step 7: Run the full unit/component suite and lint**

Run: `npm test && npm run lint`
Expected: all tests PASS; lint reports no new errors. If `npm run lint` flags the `newListNotesEnabled ? true : false`-style patterns or unused destructured values, fix them directly (e.g. simplify boolean expressions) rather than suppressing the rule.

- [ ] **Step 8: Manually verify in `dev:mock`**

Run: `npm run dev:mock` and in a browser:
1. Log in as `alice@example.com` / `Alice1234` (owner of the seeded "Nákup" list).
2. Open the list, click the edit/rename icon — confirm the new "Povoliť poznámky k položkám" checkbox appears, checked by default.
3. Uncheck it and submit — confirm every item's discussion icon in that list now shows the muted/strike-through visual with the "poznámky vypnuté vlastníkom zoznamu" tooltip.
4. Open a `NotesModal` on any item — confirm it shows the list-disabled banner, no add-note form, and any existing note still renders with a working delete button.
5. Re-enable the list-wide checkbox — confirm the icons and add-note form return to normal.
6. Open a `NotesModal` and check "Zakázať poznámky pre túto položku" — confirm only that item's icon shows the disabled visual with the item-scoped tooltip, other items are unaffected, and re-checking it re-enables that item.

Stop the dev server (`Ctrl+C`) once verified.

- [ ] **Step 9: Commit**

```bash
git add src/pages/ListDetailsPage.jsx
git commit -m "feat: wire the notes owner disable-toggle into ListDetailsPage"
```

---

### Task 12: E2E coverage (Playwright, `dev:mock`)

**Files:**
- Create: `e2e/item-notes-owner-disable.spec.js`

**Interfaces:**
- Consumes: the fully wired feature from Task 11. No later task depends on this file.

Before writing these specs, read one or two existing files under `e2e/` (e.g. the notes-related spec from slice 2, referenced in the spec doc as covering the unread-dot lifecycle) to match this project's Playwright conventions — selector style, how login/list-selection is done, `dev:mock` seeded accounts (`alice@example.com`/`Alice1234` owns "Nákup"; `bob@example.com`/`Bob12345` is a member of it), and any existing `page.goto`/base-URL setup from `playwright.config.js`.

- [ ] **Step 1: Write the three E2E scenarios**

Create `e2e/item-notes-owner-disable.spec.js` covering exactly the three scenarios from the spec's §4 Testing / E2E section:

1. **Owner disables notes for the whole list**: as alice, open "Nákup", rename-modal → uncheck notes-enabled → submit. Assert the discussion icon shows the disabled visual for every item. Assert opening `NotesModal` on any item shows the list-disabled banner and no add-note form, while any pre-existing note text is still visible. Re-enable via the same modal; assert the add-note form returns.
2. **Owner disables notes for one item only**: as alice, open a `NotesModal` on one item, check "disable for this item", close. Assert that item's discussion icon shows the disabled visual while a different item's icon does not. Re-open the modal and re-enable; assert recovery.
3. **List-level disable overrides an item whose own flag is untouched/enabled**: as alice, disable at the list level (scenario 1's setup) without ever touching any item's individual flag. Assert every item — including ones that were never touched — shows the disabled visual, proving `list.notesEnabled` alone controls the effective state.

Follow the exact Playwright API/selector conventions found in the file(s) you read in the prep step (e.g. `page.getByRole("button", { name: ... })`, `test.beforeEach` login helper, etc.) rather than inventing new ones — consistency with the existing suite matters more than the precise wording here.

- [ ] **Step 2: Run the new spec**

Run: `npm run test:e2e -- item-notes-owner-disable.spec.js`
Expected: PASS. If `dev:mock`'s seeded "Nákup" list doesn't already have an existing note to assert "existing notes remain visible" against, add one via the UI within the test itself (as alice, before disabling) rather than relying on seed data.

- [ ] **Step 3: Run the full E2E suite to check for regressions**

Run: `npm run test:e2e`
Expected: all PASS, including the pre-existing notes/unread-dot specs from slices 1–2.

- [ ] **Step 4: Commit**

```bash
git add e2e/item-notes-owner-disable.spec.js
git commit -m "test: cover the notes owner disable-toggle at list and item scope, e2e"
```

---

### Task 13: Version bump

**Files:**
- Modify: `package.json`

- [ ] **Step 1: Bump the version**

In `package.json`, change:

```json
  "version": "0.20.3",
```

to:

```json
  "version": "0.21.0",
```

(Minor bump — this is a new user-facing feature, not a patch/fix, matching the existing `0.20.x` → prior-feature-bump pattern implied by the project's semver usage.)

- [ ] **Step 2: Run the full test suite one final time**

Run: `npm test && npm run lint && npm run build`
Expected: all PASS/succeed.

- [ ] **Step 3: Commit**

```bash
git add package.json
git commit -m "chore: bump version to 0.21.0"
```

---

## Self-Review Notes

- **Spec coverage:** list-level checkbox in `ListModal` (Task 7) → item-level checkbox in `NotesModal` (Task 8) → list-overrides-item precedence (`notesDisabledScope`, Task 5, consumed by Tasks 8 and 10) → icon stays clickable with muted/strike visual and scope-aware tooltip (Tasks 6, 9, 10) → banner hides only the add-form, notes stay readable/deletable (Task 8) → security rule mirrors the effective-enabled computation for `create` only, `read`/`delete` untouched (Task 1) → all six new i18n keys in both locales (Task 4) → unit coverage for mock store, context, and every touched component (Tasks 2, 3, 6–10) → three E2E scenarios matching the spec's exact list (Task 12) → version bump (Task 13, per project convention, not itself in the spec).
- **Out of scope confirmed not touched:** note editing, rules-unit-testing harness, list-of-lists screen indicators, retroactive hiding of existing notes — none of the 13 tasks above touch any of these.
