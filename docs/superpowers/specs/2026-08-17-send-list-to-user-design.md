# Send a list to another user

Date: 2026-08-17

## Context

Issue #205: "add possibility to copy or move a list to another user." The list owner should be able to "send" one of their shopping lists to another user, like sending a recipe — the recipient can accept or decline. On accept, a brand-new list (owned by the recipient) is created with the same items and categories, and those items also get added to the recipient's own catalog. This is distinct from the existing `ShareListModal` flow (`list.share` / `shareList`), which adds a member to the *same* live list; sending creates an independent copy and requires recipient consent.

Clarified during brainstorming:
- The thing being sent is a shopping list (`lists/{listId}`), not a catalog category.
- Always a copy — the sender's original list is untouched regardless of what the recipient does.
- Recipient is identified by email, reusing the existing `findUserByEmail` lookup already used by `ShareListModal`.
- Pending invites surface as a section on the list overview page (`ListEditorPage`), not a separate route.
- The send captures a snapshot of the list's contents at send time (item text + category name), not a live reference — the recipient has no read access to the sender's list until/unless they become a member some other way, and the source list could change or be deleted before the recipient responds.
- The recipient's copy is a fresh start: all items undone, no notes, no `doneBy`/`undoneBy` history.

## Scope

In scope:
- A "Send list" action on `ListDetailsPage` (owner-only, next to the existing Share/Edit/Delete icons) that snapshots the current list's items and creates a `listSends` document addressed to a recipient's email.
- A "Pending list invites" section on `ListEditorPage` listing incoming `pending` sends for the current user, each with Accept/Decline.
- On accept: one write batch that creates the new list (owned by the recipient), creates its items (category resolved/created under the recipient's own catalog, same rule as saving an item to catalog), adds any of those items not already in the recipient's catalog, and flips the `listSends` doc to `accepted`.
- On decline: flips the `listSends` doc to `declined`. Nothing else happens.
- Firestore rules for the new `listSends` collection.

Out of scope (explicit, confirmed with user):
- Any sender-side visibility into a send's status (no "pending"/"accepted"/"declined" indicator, no outbox). Fire-and-forget from the sender's perspective.
- Cancelling a pending send.
- Any list-name deduplication beyond what `ListEditorPage`'s existing manual-create flow already does (slug-collision check); a same-named list can exist alongside the received one.
- Moving/deleting the original list — issue title says "copy or move" but the confirmed behavior is always-copy.
- Notifying the recipient outside of the in-app pending-invites section (no push/email notification).

## Data model

New top-level collection:

```
listSends/{sendId}
  fromUid: string
  fromNickname: string             ← denormalized, display-only (like item.doneBy's nickname pattern)
  toUid: string
  listName: string                 ← copied verbatim from the source list at send time
  items: { text: string, categoryName: string|null }[]   ← snapshot; categoryName is the source
                                       category's display name, or null for an uncategorized item
                                       ("Nezaradené" items — see reserved-category handling below)
  status: "pending" | "accepted" | "declined"
  createdAt: Timestamp
  respondedAt: Timestamp | null
```

No document is ever deleted; resolved (`accepted`/`declined`) sends are simply excluded by the `status == "pending"` query that feeds the pending-invites section. Volume is low enough (one doc per send, one-time) that this needs no cleanup job.

## Firestore rules

```
match /listSends/{sendId} {
  allow read: if request.auth != null &&
    (request.auth.uid == resource.data.fromUid || request.auth.uid == resource.data.toUid);

  allow create: if request.auth != null
    && request.resource.data.fromUid == request.auth.uid
    && request.resource.data.status == "pending"
    && request.resource.data.toUid != request.auth.uid;

  allow update: if request.auth != null
    && request.auth.uid == resource.data.toUid
    && resource.data.status == "pending"
    && request.resource.data.status in ["accepted", "declined"]
    && request.resource.data.diff(resource.data).affectedKeys().hasOnly(["status", "respondedAt"]);

  allow delete: if false;
}
```

`toUid != request.auth.uid` on create mirrors `share.cannotShareWithSelf`'s existing client-side check (`shareList` in `ListsContext.jsx`) — enforced here too since this is a new write path.

## Services

New `src/services/listSends.js` (real + mock, following the existing `catalog.js`/`lists.js` split-by-implementation pattern):

- `subscribeToIncomingListSends(uid, onNext, onError)` — `where("toUid", "==", uid).where("status", "==", "pending")`, ordered by `createdAt`.
- `createListSend(fromUid, fromNickname, toUid, listName, items)` — `addDoc` into `listSends` with `status: "pending"`, `createdAt: serverTimestamp()`, `respondedAt: null`.
- `declineListSend(sendId)` — `updateDoc` setting `status: "declined"`, `respondedAt: serverTimestamp()`.
- `acceptListSend(sendId, resolvedItems, uid, listName, listSlug)` — single `writeBatch`:
  - pre-generate a ref for the new list (`doc(collection(db, "lists"))`), `batch.set` with `ownerId: uid, members: [uid], sharedWith: {}, listName, listSlug, createdAt: serverTimestamp()`
  - for each `resolvedItems` entry (`{ text, categoryId }`, already resolved client-side — see below), pre-generate a ref under `lists/{newListId}/items` and `batch.set` with `listItemText: text, listItemDone: false, createdAt: serverTimestamp(), createdBy: uid`, plus `categoryId` if present
  - `batch.update` on `listSends/{sendId}`: `status: "accepted", respondedAt: serverTimestamp()`
  - returns the new list's id (not currently needed by the caller, but cheap to expose)

Category and catalog-item creation happen *before* this batch (see below), using the already-existing `CatalogContext` primitives — they're reads/creates against `catalogCategories`/`catalogItems`, a separate collection from the batch above, so they can't be folded into the same batch alongside the category-existence check (that check is a read, and Firestore batches can't read).

## Orchestration (page level)

Both the send and accept flows touch both `ListsContext` and `CatalogContext`, so — matching the existing pattern where `ListDetailsPage` already composes both contexts directly for the save-to-catalog prompt (`saveToCatalog`, `resolveOwnCategoryId` called from the page, not from `ListsContext`) — this orchestration lives in the pages, not inside either context.

**Sending** (`ListDetailsPage.jsx`, new `SendListModal` opened via a new owner-only `IconButton` next to Share):
1. Build the snapshot from `items` (already loaded for the open list) and `categories` (from `useCatalog()`): for each item, `categoryName = categories.find(c => c.id === item.categoryId)?.name ?? null`.
2. Look up the recipient via `findUserByEmail` (same helper `shareList` already uses), same "not found" / "can't send to self" errors as `ShareListModal`.
3. Call `createListSend(user.uid, profile.nickname, invitee.uid, list.listName, snapshotItems)`.

**Accepting** (`ListEditorPage.jsx`, new pending-invites section):
1. For each item in the invite's `items`, resolve a `categoryId`: `null` if `categoryName` is `null`; otherwise `await resolveOwnCategoryId(categoryName)` (from `useCatalog()`) — this creates-or-reuses a *personal* category for the current user, exactly like the existing single-item catalog-save flow, and already guards against the reserved "Nezaradené" name via `assertNotReserved`.
2. For each item, if `!isInCatalog(text)` (from `useCatalog()`), call `saveToCatalog(text, categoryName)` — skipped for `categoryName === null` items, matching today's rule that catalog entries always need a category.
   - Note: `saveToCatalog` internally calls `resolveOwnCategoryId` again — a second lookup/create for the same name. Harmless (idempotent: finds the just-created category) but worth a comment in the implementation rather than "fixing" by threading the id through, since `saveToCatalog`'s public signature (name in, not id) is shared with `SaveItemToCatalogModal` and changing it is out of scope here.
3. Compute the new list's slug: `slugify(invite.listName)`, disambiguated with the same `hasSlugCollision` check `ListEditorPage`'s manual create flow already uses (against the *recipient's own* `lists`, from their own `useLists()`).
4. Call the new `ListsContext.acceptListSend(sendId, resolvedItems, listName, listSlug)`, which fills in `user.uid` from its own `useAuth()` and wraps the service's `acceptListSend(sendId, resolvedItems, uid, listName, listSlug)` batch call. The new list and its items appear via the existing `subscribeToLists`/`subscribeToItems` snapshots — no manual state sync needed.

**Declining**: `ListsContext.declineListSend(sendId)` → service call, no further handling; the invite disappears from the pending list via the live `status == "pending"` query.

`ListsContext` gains: `incomingListSends`, `acceptListSend`, `declineListSend`, and a `sendList(toEmail, snapshotItems)`-style wrapper around `createListSend` (resolving the email the same way `shareList` does, so `ListDetailsPage` doesn't duplicate that lookup/error logic).

## UI

- New `SendIcon` in `src/components/ui/icons.jsx` (paper-plane glyph, following the existing icon components' `<svg {...base} {...props}>` shape).
- New `SendListModal.jsx` (`src/components/modals/`), structurally close to `ShareListModal.jsx` minus the members list: an email `Input`, a submit `Button` (`share.sendInvite`-style label), and the same inline error rendering.
- New `IncomingListSends.jsx` (or a section inline in `ListEditorPage.jsx`, decided during implementation based on size) rendered above `ListOfLists` when `incomingListSends.length > 0`: one row per invite — `fromNickname` + `listName`, Accept/Decline buttons. Hidden entirely when there are no pending invites (no empty state needed).

## Locale keys

New keys in both `sk.json`/`en.json` (parity enforced by the existing `locales.test.js`):
- `list.send`: "Poslať zoznam" / "Send list" (icon button `altName`)
- `share.sendInvite`: "Poslať" / "Send" (submit button in `SendListModal`; on success the modal just closes and clears the input, matching `ShareListModal`'s existing pattern — no separate success-toast key needed)
- `listSends.pendingTitle`: "Čakajúce pozvánky" / "Pending invites"
- `listSends.from`: "od {{nickname}}" / "from {{nickname}}"
- `listSends.accept`: "Prijať" / "Accept"
- `listSends.decline`: "Odmietnuť" / "Decline"

## Testing

- `listSends.mock.js` / real service: unit-testable in isolation like `lists.real.test.js` covers `findUserByEmail`/`shareList` today — cover `createListSend`, `acceptListSend`'s batch shape, `declineListSend`.
- `ListsContext.test.jsx`: `sendList` resolves the recipient and surfaces "not found"/"can't send to self" errors identically to `shareList`'s existing tests; `acceptListSend`/`declineListSend` delegate correctly.
- `SendListModal.test.jsx`: mirrors `ShareListModal.test.jsx` minus the members-list assertions.
- New `IncomingListSends.test.jsx` (or inline in `ListEditorPage.test.jsx`): renders one row per pending invite, hidden when empty, Accept/Decline call the right handlers with the right `sendId`.
- `ListEditorPage.test.jsx`: accept handler resolves categories, dedupes catalog items via `isInCatalog`, computes a collision-safe slug, and calls `acceptListSend` with the resolved items.
- `firestore.rules` test (`npm run test:rules`): a sender can create a `pending` send to someone else but not to themselves; only `toUid` can transition `pending → accepted/declined`; `fromUid`/items/`listName` can't be altered on update; a third party can't read someone else's send.
- e2e (`e2e/*.spec.js`): alice sends a list to bob, bob sees the pending invite, accepts it, and both the new list and its catalog entries appear for bob — matching the coverage level of prior cross-context features (e.g. sharing).

## Rollout

Normal PR: lint + build on CI. Deploys `firestore.rules` alongside the app (existing `deploy.yml` behavior on push to `main`) — no special ordering concern since the new collection has no prior data or readers. Per standing project practice, bump `package.json`'s version in this PR.
