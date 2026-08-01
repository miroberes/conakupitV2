# Route to List Details View — Design Spec

**Issue:** #75 — Opening a list routes to a detailed list view  
**Date:** 2026-08-01  
**Status:** Approved for implementation

---

## Overview

Currently, `ListEditorPage` shows all lists and their items inline on the same page. Clicking a list updates `currentListId` and displays that list's items below the list row.

This design changes the behavior to route to a dedicated detail view. Clicking a list navigates to a separate route (`/list-editor/:userId/:listSlug`) that shows only that list's items, with a "Back to all lists" button to return to the overview.

---

## Routing Structure

### `/list-editor` — List Overview (ListEditorPage)
- Shows all user's lists + shared lists (no inline items)
- Clicking a list navigates to `/list-editor/:userId/:listSlug`
- All list CRUD modals remain: create, edit, delete, share
- Example: User sees "Groceries" (owned), "Chores" (owned), "Camping Trip" (shared from Bob)
- Clicking any list routes to its detail view

### `/list-editor/:userId/:listSlug` — List Details (ListDetailsPage)
- Shows only the selected list and its items
- "Back to all lists" button at top → navigates to `/list-editor`
- All item CRUD modals available (same as current)
- Example route: `/list-editor/user-abc-123/groceries`

### Error Handling
- **List not found (404):** Show error message "List not found", auto-redirect to `/list-editor` after 3 seconds
- **Access denied:** Same 404 flow (user doesn't have access, won't be in their lists)

---

## Data Model Changes

### List Document — Add `listSlug` field
```
lists/{listId}
  listName: string
  listSlug: string        ← NEW: URL-safe slug, e.g., "my-groceries"
  ownerId: string (uid)
  ownerEmail: string
  members: string[]
  sharedWith: { [uid]: email }
  createdAt: Timestamp
```

**Slug generation:**
- Lowercase list name
- Replace spaces and special characters with hyphens
- Remove leading/trailing hyphens
- Example: "My Grocery's List!" → `my-grocery-s-list`

**Slug uniqueness:** Per user (userId)
- User A can have list with slug `groceries`
- User B can also have list with slug `groceries`
- Same user cannot have two lists with the same slug

**Collision handling:**
- On list creation/rename, generate slug and check for collisions
- If slug already exists for this user: show error "A list with a similar name already exists, please choose a different name"
- User must rename before proceeding (no auto-suffix, no silent collision)

---

## Component Architecture

### ListEditorPage (Updated)
**Changes:**
- Remove `ListOfItems` rendering (currently shown inline)
- Keep `ListOfLists` component unchanged
- Clicking a list in `ListOfLists` now calls `navigate(`/list-editor/${list.ownerId}/${list.listSlug}`)` instead of `selectList()`
- Keep all list CRUD modals (create/edit/delete/share) — they don't move

**Props/State:**
- Remain as-is; no new state needed for navigation

### ListDetailsPage (New)
**Purpose:** Display a single list and its items

**Props:**
- None (reads from URL params and context)

**Route params:**
- `:userId` — owner's user ID
- `:listSlug` — list's URL-safe slug

**Behavior:**
1. On mount, read URL params (userId, listSlug)
2. Search `lists` from `ListsContext` to find matching list: `lists.find(l => l.ownerId === userId && l.listSlug === listSlug)`
3. If found:
   - Set `currentListId` via `selectList(listId)` from `ListsContext`
   - Render: back button + list name + `ListOfItems` component + item modals
4. If not found:
   - Render error message: "List not found"
   - Start 3-second timer
   - Auto-redirect to `/list-editor` via `navigate('/list-editor', { replace: true })`

**Rendering:**
```
<Header>
  <BackButton onClick={() => navigate('/list-editor')} />
  <ListName>{list.listName}</ListName>
</Header>
<ListOfItems items={items} list={list} />
<Modals>
  {/* Item CRUD, catalog picker, etc. — all existing modals */}
</Modals>
```

### Modal State Extraction (Refactoring)
**Goal:** Avoid code duplication between `ListEditorPage` and `ListDetailsPage`

**Approach:** Extract modal state into custom hooks
- `useListModals()` — for list CRUD modals (create/edit/delete/share)
- `useItemModals()` — for item CRUD modals (create/edit/delete/save-to-catalog/picker/manage)
- `useCatalogModals()` — for catalog management modals

**Example hook:**
```js
export function useItemModals() {
  const [editingItem, setEditingItem] = useState(null);
  const [deletingItemId, setDeletingItemId] = useState(null);
  // ... other state and handlers
  return { editingItem, setEditingItem, deletingItemId, setDeletingItemId, ... };
}
```

**Benefit:** Both `ListEditorPage` and `ListDetailsPage` use the same hooks, eliminating duplication

---

## App Routing (Updated)

```jsx
<Routes>
  <Route path="/login" element={<LoginPage />} />
  <Route path="/logout" element={<LogoutRoute />} />
  {user && (
    <>
      <Route path="/list-editor" element={<ListEditorPage />} />
      <Route path="/list-editor/:userId/:listSlug" element={<ListDetailsPage />} />
    </>
  )}
  <Route path="/" element={<HomePage />} />
  <Route path="*" element={<Navigate to="/" replace />} />
</Routes>
```

**Note:** URL params use `/` separator to avoid ambiguity. Route pattern: `/list-editor/:userId/:listSlug`

---

## ListsContext Changes

**New method:** `selectList(listId)` must be available (it already exists, no change needed)

**Lookup utility (new):**
Add helper to `ListsContext` for finding a list by userId + listSlug:
```js
const findListBySlug = (userId, listSlug) => {
  return lists.find(l => l.ownerId === userId && l.listSlug === listSlug);
};
```

Or: `ListDetailsPage` can do the lookup inline from the `lists` array.

---

## Firestore Rules & Security

**No changes needed.** Existing rules already enforce:
- User can read/write only lists where `members array-contains uid`
- User can delete only if `ownerId === uid`

Lookup by slug doesn't change access control.

---

## Testing

### Unit/Component Tests
- **ListDetailsPage with valid list:** Renders list name, items, back button
- **ListDetailsPage with missing list:** Shows "List not found", redirects after 3 seconds
- **Back button:** Navigates to `/list-editor`
- **Item CRUD in detail view:** Create, edit, delete, mark done all work
- **Item modals:** All modals (save-to-catalog, picker, manage) open and close correctly
- **Shared list:** Detail view works for shared lists (not just owned)

### E2E Scenarios
1. **Navigate to detail view:** User on `/list-editor` clicks a list → navigate to `/list-editor/:userId/:listSlug` → correct list loads
2. **Item CRUD:** From detail view, create/edit/delete item → updates Firestore → UI reflects change
3. **Back navigation:** Click "Back to all lists" → navigate to `/list-editor` → see all lists
4. **Missing list:** Navigate to `/list-editor/:userId:nonexistent` → see 404 → redirected to `/list-editor`
5. **Shared list:** Click shared list → detail view loads with shared list's items
6. **URL encoding:** List with special chars (e.g., "My List!") → slug generated correctly → URL works

### Integration Tests
- `ListsContext.selectList()` sets `currentListId` correctly
- `ListOfItems` component renders for correct list ID
- Modals read `currentListId` and operate on correct list

---

## Edge Cases & Decisions

**1. What if list name changes after navigation?**
- URL remains the old slug
- `findListBySlug` won't find the list (slug changed)
- User sees 404 and is redirected
- **Decision:** This is acceptable; if list name changes, user can re-navigate from `/list-editor`
- **Alternative (not implemented):** Add redirect logic—if slug not found, search by listId instead (more complex)

**2. What if user loses access to a shared list while viewing detail?**
- List disappears from `lists` in `ListsContext`
- `findListBySlug` returns null
- User sees 404 and is redirected
- **Decision:** Acceptable; security rules prevent access anyway

**3. URL-safe slug edge case: empty name or only special chars**
- User tries to create list named "!!!???"
- Slug becomes empty string after cleaning
- **Decision:** Validate list name on creation to require at least 3 characters (already exists in `isNameTooShort()`)
- No additional validation needed

**4. Performance: finding list by slug on every detail view load**
- Search through `lists` array linearly
- Lists array is typically < 100 items per user
- **Decision:** Simple search is fast enough; no indexing needed

---

## Migration & Rollout

**Migration required for existing lists:**
- Existing lists don't have `listSlug` field
- On first load after deployment, `ListsContext` should generate slugs for any list without one
- OR: Firebase Cloud Function migration (safer, one-time)
- OR: Generate slug on-demand in `findListBySlug()` if missing

**Decision:** Generate slug on-demand for simplicity (add to helper function)

---

## Success Criteria

- ✓ Clicking a list navigates to `/list-editor/:userId/:listSlug`
- ✓ Detail view shows only that list's items
- ✓ Back button returns to `/list-editor`
- ✓ Missing/invalid list shows 404 + auto-redirect
- ✓ Slug collisions show error, force rename
- ✓ All item modals work on detail page
- ✓ Shared lists work (navigate to their detail view)
- ✓ E2E tests cover navigation flow
