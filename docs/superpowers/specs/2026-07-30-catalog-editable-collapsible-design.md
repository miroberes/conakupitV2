# Catalogue: editable entries, collapsible categories, role-gated permissions

Date: 2026-07-30

## Context

The item catalog (added in [2026-07-28-item-catalog-design.md](2026-07-28-item-catalog-design.md)) is currently read-only: `catalogItems` documents can be created but never updated or deleted, and `CatalogPickerModal` renders every category's items flat with no way to collapse them. GitHub issue [#40](https://github.com/miroberes/conakupitV2/issues/40) asks for the catalogue to be editable and its categories collapsible; sorting alphabetically is already implemented.

Making the catalogue editable surfaces a new problem: it's a single global collection shared by every authenticated user, with no ownership. Letting anyone edit or delete anyone else's entries isn't acceptable, so this spec also introduces lightweight per-item ownership and two account-level flags — an admin ("overlord") role that can moderate any entry, and a per-user `catalogEnabled` flag that can revoke a user's ability to add to or edit their own part of the catalogue.

## Scope

In scope:

- `catalogItems` documents gain a `createdBy` (uid) field, written on create.
- Users can edit (`text`, `category`) and delete catalogue items they created, via a new "manage catalogue" view.
- Categories are collapsible (default collapsed) in both `CatalogPickerModal` and the new manage view, via a shared `CategoryGroup` component.
- `users/{uid}` gains two optional fields: `role` (only meaningful value: `"admin"`) and `catalogEnabled` (boolean, default `true` when absent).
  - `role: "admin"` can edit/delete any catalogue item, regardless of `createdBy`.
  - `catalogEnabled: false` blocks a user from creating catalogue items or editing/deleting their own existing ones.
- Firestore rules enforce both the ownership check and the two role/flag fields; `role` and `catalogEnabled` become console-only writes (a user's own `users/{uid}` write is rejected if it touches those two keys).
- The existing `catalogItems` collection is cleared manually (Firebase console) before this ships, since current seed/production entries have no `createdBy`. This is an operational step, not part of the code change.

Out of scope (explicitly deferred, tracked as a follow-up issue):

- An in-app admin UI for granting/revoking `role` or toggling a user's `catalogEnabled`. For this version, both fields are set by hand in the Firestore console. There is no first-admin bootstrap flow in-app.
- Bulk catalogue moderation/search tooling beyond the per-category manage list.
- Any change to how items already added to a shopping list behave — list items store their own text and don't reference a catalog item id, so editing or deleting a catalogue entry never touches existing list items.

## Design

### 1. Data model

```
catalogItems/{itemId}
  text: string
  category: string
  createdAt: Timestamp
  createdBy: string        // uid, new field

users/{uid}
  email: string
  role?: "admin"            // new, optional — absent means regular user
  catalogEnabled?: boolean  // new, optional — absent/true means enabled, false means disabled
```

Firestore rules:

```
match /users/{uid} {
  allow read: if request.auth != null;
  allow create: if request.auth != null && request.auth.uid == uid
                && !('role' in request.resource.data)
                && !('catalogEnabled' in request.resource.data);
  allow update: if request.auth != null && request.auth.uid == uid
                && !request.resource.data.diff(resource.data).affectedKeys().hasAny(['role', 'catalogEnabled']);
}

match /catalogItems/{itemId} {
  function profile() {
    return get(/databases/$(database)/documents/users/$(request.auth.uid)).data;
  }
  function isAdmin() {
    return profile().role == 'admin';
  }
  function catalogEnabled() {
    return profile().catalogEnabled != false;
  }

  allow read: if request.auth != null;
  allow create: if request.auth != null && catalogEnabled()
                && request.resource.data.createdBy == request.auth.uid;
  allow update, delete: if request.auth != null
                && (isAdmin() || (catalogEnabled() && resource.data.createdBy == request.auth.uid));
}
```

The `users` rules keep today's behavior for the one field that already exists (`email`, self-editable via `upsertUserProfile`'s `setDoc(..., { merge: true })`) while making `role`/`catalogEnabled` immutable from the client — they can only be set directly in the Firestore console. Create and update are split (rather than one combined `allow write`, as today) because `resource` doesn't exist yet on a create, so `resource.data.diff(...)` isn't valid there; the create rule instead just rejects a first write that tries to set either field directly, which `upsertUserProfile` never does. The update rule's `diff().affectedKeys().hasAny(...)` is the same pattern already used on `lists` to protect `sharedWith`/`members` from non-owners — and works correctly against `upsertUserProfile`'s merge writes, since a merge that never mentions `role`/`catalogEnabled` never shows up as an affected key regardless of their current value.

### 2. Services

`src/services/catalog.real.js` / `catalog.mock.js` / `catalog.js`:

- `saveToCatalog(text, category, uid)` — signature gains `uid`, written as `createdBy`.
- New `updateCatalogItem(id, { text, category })` — `updateDoc` on `catalogItems/{id}` (real), matching mutation on `mockStore` (mock).
- New `deleteCatalogItem(id)` — `deleteDoc` (real) / map delete + topic publish (mock).

`src/services/auth.real.js` / `auth.mock.js` / `auth.js`:

- New `subscribeToUserProfile(uid, onNext)` — `onSnapshot` on `users/{uid}` (real) / subscribe to a mock topic keyed by uid (mock), yielding `{ email, role, catalogEnabled }`.

`src/services/mockStore.js`:

- Seeded catalogue items get `createdBy: aliceUid` (both seed items currently belong to no one; this makes them ownable/editable when testing as alice, and read-only-in-manage-view when testing as bob, since bob isn't the creator and isn't an admin).
- Mock `updateCatalogItem`/`deleteCatalogItem` do not re-check `createdBy`/`role`/`catalogEnabled` server-side — consistent with the rest of `mockStore`, which trusts the UI layer rather than re-implementing Firestore rules (e.g. list membership isn't re-validated in the mock either). UI-level gating (`canManageCatalogItem`) is what tests exercise.
- New `subscribeToUserProfile` mirrors `subscribeToLists`'s topic-based subscription pattern, keyed off `usersById`.

### 3. `AuthContext`

- Once `user` is set from `subscribeToAuthState`, also subscribes to that uid's profile via `subscribeToUserProfile`, storing `{ role, catalogEnabled }` in state (unsubscribes on logout, same lifecycle as the existing auth subscription).
- Exposes two new derived booleans: `isAdmin` (`role === 'admin'`) and `canEditCatalog` (`catalogEnabled !== false`).

### 4. `CatalogContext`

- `saveToCatalog(text, category)` internally passes `user.uid` through to the service call (no change to the function's public signature/callers).
- New `updateCatalogItem(id, { text, category })` and `deleteCatalogItem(id)`, both following the existing `saveToCatalog` try/catch → `catalogError` pattern.
- New `canManageCatalogItem(item)` helper: `isAdmin || (canEditCatalog && item.createdBy === user.uid)` (reads `isAdmin`/`canEditCatalog` from `useAuth()`).

### 5. Shared `CategoryGroup` component

New `src/components/modals/CategoryGroup.jsx`: a collapsible section — heading row (category name + chevron icon, click toggles), starts collapsed, renders `children` only when expanded. Local `useState` for open/closed; no persistence across mounts (reopening a modal always starts collapsed again, matching the "default collapsed" decision). Used by both `CatalogPickerModal` and the new `CatalogManageModal` so the collapse interaction and styling exist in exactly one place.

### 6. `CatalogPickerModal` changes

- Replace the current flat `<div>` per category with `CategoryGroup`.
- Add a "Spravovať katalóg" (`catalog.manage`) link/button near the existing close button. Clicking it closes the picker (`onClose`) and opens the new manage modal (handled in `ListEditorPage`, see section 8).

### 7. New `CatalogManageModal`

New `src/components/modals/CatalogManageModal.jsx`:

- Lists all `catalogItems` grouped by category via `CategoryGroup` (same grouping/sorting helper as the picker — extracted to a small shared util so both modals sort identically).
- Every item renders its `text`; if `canManageCatalogItem(item)` is true, it also renders edit and delete icon buttons — otherwise the row is plain read-only text (this is the "all items visible, only your own are editable" behavior; an admin sees edit/delete on every row).
- Edit: clicking the edit icon swaps that row for an inline form (text input + category input, pre-filled), with save/cancel actions. Save calls `updateCatalogItem(id, { text, category })`; cancel reverts without saving. Only one row can be in edit mode at a time.
- Delete: clicking the delete icon opens `DeleteModal` for confirmation. `DeleteModal` gains a plain `caption` prop (a string) as a third alternative to its existing `listItemDeleting`/`listDeleting` props, so it can be reused here without needing a list-item-shaped object. Confirming calls `deleteCatalogItem(id)`.
- If `catalogEnabled` is false for the current user, a short inline note (`catalog.manageDisabled`) explains why their own items (if any) can't be edited — the edit/delete icons simply don't render for those rows (covered by `canManageCatalogItem` already returning `false`), the note just explains the state rather than leaving it silent.

### 8. Wiring in `ListEditorPage`

- New state: `isCatalogManageVisible`.
- `handleOpenCatalogManage` (called from the picker's manage link): closes the picker, opens the manage modal.
- `handleCloseCatalogManage`: closes the manage modal. Closing manage returns to the list page — it does not reopen the picker.
- If `canEditCatalog` is `false`, `handleSaveToCatalog`'s trigger points (mark-done, delete) skip opening `SaveToCatalogModal` entirely, since the user has no permission to create an entry — avoids showing a save prompt that would just fail.

### 9. i18n

New keys in both `src/locales/sk.json` and `src/locales/en.json`: `catalog.manage` (manage link text), `catalog.manageTitle` (manage modal heading), `catalog.edit` / `catalog.delete` (icon alt text), `catalog.manageDisabled` (explanatory note for disabled users). Follows the existing flat-key convention already used for `catalog.*` strings.

### 10. Testing

New/updated Vitest/RTL tests:

- `CatalogContext`: `updateCatalogItem`/`deleteCatalogItem` call the service and surface `catalogError` on failure (mirrors existing `saveToCatalog` tests); `canManageCatalogItem` covers all four cases (owner+enabled, owner+disabled, admin+not-owner, neither).
- `AuthContext`: `isAdmin`/`canEditCatalog` derive correctly from a subscribed profile, including the "field absent" default-enabled case.
- `CategoryGroup`: starts collapsed; clicking the header toggles children visibility.
- `CatalogPickerModal`: categories render collapsed by default and expand on click; the manage link calls the provided handler.
- `CatalogManageModal`: read-only rendering for non-manageable items; edit/delete icons render only when `canManageCatalogItem` is true; inline edit flow calls `updateCatalogItem` with the edited values and exits edit mode; delete flow opens `DeleteModal` and calls `deleteCatalogItem` on confirm.
- `mockStore`: seeded items carry `createdBy`; `updateCatalogItem`/`deleteCatalogItem` mutate the map and publish to `catalogTopic`; `subscribeToUserProfile` yields the expected shape.

New/updated Playwright e2e (extends or sits alongside `e2e/delete-and-catalog-prompt.spec.js`): open the manage view from the picker, edit an owned item's text and confirm it reflects in the picker, delete an owned item with confirm, and confirm a non-owned item renders without edit/delete controls (using the two seeded mock accounts, alice as owner / bob as viewer).

## Verification

- `npm run lint`, `npm run build`, `npm run test`, `npm run test:e2e` all pass.
- Manual smoke test against the real `conakupit-v2` project: after manually clearing `catalogItems` and deploying rules, confirm categories collapse/expand in both modals; save a new item and confirm you can edit/delete it via the manage view; confirm a second account cannot edit/delete the first account's item but can still see it read-only; set `catalogEnabled: false` on an account in the console and confirm the save-to-catalog prompt no longer appears and existing owned items lose their edit/delete controls; set `role: "admin"` on an account and confirm it can edit/delete any item.
