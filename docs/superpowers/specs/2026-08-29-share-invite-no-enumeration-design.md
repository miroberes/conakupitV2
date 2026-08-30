# Share-by-invite, no account enumeration — design

**Issue:** #43 (confirm the share recipient) — reframed.
**Supersedes:** PR #237 / branch `issue-43-confirm-share-recipient`. That PR added a
client-side `findUserByEmail` confirm step that resolved a typed email to an
account and displayed its nickname. That makes a pre-existing weakness
convenient: any authenticated user could already enumerate `users` by email and
read nicknames (Firestore rule `allow read: if request.auth != null` plus the
`where("email","==",…)` query in `findUserByEmail`). #237 surfaced the
email→nickname correlation directly in the product UI.

## Goal

The person sharing a list must **never learn whether a typed email address
belongs to a registered account**, and must never be able to correlate an email
to a nickname or any other identifying data. Bulk enumeration of the `users`
collection must be impossible.

Chosen mechanism: **email-addressed invites that the recipient claims after
authentication.** The recipient's client resolves invites addressed to its own
`request.auth.token.email` (the app runs no email-verification step — see
Residual risk); the sharer performs no lookup and receives no success/failure
signal tied to account existence. A typo produces an invite that is simply
never claimed — no stranger is added, nothing is revealed.

`findUserByEmail` is deleted. Both email-addressed flows are converted:

- **collaborate-share** (`shareList`) — currently resolves email→uid, then the
  owner writes `sharedWith`/`members` directly, instantly adding the person.
- **copy-send** (`sendList`) — currently resolves email→uid, then writes a
  `listSends` doc keyed by `toUid`. Already accept-gated, but still leaks
  existence via the lookup.

## Non-goals

- Rate-limiting exact-address guessing. Irrelevant once no client-side lookup
  exists — there is nothing to probe.
- Migrating in-flight pending `listSends`. Per decision, those are dropped at
  deploy (pending count to be checked and recorded first).
- Cleaning up `accepted`/`declined` invite docs. Left as audit rows; a TTL or
  sweep is a possible future follow-up.
- Email-change flow. The app has none; `toEmailKey` on existing data is stable.

## Data model

### `src/utils/email.js` (new)

```js
export const normalizeEmailKey = (email) => email.trim().toLowerCase();
```

Rules equivalent: `request.auth.token.email.lower()`. Firebase Auth tokens carry
no surrounding whitespace, so rules need no trim. Every rule using it first
guards `request.auth.token.email is string`.

### `listInvites/{inviteId}` (new collection) — collaborate-share invite

```
inviteId = "{listId}_{toEmailKey}"
```

Deterministic id so the recipient's `lists` self-join rule can reconstruct the
path with no id passed to it. `listId` is a 20-char Firestore auto-id containing
no `_`, so the separator is unambiguous. The composite id never matches the
reserved `__.*__` pattern.

| field          | type      | notes                                                    |
| -------------- | --------- | -------------------------------------------------------- |
| `listId`       | string    |                                                          |
| `listName`     | string    | display for the recipient's pending-invite UI           |
| `fromUid`      | string    | == creator uid                                           |
| `fromNickname` | string    | display for the recipient                               |
| `toEmailKey`   | string    | `normalizeEmailKey(typed address)`; only addressing data |
| `status`       | string    | `"pending" \| "accepted" \| "declined"`                  |
| `createdAt`    | timestamp | `serverTimestamp()`                                      |
| `respondedAt`  | timestamp \| null | set on accept/decline                            |

Re-inviting the same address to the same list reuses the id. A plain `setDoc`
over an existing doc would route through the addressee-only `update` rule, so
`createListInvite` first queries the sharer's own invites for the list
(`where("listId") && where("fromUid" == self)` — the read shape the rules
permit) and, if it finds a `declined`/`accepted` doc for that address, deletes
it before writing a fresh `pending` one. An already-`pending` invite is left
untouched (re-send is a no-op). Only `create`/`delete` are permitted for the
sharer — no `update` path for them.

### `listSends/{sendId}` — re-keyed

`toUid` field removed; `toEmailKey` added (`normalizeEmailKey`). All other fields
unchanged. `createListSend` signature: `(fromUid, fromNickname, toEmailKey,
listName, items)`.

### `users/{uid}` — unchanged shape, locked reads

No field changes. `allow read` splits into `allow get: if request.auth != null;`
with **no `list` rule**. `findUserByEmail` (the only `users` query in the app) is
deleted; `fetchNicknames`, `subscribeToUserProfile`, and the rules' `isListmateOf`
all read by exact uid and are unaffected.

## Security rules (`firestore.rules`)

### `users/{uid}`

```
- allow read: if request.auth != null;
+ allow get: if request.auth != null;
+ // no list rule — the collection is not queryable by clients
```

### `nicknames/{key}`

```
- allow list: if request.auth != null;
+ allow list: if false;
```

Closed as part of this change: `nicknames` `list` + `users` `get` compose into
exactly the account-enumeration capability (nickname→uid→email) this feature
removes. `get` stays public for the signup-time availability check, and
uniqueness still holds via the exact-key `get` + `resource == null` create guard,
which needs no `list`.

### `listInvites/{inviteId}`

```
function inviteEmailKey() {
  return request.auth.token.email is string
    ? request.auth.token.email.lower() : "";
}
function validInviteShape() {
  return request.resource.data.listId is string
    && request.resource.data.listName is string
    && request.resource.data.fromNickname is string
    && request.resource.data.toEmailKey is string
    && request.resource.data.createdAt is timestamp
    && request.resource.data.respondedAt == null;
}

allow create: if request.auth != null
  && request.resource.data.fromUid == request.auth.uid
  && request.resource.data.status == "pending"
  && inviteId == request.resource.data.listId + "_" + request.resource.data.toEmailKey
  && request.resource.data.toEmailKey != inviteEmailKey()          // no self-invite
  && get(/databases/$(database)/documents/lists/$(request.resource.data.listId)).data.ownerId == request.auth.uid
  && validInviteShape();

allow read: if request.auth != null
  && ( resource.data.fromUid == request.auth.uid
    || resource.data.toEmailKey == inviteEmailKey() );

allow update: if request.auth != null
  && resource.data.toEmailKey == inviteEmailKey()
  && resource.data.status == "pending"
  && request.resource.data.status in ["accepted", "declined"]
  && request.resource.data.diff(resource.data).affectedKeys().hasOnly(["status", "respondedAt"]);

allow delete: if request.auth != null && resource.data.fromUid == request.auth.uid;
```

The `create` self-invite guard uses `!=` against `inviteEmailKey()`, which is
`""` when the token has no email — a `toEmailKey` of `""` would already fail
`inviteId == listId + "_" + ""` in practice only if someone crafted it, and the
list-owner `get()` still gates it. Acceptable.

### `lists/{listId}` update rule

The existing rule front-guards `request.auth.uid in resource.data.members`. The
self-joiner is not yet a member, so that guard moves inside the existing branch:

```
function isSelfJoinViaInvite() {
  let key = request.auth.token.email is string ? request.auth.token.email.lower() : "";
  let inviteId = listId + "_" + key;
  let invitePath = /databases/$(database)/documents/listInvites/$(inviteId);
  return key != ""
    && exists(invitePath)
    && get(invitePath).data.status == "pending"
    && get(invitePath).data.fromUid == resource.data.ownerId
    && !(request.auth.uid in resource.data.members)
    && request.resource.data.members.removeAll(resource.data.members) == [request.auth.uid]
    && resource.data.members.removeAll(request.resource.data.members).size() == 0
    && request.resource.data.sharedWith.diff(resource.data.sharedWith).affectedKeys().hasOnly([request.auth.uid])
    && request.resource.data.sharedWith[request.auth.uid] == true
    && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['members', 'sharedWith']);
}

allow update: if request.auth != null
  && (
    ( request.auth.uid in resource.data.members
      && ( resource.data.ownerId == request.auth.uid || isSelfLeave() ) )
    || isSelfJoinViaInvite()
  );
```

`removeAll` on both sides asserts the members diff is exactly `+[uid]` (no
removals, one addition).

### `listSends/{sendId}`

```
function sendEmailKey() {
  return request.auth.token.email is string ? request.auth.token.email.lower() : "";
}

allow read: if request.auth != null &&
  ( request.auth.uid == resource.data.fromUid
    || resource.data.toEmailKey == sendEmailKey() );

allow create: if request.auth != null
  && request.resource.data.fromUid == request.auth.uid
  && request.resource.data.status == "pending"
  && request.resource.data.toEmailKey != sendEmailKey()
  && validListSendShape();          // shape fn gains `toEmailKey is string`

// The current create rule also has `request.resource.data.toUid != request.auth.uid`
// in its body — that line is replaced by the `toEmailKey != sendEmailKey()` guard above.

allow update: if request.auth != null
  && resource.data.toEmailKey == sendEmailKey()
  && resource.data.status == "pending"
  && request.resource.data.status in ["accepted", "declined"]
  && request.resource.data.diff(resource.data).affectedKeys().hasOnly(["status", "respondedAt"]);

allow delete: if false;
```

## Client

### Services

**New `src/services/listInvites.real.js` / `.mock.js` / `listInvites.js` facade**
(mirrors the `listSends` trio):

- `createListInvite(listId, listName, fromUid, fromNickname, toEmailKey)` —
  `setDoc(doc(db, "listInvites", ${listId}_${toEmailKey}), { …, status: "pending",
  createdAt: serverTimestamp(), respondedAt: null })`
- `subscribeToIncomingListInvites(emailKey, onNext, onError)` —
  `where("toEmailKey","==",emailKey)`, `where("status","==","pending")`; sort
  client-side by `createdAt` ascending (same helper shape as
  `subscribeToIncomingListSends`)
- `acceptListInvite(inviteId, listId, uid, alreadyMember)` — when already a
  member, just `update(listInvites/{inviteId}, {status:"accepted", …})`;
  otherwise `writeBatch`: `update(lists/{listId}, { members: arrayUnion(uid),
  [sharedWith.{uid}]: true })` + `update(listInvites/{inviteId}, { status:
  "accepted", respondedAt: serverTimestamp() })`
- `declineListInvite(inviteId)` — `update` status→declined + respondedAt

There is no `subscribeToOutgoingListInvites` or `revokeListInvite`: the sender
has no view of, or control over, an invite after sending it (see Residual
risk — decline oracle).

**`src/services/listSends.real.js` / `.mock.js`:**

- `createListSend` param `toUid` → `toEmailKey`; doc field likewise
- `subscribeToIncomingListSends(emailKey, onNext, onError)` — `where("toEmailKey",
  "==", emailKey)`
- `acceptListSend` / `declineListSend` unchanged (keyed by `sendId`)

**`src/services/mockStore.js`:** add a `listInvitesById` map with the same
deterministic-id + `toEmailKey` semantics; add `credentialsByEmail`-based email
key resolution for sends. Remove `findUserByEmail` and its PR #237 `nickname`
addition. Remove `findUserByEmail` from `lists.real.js`, `lists.mock.js`,
`lists.js`.

### `src/contexts/ListsContext.jsx`

- Remove `findUserByEmail` import and `lookupInvitee`.
- `shareList(listId, email)`:
  - client pre-check `normalizeEmailKey(email) === normalizeEmailKey(user.email)`
    → `setListsError(t("share.cannotShareWithSelf"))`, return
  - `await createListInvite(listId, currentListName, user.uid, profile.nickname,
    normalizeEmailKey(email))`
  - guard `profile?.nickname` like `sendList` already does
- `sendList(...)`: drop `findUserByEmail`; same self-check; pass
  `normalizeEmailKey(email)` to `createListSend`.
- Incoming-sends effect: key subscription on `user.email` instead of `user.uid`;
  pass `normalizeEmailKey(user.email)`.
- New `incomingListInvites` state + effect (keyed on `user.email`), reset to `[]`
  on logout — same pattern as `incomingListSends`.
- New `acceptListInvite(invite)` / `declineListInvite(inviteId)` context methods;
  `acceptListInvite` calls the service with `(invite.id, invite.listId,
  user.uid, alreadyMember)` where `alreadyMember = Boolean(lists[invite.listId])`.
- Expose `incomingListInvites`, `acceptListInvite`, `declineListInvite`; drop
  `lookupInvitee` from the value object.

### UI

**`src/components/modals/ShareListModal.jsx`**

- Remove `onLookupInvitee` prop. Confirm step is local state, no async:
  email input → on submit, `setPendingEmail(email.trim())` →
  render "`{t("share.confirmSharePrompt", { email })}`" + Back / Send →
  Send calls `onShare(listId, pendingEmail)`. On success the step clears back
  to an empty field — the sender is shown nothing about the invite afterwards.
- No outgoing/pending-invites section: the sender has no post-send view.

**`src/components/modals/SendListModal.jsx`**

- Remove `onLookupInvitee`; same local echo-confirm shape as ShareListModal
  (`t("share.confirmSendPrompt", { email })`).

**`src/components/lists/IncomingListInvites.jsx` (new)**

Sibling of `IncomingListSends.jsx`, simpler — a collaborate invite has no
`items`, so no expandable preview. Each row: "`{t("listInvites.from", {
nickname, listName })}`" + `Prijať` / `Odmietnuť` → `onAccept(invite)` /
`onDecline(invite.id)`. Rendered in `ListEditorPage.jsx` adjacent to
`<IncomingListSends>`.

**i18n (`src/locales/en.json`, `src/locales/sk.json`)**

- Rework `share.confirmSharePrompt` / `share.confirmSendPrompt` to interpolate
  `{email}` instead of `{nickname}`; drop the now-unused `ConfirmEmail`
  sub-line rendering in both modals.
- New: `listInvites.pendingTitle`, `listInvites.from`, `listInvites.accept`,
  `listInvites.decline` (recipient-side incoming list).

### `deleteList`

Extend to batch-delete `listInvites` where `listId == deleted list` (owner-only,
cheap, avoids orphan rows). Query + `writeBatch` delete alongside the existing
list deletion.

## Migration / deploy

- No migration script.
- Before deploy: record the count of `status == "pending"` `listSends` docs in
  prod (`npm run backup:firestore` snapshot is enough to inspect). These become
  unreachable after the re-key — acceptable per decision; senders re-send.
- `listInvites` is new — nothing to backfill.

## Tests

### `firestore-tests/rules.test.mjs`

New `describe` blocks, using `testEnv.authenticatedContext(uid, { email })`:

- **`listInvites` create** — owner of `listId` with matching `inviteId` and a
  non-self `toEmailKey` succeeds; non-owner fails; `inviteId` not equal to
  `listId + "_" + toEmailKey` fails; `toEmailKey == own token email` fails;
  `status != "pending"` fails.
- **`listInvites` read** — `fromUid` reads own; addressee (matching token email)
  reads; unrelated uid / wrong token email fails; query by `toEmailKey ==
  myKey` succeeds, by someone else's key fails.
- **`listInvites` update** — addressee flips `pending → accepted` /
  `pending → declined`; non-addressee fails; changing any other key fails;
  second transition from non-`pending` fails.
- **`listInvites` delete** — `fromUid` deletes; addressee cannot.
- **`lists` self-join** — addressee with a matching pending invite adds exactly
  self to `members` + `sharedWith[self] == true` and succeeds; fails when the
  invite is `accepted`/absent, when `fromUid != ownerId`, when the diff removes
  another member or touches another field, when the joiner is already a member.
- **`listSends` re-key** — recipient identified by token email claims (read +
  `pending → accepted`); `toEmailKey == own token email` on create fails;
  `fromUid` still reads own.
- **`users`** — `get` by uid succeeds for any authed user; a collection query
  (`list`) fails.

### Unit / component (Vitest)

- `src/services/listInvites.real.test.js` — each function's Firestore calls
  (mirrors `listSends.real.test.js`).
- `src/services/mockStore.test.js` — invite create/accept/decline semantics
  (incl. re-invite after decline); **delete the `findUserByEmail` tests**.
- `src/contexts/ListsContext.test.jsx` — `shareList` creates an invite (not a
  direct member write); self-address rejected; `sendList` passes an email key;
  `incomingListInvites` subscription populates; `acceptListInvite` /
  `declineListInvite` call through. Remove `findUserByEmail` mock and its cases.
- `src/components/modals/ShareListModal.test.jsx` — echo confirm (no async
  lookup), Back returns to input, Send calls `onShare`.
- `src/components/modals/SendListModal.test.jsx` — echo confirm shape; no
  lookup call.
- `src/components/lists/IncomingListInvites.test.jsx` (new) — renders rows,
  accept/decline callbacks.

### e2e (`e2e/`)

- Extend `e2e/send-list.spec.js` (or a new `share-list.spec.js`) with two mock
  accounts: A shares a list with B by email → B sees an incoming collaborate
  invite → B accepts → the list appears in B's list-of-lists and B can edit
  items. A typo'd address produces no invite for anyone and no error revealing
  existence.
- Update the existing copy-send e2e for the `toEmailKey` path.

## Housekeeping

- `CLAUDE.md` — Firestore data-model section: add `listInvites/{inviteId}`,
  note `listSends` is keyed by `toEmailKey`, note `users` reads are `get`-only
  (no client queries), note `findUserByEmail` removed.
- Version bump: patch, `0.25.5 → 0.25.6`, in this PR (pull `main` fresh before
  bumping). `main` was never at `0.25.6` — PR #237 was closed unmerged.
- New branch off fresh `main`. PR #237 / branch
  `issue-43-confirm-share-recipient` is superseded — close PR #237 in favor of
  this one, referencing issue #43.

## Residual risk

An attacker who already knows a target's exact registered email and that the
target uses the app gains nothing new: they can send an invite (as anyone
could), and learn nothing about whether it was received unless the target
accepts. No nickname, name, or existence bit is returned to the sharer at any
point. The `users` collection is no longer queryable.

The **decline oracle is closed**: there is no sender-side view of outgoing
invites (the `subscribeToOutgoingListInvites` service, the
`useOutgoingListInvites` hook, and the Share modal's pending-invites section
were removed), so a recipient declining changes nothing the sender can see. The
declined invite doc still carries `status: "declined"` and remains readable by
`fromUid` at its deterministic `{listId}_{email}` path, but no product code
reads it — extracting the bit now requires scripting directly against Firestore
*and* already knowing the list's random id. Invites are fire-and-forget; there
is no revoke (a mistyped invite is simply never claimed, and `deleteList`
still cascade-deletes a list's invites).

One residual point, accepted:

- **No email verification.** The rules match the raw
  `request.auth.token.email`; the app performs no email-verification step, so
  any "verified email" framing is aspirational. The residual threat is a user
  registering an account on an address they don't own and pre-claiming
  (squatting) an invite sent to that *unregistered* address; Firebase Auth
  blocks signup on an already-registered address, so a real account holder is
  unaffected. This is unchanged from the prior model.
