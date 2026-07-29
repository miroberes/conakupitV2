# Item catalog: reusable, categorized item picker

Date: 2026-07-28

## Context

Users repeatedly type the same item names across shopping trips — buy milk, finish the list, delete the item, then retype "mlieko" from scratch next time it's needed. There's no way to reuse an item name once it's been typed and removed from a list.

The goal: a persistent, categorized catalog of item names that grows automatically from what users actually type, and that can be picked from instead of retyped when adding items to any list.

## Scope

In scope:

- A new `catalogItems` Firestore collection — one document per known item, with a category.
- A prompt, shown after marking an item done or deleting it (only if its text isn't already in the catalog), offering to save it to the catalog with a category.
- Two ways to add an already-catalogued item to the current list without retyping: a browse-by-category modal, and inline autocomplete on the existing add-item input.
- The catalog is global to the app — available to any authenticated user, not scoped to a particular list or user.

Out of scope (explicitly deferred):

- Editing or deleting catalog entries (recategorizing, removing stale items) — no UI for this version; Firestore rules disallow `update`/`delete` on `catalogItems` entirely for now.
- "Don't ask again" tracking for declined save prompts — declining just closes the prompt; the same item may be offered again later. Keeping this simple avoids a second piece of per-item state.
- Predefined/starter categories — categories are created organically as users save items, no seed data.
- Deduping near-identical text (e.g. "mlieko" vs "Mlieko 1l") beyond a simple trimmed, case-insensitive match on the exact string.

## Design

### 1. Data model

```
catalogItems/{itemId}
  text: string        // item name as typed, e.g. "Mlieko"
  category: string    // e.g. "Mliečne"
  createdAt: Timestamp
```

Firestore rules addition:

```
match /catalogItems/{itemId} {
  allow read, create: if request.auth != null;
  allow update, delete: if false;
}
```

No per-item ownership or membership check — the catalog is intentionally global and shared by every authenticated user, matching the "one catalog per app, available to anyone" requirement. `update`/`delete` are blocked server-side because no UI in this version needs them; loosening this is a small, isolated follow-up when a management screen is built.

### 2. `CatalogContext`

New context (`src/contexts/CatalogContext.jsx`), following the existing `AuthContext`/`ListsContext` pattern:

- Subscribes to the whole `catalogItems` collection via `onSnapshot` once a user is authenticated (unsubscribes on logout, same lifecycle as `ListsContext`'s `lists` subscription). The catalog is expected to stay small (personal/small-group app scale), so loading it in full client-side — rather than paginating or querying per-keystroke — keeps both autocomplete and category-browsing simple, synchronous, in-memory operations.
- Exposes:
  - `catalogItems`: array of `{ id, text, category, createdAt }`.
  - `loadingCatalog`: boolean.
  - `categories`: unique, alphabetically-sorted array of category strings, derived from `catalogItems`.
  - `isInCatalog(text)`: case-insensitive, trimmed match of `text` against `catalogItems`, returns boolean.
  - `saveToCatalog(text, category)`: `addDoc` into `catalogItems` with `{ text: text.trim(), category: category.trim(), createdAt: serverTimestamp() }`.
  - `catalogError` / `clearCatalogError()`: mirrors the `listsError` pattern already used in `ListsContext`.
- Wrapped in `main.jsx` as a new `CatalogProvider`, nested inside `AuthProvider` (needs `useAuth`) and as a sibling to `ListsProvider` — neither depends on the other, so nesting order between the two doesn't matter functionally:

  ```
  <ErrorBoundary>
    <AuthProvider>
      <CatalogProvider>
        <ListsProvider>
          <BrowserRouter>
            <App />
          </BrowserRouter>
        </ListsProvider>
      </CatalogProvider>
    </AuthProvider>
  </ErrorBoundary>
  ```

### 3. Save-to-catalog prompt

New `SaveToCatalogModal` component (`src/components/modals/SaveToCatalogModal.jsx`), styled consistently with the existing `DeleteModal`/`ListModal`.

Triggered from `ListEditorPage.jsx` in two places:

- `listItemMarkDoneClickHandler`, only on the transition to `listItemDone: true` (not when un-marking) — after `updateItem` resolves, if `!isInCatalog(item.listItemText)`, open the modal with that text.
- `listItemDeleteConfirmedHandler` — the item's text must be captured _before_ calling `deleteItem` (it won't exist in `items` state afterward); after `deleteItem` resolves, if `!isInCatalog(capturedText)`, open the modal.

Modal contents: the item text (read-only), a single category text input with a tappable suggestion list of existing `categories` shown below it, filtered as you type (same interaction pattern as the item-name autocomplete in section 4, reused here for consistency) — tapping a suggestion fills the input with that category name; typing a value that matches no existing category is treated as a new one on save. Two actions: **Uložiť** (calls `saveToCatalog(text, category)` with the input's current value, closes on success, shows `catalogError` inline on failure) and **Preskočiť** (just closes, no save).

### 4. Picking from the catalog

**Browse modal** — new `CatalogPickerModal` (`src/components/modals/CatalogPickerModal.jsx`), opened by a new "Vybrať z katalógu" `IconButton` placed next to the existing "Pridať novú položku do zoznamu" button in `ListOfItems.jsx`. Lists `catalogItems` grouped under their `category` (categories sorted alphabetically; items within a category sorted alphabetically). Tapping an item calls `createItem(text)` (existing `ListsContext` function, adds directly to the currently-open list) and closes the modal.

**Autocomplete** — in `ListEditorForm.jsx`'s existing item-text input: on every change, filter `catalogItems` client-side (case-insensitive substring match against the current input value; skipped when input is empty) and render matches as a small tappable suggestion list below the input. Tapping a suggestion calls `createItem(text)` directly (same one-tap add as the browse modal — not just filling the input) and clears the input, rather than requiring a further explicit submit.

### 5. Error handling

- `saveToCatalog` failures surface via `catalogError`, rendered inline in `SaveToCatalogModal`, mirroring how `ListsContext.listsError` is already surfaced elsewhere.
- Both catalog-picking paths (browse modal, autocomplete) call the existing `createItem`, which already has its own error handling in `ListEditorPage` — no new error path needed there.

### 6. Testing

New Vitest/RTL tests:

- `CatalogContext`'s `isInCatalog`: exact match, case-insensitive match, whitespace-trimmed match, no match.
- `SaveToCatalogModal`: renders the given item text; picking an existing category vs. typing a new one both produce the expected `saveToCatalog` call; Skip closes without calling `saveToCatalog`.
- `CatalogPickerModal`: groups a mixed-category item list correctly under the right headings; tapping an item calls the provided add-item callback with that item's text.
- Autocomplete filtering logic in `ListEditorForm`: given a typed substring, returns the expected subset of catalog items (case-insensitive, substring match).

## Verification

- `npm run lint`, `npm run build`, `npm run test` all pass.
- Manual smoke test against the real `conakupit-v2` project (same approach used throughout this session): add an item, mark it done, confirm the save prompt appears with a working category picker; delete an item not yet in the catalog, confirm the same prompt; add an item already in the catalog and confirm no prompt appears; use both the browse modal and autocomplete to add a catalogued item to a list without retyping it.
