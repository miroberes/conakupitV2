# Share-by-invite, no account enumeration — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace client-side email→account resolution in the share/send flows with email-addressed invites the recipient claims after auth, so a sharer never learns whether an address is registered.

**Architecture:** A new `listInvites/{listId}_{toEmailKey}` collection holds pending collaborate-share invites; the recipient's client queries it by its own `request.auth.token.email` and, on accept, self-joins the list via a new `lists` update-rule branch that reconstructs the deterministic invite id. The copy-send `listSends` collection is re-keyed `toUid`→`toEmailKey` the same way. `findUserByEmail` is deleted and the `users` collection is locked to get-by-uid.

**Tech Stack:** Firebase Firestore + security rules (`rules_version = '2'`), `@firebase/rules-unit-testing` + Vitest for rules tests, React 18 + styled-components, react-i18next, Playwright for e2e.

**Spec:** `docs/superpowers/specs/2026-08-29-share-invite-no-enumeration-design.md`

## Global Constraints

- All user-facing strings are Slovak; add every key to **both** `src/locales/sk.json` and `src/locales/en.json`.
- Styles use `styled-components`; colors/spacing come from `src/theme.js` — never hardcode.
- No Cloud Functions. All enforcement is in `firestore.rules`.
- ESLint airbnb + prettier must pass (`npm run lint`).
- Unit/component tests live beside their source as `*.test.{js,jsx}`; run with `npm test`.
- Rules tests live in `firestore-tests/rules.test.mjs`; run with `npm run test:rules` (needs a JDK on PATH).
- e2e specs live in `e2e/*.spec.js`; run with `npm run test:e2e`.
- Version bump this PR: `0.25.6 → 0.25.7` in `package.json`. Pull `main` fresh immediately before editing the version line (parallel branches collide on the same target otherwise).
- Branch: `issue-43-share-invite-no-enumeration`, already created off fresh `origin/main`. The spec is already committed on it.
- `normalizeEmailKey(email)` === `email.trim().toLowerCase()`. Rules equivalent is `request.auth.token.email.lower()` (tokens carry no surrounding whitespace). Rules must guard `request.auth.token.email is string` before calling `.lower()`.

---

## File Structure

**Created:**
- `src/utils/email.js` — `normalizeEmailKey`.
- `src/utils/email.test.js` — its unit test.
- `src/services/listInvites.real.js` — Firestore impl of the invite service.
- `src/services/listInvites.mock.js` — mock-store-backed impl.
- `src/services/listInvites.js` — environment-switching facade (mirrors `src/services/listSends.js`).
- `src/services/listInvites.real.test.js` — unit test for the real impl.
- `src/hooks/useOutgoingListInvites.js` — live subscription hook for a list's pending outgoing invites (mirrors `src/hooks/useUserNicknames.js`).
- `src/hooks/useOutgoingListInvites.test.js` — its test.
- `src/components/lists/IncomingListInvites.jsx` — recipient-side pending collaborate-invite list (sibling of `IncomingListSends.jsx`).
- `src/components/lists/IncomingListInvites.test.jsx` — its test.

**Modified:**
- `firestore.rules` — `users` get/list split; new `listInvites` block; new `lists` update branch; `listSends` re-key.
- `firestore-tests/rules.test.mjs` — new `describe` blocks.
- `src/services/listSends.real.js`, `src/services/listSends.mock.js` — `toUid`→`toEmailKey`.
- `src/services/listSends.real.test.js` — updated expectations.
- `src/services/mockStore.js` — `listInvites` store + `listSends` re-key; delete `findUserByEmail`.
- `src/services/mockStore.test.js` — delete `findUserByEmail` cases; add invite cases.
- `src/services/lists.real.js`, `src/services/lists.mock.js`, `src/services/lists.js` — delete `findUserByEmail`; `deleteList` also deletes the list's `listInvites`.
- `src/services/lists.real.test.js` — `deleteList` invite-cleanup expectation.
- `src/contexts/ListsContext.jsx` — `shareList`→invite, `sendList`→email key, subscriptions, accept/decline/revoke, remove `lookupInvitee` + `findUserByEmail` import.
- `src/contexts/ListsContext.test.jsx` — rework share/send cases; drop `findUserByEmail` mock.
- `src/components/modals/ShareListModal.jsx` + `.test.jsx` — echo confirm, pending-invites section.
- `src/components/modals/SendListModal.jsx` + `.test.jsx` — echo confirm.
- `src/pages/ListDetailsPage.jsx` — pass `onRevokeInvite` to `ShareListModal`.
- `src/pages/ListEditorPage.jsx` — render `IncomingListInvites`.
- `src/pages/ListEditorPage.test.jsx` — incoming-invite accept/decline wiring (if the file already covers `IncomingListSends`; otherwise add a focused case).
- `src/locales/sk.json`, `src/locales/en.json` — new keys.
- `e2e/send-list.spec.js` — `toEmailKey` path; add a collaborate-share + accept scenario (or a new `e2e/share-list.spec.js`).
- `CLAUDE.md` — data-model section.
- `package.json` — version bump.

---

## Task 1: Lock the `users` collection to get-by-uid

**Files:**
- Modify: `firestore.rules` (the `match /users/{uid}` block, around line 133–149)
- Test: `firestore-tests/rules.test.mjs`

**Interfaces:**
- Consumes: nothing.
- Produces: `users` docs are readable only by exact-id `get`; collection queries (`list`) are denied for all clients.

- [ ] **Step 1: Write failing rules tests**

Add to `firestore-tests/rules.test.mjs`:

```js
import { collection, getDocs, query, where } from "firebase/firestore";
// (add any of these not already imported at the top of the file)

describe("users/{uid} read rules — enumeration lockdown", () => {
  beforeEach(async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "users", "u-alice"), {
        email: "alice@example.com",
        nickname: "alice",
      });
    });
  });

  it("allows an authenticated get by exact uid", async () => {
    const db = testEnv.authenticatedContext("someone").firestore();
    await assertSucceeds(getDoc(doc(db, "users", "u-alice")));
  });

  it("denies a collection query (list) by any authenticated user", async () => {
    const db = testEnv.authenticatedContext("someone").firestore();
    await assertFails(
      getDocs(query(collection(db, "users"), where("email", "==", "alice@example.com"))),
    );
  });

  it("denies an unfiltered collection list", async () => {
    const db = testEnv.authenticatedContext("someone").firestore();
    await assertFails(getDocs(collection(db, "users")));
  });
});
```

- [ ] **Step 2: Run the rules tests, expect the two `list` cases to fail**

Run: `npm run test:rules -- -t "enumeration lockdown"`
Expected: the "denies a collection query" and "denies an unfiltered collection list" cases FAIL (currently `allow read` permits list); the get case passes.

- [ ] **Step 3: Split `allow read` into `allow get`**

In `firestore.rules`, in `match /users/{uid}`, replace:

```
      allow read: if request.auth != null;
```

with:

```
      // get only: resolving a member's nickname (fetchNicknames), the profile
      // subscription, and the isListmateOf() rule all read users/{uid} by exact
      // id. No client queries the collection — findUserByEmail was removed when
      // sharing moved to the invite model — so `list` stays denied to prevent
      // enumeration of accounts by email.
      allow get: if request.auth != null;
```

Leave `create`, `update`, `delete` unchanged.

- [ ] **Step 4: Run the rules tests, expect all three to pass**

Run: `npm run test:rules -- -t "enumeration lockdown"`
Expected: PASS (3 tests).

- [ ] **Step 5: Run the full rules suite to check for regressions**

Run: `npm run test:rules`
Expected: PASS. (No existing test performs a `users` collection query; if one does, it was relying on the hole — convert it to a `getDoc`.)

- [ ] **Step 6: Commit**

```bash
git add firestore.rules firestore-tests/rules.test.mjs
git commit -m "feat(rules): lock users collection to get-by-uid (no list/query)

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01N1C9sTpZ4nmmCiEgbEpE1g"
```

---

## Task 2: `listInvites` collection rules

**Files:**
- Modify: `firestore.rules` (new `match /listInvites/{inviteId}` block, as a sibling of `match /listSends/{sendId}`)
- Test: `firestore-tests/rules.test.mjs`

**Interfaces:**
- Consumes: `lists/{listId}.ownerId` via `get()`.
- Produces: invite docs at id `"{listId}_{toEmailKey}"` with fields `listId, listName, fromUid, fromNickname, toEmailKey, status, createdAt, respondedAt`. Create requires the caller own `listId` and the id match `listId + "_" + toEmailKey`; read is `fromUid` or matching token email; update is the addressee flipping `status` `pending`→`accepted|declined`; delete is `fromUid`.

- [ ] **Step 1: Write failing rules tests**

Add to `firestore-tests/rules.test.mjs`:

```js
describe("listInvites/{inviteId} rules", () => {
  const LIST_ID = "list-inv-1";
  const OWNER_UID = "owner-inv";
  const OWNER_EMAIL = "owner@example.com";
  const INVITEE_EMAIL = "invitee@example.com";
  const INVITE_ID = `${LIST_ID}_${INVITEE_EMAIL}`;

  beforeEach(async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "lists", LIST_ID), {
        listName: "Nákup",
        listSlug: "nakup",
        ownerId: OWNER_UID,
        members: [OWNER_UID],
        sharedWith: {},
        createdAt: serverTimestamp(),
      });
    });
  });

  const validInvite = () => ({
    listId: LIST_ID,
    listName: "Nákup",
    fromUid: OWNER_UID,
    fromNickname: "owner",
    toEmailKey: INVITEE_EMAIL,
    status: "pending",
    createdAt: serverTimestamp(),
    respondedAt: null,
  });

  it("lets the list owner create a well-formed invite", async () => {
    const db = testEnv
      .authenticatedContext(OWNER_UID, { email: OWNER_EMAIL })
      .firestore();
    await assertSucceeds(setDoc(doc(db, "listInvites", INVITE_ID), validInvite()));
  });

  it("rejects a non-owner creating an invite", async () => {
    const db = testEnv
      .authenticatedContext("stranger", { email: "s@example.com" })
      .firestore();
    await assertFails(
      setDoc(doc(db, "listInvites", INVITE_ID), {
        ...validInvite(),
        fromUid: "stranger",
      }),
    );
  });

  it("rejects an invite whose id does not equal listId_toEmailKey", async () => {
    const db = testEnv
      .authenticatedContext(OWNER_UID, { email: OWNER_EMAIL })
      .firestore();
    await assertFails(
      setDoc(doc(db, "listInvites", `${LIST_ID}_wrong@example.com`), validInvite()),
    );
  });

  it("rejects a self-invite (toEmailKey == caller token email)", async () => {
    const db = testEnv
      .authenticatedContext(OWNER_UID, { email: INVITEE_EMAIL })
      .firestore();
    await assertFails(setDoc(doc(db, "listInvites", INVITE_ID), validInvite()));
  });

  it("rejects create with status != pending", async () => {
    const db = testEnv
      .authenticatedContext(OWNER_UID, { email: OWNER_EMAIL })
      .firestore();
    await assertFails(
      setDoc(doc(db, "listInvites", INVITE_ID), {
        ...validInvite(),
        status: "accepted",
      }),
    );
  });

  describe("with a pending invite present", () => {
    beforeEach(async () => {
      await seed(async (db) => {
        await setDoc(doc(db, "listInvites", INVITE_ID), {
          ...validInvite(),
          createdAt: serverTimestamp(),
        });
      });
    });

    it("lets the addressee read it by matching token email", async () => {
      const db = testEnv
        .authenticatedContext("invitee-uid", { email: INVITEE_EMAIL })
        .firestore();
      await assertSucceeds(getDoc(doc(db, "listInvites", INVITE_ID)));
    });

    it("lets the sender read it", async () => {
      const db = testEnv
        .authenticatedContext(OWNER_UID, { email: OWNER_EMAIL })
        .firestore();
      await assertSucceeds(getDoc(doc(db, "listInvites", INVITE_ID)));
    });

    it("denies read to an unrelated user", async () => {
      const db = testEnv
        .authenticatedContext("nobody", { email: "nobody@example.com" })
        .firestore();
      await assertFails(getDoc(doc(db, "listInvites", INVITE_ID)));
    });

    it("lets the addressee query pending invites for their own email", async () => {
      const db = testEnv
        .authenticatedContext("invitee-uid", { email: INVITEE_EMAIL })
        .firestore();
      await assertSucceeds(
        getDocs(
          query(
            collection(db, "listInvites"),
            where("toEmailKey", "==", INVITEE_EMAIL),
            where("status", "==", "pending"),
          ),
        ),
      );
    });

    it("denies a query for someone else's email", async () => {
      const db = testEnv
        .authenticatedContext("invitee-uid", { email: INVITEE_EMAIL })
        .firestore();
      await assertFails(
        getDocs(
          query(
            collection(db, "listInvites"),
            where("toEmailKey", "==", "someone.else@example.com"),
          ),
        ),
      );
    });

    it("lets the addressee accept (pending -> accepted, status+respondedAt only)", async () => {
      const db = testEnv
        .authenticatedContext("invitee-uid", { email: INVITEE_EMAIL })
        .firestore();
      await assertSucceeds(
        updateDoc(doc(db, "listInvites", INVITE_ID), {
          status: "accepted",
          respondedAt: serverTimestamp(),
        }),
      );
    });

    it("rejects the addressee changing any other field", async () => {
      const db = testEnv
        .authenticatedContext("invitee-uid", { email: INVITEE_EMAIL })
        .firestore();
      await assertFails(
        updateDoc(doc(db, "listInvites", INVITE_ID), {
          status: "accepted",
          fromUid: "invitee-uid",
        }),
      );
    });

    it("rejects a non-addressee updating status", async () => {
      const db = testEnv
        .authenticatedContext(OWNER_UID, { email: OWNER_EMAIL })
        .firestore();
      await assertFails(
        updateDoc(doc(db, "listInvites", INVITE_ID), { status: "declined" }),
      );
    });

    it("lets the sender delete (revoke) the invite", async () => {
      const db = testEnv
        .authenticatedContext(OWNER_UID, { email: OWNER_EMAIL })
        .firestore();
      await assertSucceeds(deleteDoc(doc(db, "listInvites", INVITE_ID)));
    });

    it("denies the addressee deleting the invite", async () => {
      const db = testEnv
        .authenticatedContext("invitee-uid", { email: INVITEE_EMAIL })
        .firestore();
      await assertFails(deleteDoc(doc(db, "listInvites", INVITE_ID)));
    });
  });
});
```

Add `deleteDoc` to the firestore imports at the top of the file if not present.

- [ ] **Step 2: Run, expect failure**

Run: `npm run test:rules -- -t "listInvites"`
Expected: FAIL — no rules match `listInvites`, so every operation is denied (the "allows"/"lets" cases fail).

- [ ] **Step 3: Add the `listInvites` rules block**

In `firestore.rules`, immediately after the closing `}` of `match /listSends/{sendId}` and before the final two closing braces, add:

```
    match /listInvites/{inviteId} {
      function inviteTokenEmailKey() {
        return request.auth.token.email is string
          ? request.auth.token.email.lower()
          : "";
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
        && request.resource.data.toEmailKey != inviteTokenEmailKey()
        && get(/databases/$(database)/documents/lists/$(request.resource.data.listId)).data.ownerId == request.auth.uid
        && validInviteShape();

      allow read: if request.auth != null
        && ( resource.data.fromUid == request.auth.uid
          || resource.data.toEmailKey == inviteTokenEmailKey() );

      allow update: if request.auth != null
        && resource.data.toEmailKey == inviteTokenEmailKey()
        && resource.data.status == "pending"
        && request.resource.data.status in ["accepted", "declined"]
        && request.resource.data.diff(resource.data).affectedKeys().hasOnly(["status", "respondedAt"]);

      allow delete: if request.auth != null && resource.data.fromUid == request.auth.uid;
    }
```

- [ ] **Step 4: Run, expect pass**

Run: `npm run test:rules -- -t "listInvites"`
Expected: PASS (all cases in the block).

- [ ] **Step 5: Commit**

```bash
git add firestore.rules firestore-tests/rules.test.mjs
git commit -m "feat(rules): add listInvites collection with email-addressed access

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01N1C9sTpZ4nmmCiEgbEpE1g"
```

---

## Task 3: `lists` self-join-via-invite update branch

**Files:**
- Modify: `firestore.rules` (`match /lists/{listId}` update rule, lines ~18–29)
- Test: `firestore-tests/rules.test.mjs`

**Interfaces:**
- Consumes: `listInvites/{listId}_{tokenEmailKey}` via `exists()`/`get()`.
- Produces: a non-member addressee of a pending invite may add exactly their own uid to `members` and set `sharedWith[uid] == true`, touching no other field.

- [ ] **Step 1: Write failing rules tests**

Add to `firestore-tests/rules.test.mjs`:

```js
describe("lists/{listId} update — self-join via invite", () => {
  const LIST_ID = "list-join-1";
  const OWNER_UID = "owner-join";
  const JOINER_UID = "joiner-uid";
  const JOINER_EMAIL = "joiner@example.com";
  const INVITE_ID = `${LIST_ID}_${JOINER_EMAIL}`;

  beforeEach(async () => {
    await seed(async (db) => {
      await setDoc(doc(db, "lists", LIST_ID), {
        listName: "Nákup",
        listSlug: "nakup",
        ownerId: OWNER_UID,
        members: [OWNER_UID],
        sharedWith: {},
        createdAt: serverTimestamp(),
      });
      await setDoc(doc(db, "listInvites", INVITE_ID), {
        listId: LIST_ID,
        listName: "Nákup",
        fromUid: OWNER_UID,
        fromNickname: "owner",
        toEmailKey: JOINER_EMAIL,
        status: "pending",
        createdAt: serverTimestamp(),
        respondedAt: null,
      });
    });
  });

  const joinerDb = () =>
    testEnv.authenticatedContext(JOINER_UID, { email: JOINER_EMAIL }).firestore();

  it("lets the addressee add exactly themselves to members + sharedWith", async () => {
    await assertSucceeds(
      updateDoc(doc(joinerDb(), "lists", LIST_ID), {
        members: [OWNER_UID, JOINER_UID],
        sharedWith: { [JOINER_UID]: true },
      }),
    );
  });

  it("rejects the join when the invite is not pending", async () => {
    await seed(async (db) => {
      await updateDoc(doc(db, "listInvites", INVITE_ID), { status: "accepted" });
    });
    await assertFails(
      updateDoc(doc(joinerDb(), "lists", LIST_ID), {
        members: [OWNER_UID, JOINER_UID],
        sharedWith: { [JOINER_UID]: true },
      }),
    );
  });

  it("rejects the join when there is no invite for that email", async () => {
    const otherDb = testEnv
      .authenticatedContext("no-invite-uid", { email: "noinvite@example.com" })
      .firestore();
    await assertFails(
      updateDoc(doc(otherDb, "lists", LIST_ID), {
        members: [OWNER_UID, "no-invite-uid"],
        sharedWith: { "no-invite-uid": true },
      }),
    );
  });

  it("rejects adding another uid alongside self", async () => {
    await assertFails(
      updateDoc(doc(joinerDb(), "lists", LIST_ID), {
        members: [OWNER_UID, JOINER_UID, "smuggled-uid"],
        sharedWith: { [JOINER_UID]: true },
      }),
    );
  });

  it("rejects touching another field during the join", async () => {
    await assertFails(
      updateDoc(doc(joinerDb(), "lists", LIST_ID), {
        members: [OWNER_UID, JOINER_UID],
        sharedWith: { [JOINER_UID]: true },
        listName: "Hijacked",
      }),
    );
  });

  it("rejects the join when the invite fromUid is not the list owner", async () => {
    await seed(async (db) => {
      await updateDoc(doc(db, "listInvites", INVITE_ID), { fromUid: "someone-else" });
    });
    await assertFails(
      updateDoc(doc(joinerDb(), "lists", LIST_ID), {
        members: [OWNER_UID, JOINER_UID],
        sharedWith: { [JOINER_UID]: true },
      }),
    );
  });
});
```

- [ ] **Step 2: Run, expect the "lets the addressee" case to fail**

Run: `npm run test:rules -- -t "self-join via invite"`
Expected: the happy-path case FAILS (current update rule requires `request.auth.uid in resource.data.members`); the rejection cases already pass for the wrong reason.

- [ ] **Step 3: Add the self-join branch**

In `firestore.rules`, inside `match /lists/{listId}`, add a function next to `isSelfLeave()`:

```
      function isSelfJoinViaInvite() {
        let key = request.auth.token.email is string
          ? request.auth.token.email.lower() : "";
        let invitePath = /databases/$(database)/documents/listInvites/$(listId + "_" + key);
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
```

Then change the `allow update` rule from:

```
      allow update: if request.auth != null && request.auth.uid in resource.data.members
                    && (
                      resource.data.ownerId == request.auth.uid
                      || isSelfLeave()
                    );
```

to:

```
      allow update: if request.auth != null
                    && (
                      ( request.auth.uid in resource.data.members
                        && ( resource.data.ownerId == request.auth.uid || isSelfLeave() ) )
                      || isSelfJoinViaInvite()
                    );
```

- [ ] **Step 4: Run, expect pass**

Run: `npm run test:rules -- -t "self-join via invite"`
Expected: PASS (all 6 cases).

- [ ] **Step 5: Run the full rules suite**

Run: `npm run test:rules`
Expected: PASS. The existing owner-update and self-leave list tests still pass because their branch is unchanged apart from the moved membership guard.

- [ ] **Step 6: Commit**

```bash
git add firestore.rules firestore-tests/rules.test.mjs
git commit -m "feat(rules): let an invite addressee self-join a list

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01N1C9sTpZ4nmmCiEgbEpE1g"
```

---

## Task 4: Re-key `listSends` rules to `toEmailKey`

**Files:**
- Modify: `firestore.rules` (`match /listSends/{sendId}` block, lines ~206–232)
- Test: `firestore-tests/rules.test.mjs`

**Interfaces:**
- Consumes: `request.auth.token.email`.
- Produces: `listSends` docs carry `toEmailKey` (not `toUid`); read/update are gated on `resource.data.toEmailKey == request.auth.token.email.lower()`; create forbids `toEmailKey == caller token email`.

- [ ] **Step 1: Update the existing `listSends` rules tests and add email-key cases**

In `firestore-tests/rules.test.mjs`, find the existing `listSends` describe block. Change every seeded send doc to use `toEmailKey: "<recipient email>"` instead of `toUid: TO`, change every `authenticatedContext(TO)` to `authenticatedContext(TO, { email: "<recipient email>" })`, and add:

```js
it("rejects create when toEmailKey equals the caller's own token email", async () => {
  const db = testEnv
    .authenticatedContext(FROM, { email: "from@example.com" })
    .firestore();
  await assertFails(
    setDoc(doc(db, "listSends", "send-self"), {
      fromUid: FROM,
      fromNickname: "from",
      toEmailKey: "from@example.com",
      listName: "Nákup",
      items: [],
      status: "pending",
      createdAt: serverTimestamp(),
      respondedAt: null,
    }),
  );
});
```

- [ ] **Step 2: Run, expect failure**

Run: `npm run test:rules -- -t "listSends"`
Expected: FAIL — rules still reference `resource.data.toUid`.

- [ ] **Step 3: Re-key the rules**

In `firestore.rules`, in `match /listSends/{sendId}`:

Add a helper at the top of the block:

```
      function sendTokenEmailKey() {
        return request.auth.token.email is string
          ? request.auth.token.email.lower()
          : "";
      }
```

Add `&& request.resource.data.toEmailKey is string` to `validListSendShape()`.

Replace the `read` rule:

```
      allow read: if request.auth != null &&
        (request.auth.uid == resource.data.fromUid
          || resource.data.toEmailKey == sendTokenEmailKey());
```

Replace `&& request.resource.data.toUid != request.auth.uid` in the `create` rule with:

```
        && request.resource.data.toEmailKey != sendTokenEmailKey()
```

Replace `&& request.auth.uid == resource.data.toUid` in the `update` rule with:

```
        && resource.data.toEmailKey == sendTokenEmailKey()
```

- [ ] **Step 4: Run, expect pass**

Run: `npm run test:rules -- -t "listSends"`
Expected: PASS.

- [ ] **Step 5: Full rules suite**

Run: `npm run test:rules`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add firestore.rules firestore-tests/rules.test.mjs
git commit -m "feat(rules): re-key listSends recipient from toUid to toEmailKey

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01N1C9sTpZ4nmmCiEgbEpE1g"
```

---

## Task 5: `normalizeEmailKey` utility

**Files:**
- Create: `src/utils/email.js`
- Test: `src/utils/email.test.js`

**Interfaces:**
- Produces: `normalizeEmailKey(email: string): string` — `email.trim().toLowerCase()`.

- [ ] **Step 1: Write the failing test**

`src/utils/email.test.js`:

```js
import { describe, it, expect } from "vitest";
import { normalizeEmailKey } from "./email";

describe("normalizeEmailKey", () => {
  it("lowercases", () => {
    expect(normalizeEmailKey("Alice@Example.COM")).toBe("alice@example.com");
  });

  it("trims surrounding whitespace", () => {
    expect(normalizeEmailKey("  bob@example.com \n")).toBe("bob@example.com");
  });

  it("is idempotent", () => {
    const once = normalizeEmailKey("  Bob@Example.com ");
    expect(normalizeEmailKey(once)).toBe(once);
  });
});
```

- [ ] **Step 2: Run, expect failure**

Run: `npm test -- src/utils/email.test.js`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement**

`src/utils/email.js`:

```js
// Normalizes an email address into the key used to address invites and list
// sends. Must stay in lockstep with the rules' `request.auth.token.email.lower()`
// (Firebase Auth tokens carry no surrounding whitespace, so the rules need no
// trim). Do not diacritic-fold — email local-parts are case/whitespace
// normalized only.
export function normalizeEmailKey(email) {
  return email.trim().toLowerCase();
}
```

- [ ] **Step 4: Run, expect pass**

Run: `npm test -- src/utils/email.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/utils/email.js src/utils/email.test.js
git commit -m "feat: add normalizeEmailKey util

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01N1C9sTpZ4nmmCiEgbEpE1g"
```

---

## Task 6: `listInvites` service (real + mock + facade)

**Files:**
- Create: `src/services/listInvites.real.js`
- Create: `src/services/listInvites.mock.js`
- Create: `src/services/listInvites.js`
- Create: `src/services/listInvites.real.test.js`
- Modify: `src/services/mockStore.js`
- Modify: `src/services/mockStore.test.js`

**Interfaces:**
- Consumes: `normalizeEmailKey` (Task 5) is applied by callers, not here — every function takes an already-normalized `toEmailKey`/`emailKey`.
- Produces (facade `src/services/listInvites.js` re-exports all of):
  - `createListInvite(listId, listName, fromUid, fromNickname, toEmailKey): Promise<string>` — returns the invite id (`"{listId}_{toEmailKey}"`).
  - `subscribeToIncomingListInvites(emailKey, onNext, onError): () => void` — `onNext` gets an array of `{ id, listId, listName, fromUid, fromNickname, toEmailKey, status, createdAt, respondedAt }` sorted by `createdAt` ascending.
  - `subscribeToOutgoingListInvites(listId, fromUid, onNext, onError): () => void` — same doc shape, pending only.
  - `acceptListInvite(inviteId, listId, uid): Promise<void>`.
  - `declineListInvite(inviteId): Promise<void>`.
  - `revokeListInvite(inviteId): Promise<void>`.

- [ ] **Step 1: Write the failing real-impl test**

`src/services/listInvites.real.test.js` (mirror `listSends.real.test.js`'s mocking of `firebase/firestore` and `../firebase`):

```js
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../firebase", () => ({ getFirebaseDb: () => ({}) }));

const setDoc = vi.fn();
const updateDoc = vi.fn();
const deleteDoc = vi.fn();
const writeBatch = vi.fn();
vi.mock("firebase/firestore", () => ({
  doc: (_db, ...path) => ({ path: path.join("/") }),
  collection: (_db, ...path) => ({ path: path.join("/") }),
  query: (ref, ...clauses) => ({ ref, clauses }),
  where: (f, op, v) => ({ f, op, v }),
  onSnapshot: vi.fn(),
  serverTimestamp: () => "SERVER_TIMESTAMP",
  setDoc: (...a) => setDoc(...a),
  updateDoc: (...a) => updateDoc(...a),
  deleteDoc: (...a) => deleteDoc(...a),
  writeBatch: (...a) => writeBatch(...a),
  arrayUnion: (...v) => ({ arrayUnion: v }),
}));

import {
  createListInvite,
  acceptListInvite,
  declineListInvite,
  revokeListInvite,
} from "./listInvites.real";

beforeEach(() => {
  setDoc.mockReset();
  updateDoc.mockReset();
  deleteDoc.mockReset();
  writeBatch.mockReset();
});

describe("listInvites.real", () => {
  it("createListInvite writes a pending doc at listId_toEmailKey and returns that id", async () => {
    setDoc.mockResolvedValueOnce();
    const id = await createListInvite("list-1", "Nákup", "u-from", "owner", "b@x.com");
    expect(id).toBe("list-1_b@x.com");
    expect(setDoc).toHaveBeenCalledWith(
      expect.objectContaining({ path: "listInvites/list-1_b@x.com" }),
      expect.objectContaining({
        listId: "list-1",
        listName: "Nákup",
        fromUid: "u-from",
        fromNickname: "owner",
        toEmailKey: "b@x.com",
        status: "pending",
        respondedAt: null,
      }),
    );
  });

  it("acceptListInvite batches a list self-join and the invite status flip", async () => {
    const batch = { update: vi.fn(), commit: vi.fn().mockResolvedValue() };
    writeBatch.mockReturnValueOnce(batch);
    await acceptListInvite("list-1_b@x.com", "list-1", "u-joiner");
    expect(batch.update).toHaveBeenCalledWith(
      expect.objectContaining({ path: "lists/list-1" }),
      expect.objectContaining({
        members: { arrayUnion: ["u-joiner"] },
        "sharedWith.u-joiner": true,
      }),
    );
    expect(batch.update).toHaveBeenCalledWith(
      expect.objectContaining({ path: "listInvites/list-1_b@x.com" }),
      { status: "accepted", respondedAt: "SERVER_TIMESTAMP" },
    );
    expect(batch.commit).toHaveBeenCalled();
  });

  it("declineListInvite flips status to declined", async () => {
    updateDoc.mockResolvedValueOnce();
    await declineListInvite("list-1_b@x.com");
    expect(updateDoc).toHaveBeenCalledWith(
      expect.objectContaining({ path: "listInvites/list-1_b@x.com" }),
      { status: "declined", respondedAt: "SERVER_TIMESTAMP" },
    );
  });

  it("revokeListInvite deletes the doc", async () => {
    deleteDoc.mockResolvedValueOnce();
    await revokeListInvite("list-1_b@x.com");
    expect(deleteDoc).toHaveBeenCalledWith(
      expect.objectContaining({ path: "listInvites/list-1_b@x.com" }),
    );
  });
});
```

- [ ] **Step 2: Run, expect failure**

Run: `npm test -- src/services/listInvites.real.test.js`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the real service**

`src/services/listInvites.real.js`:

```js
import {
  arrayUnion,
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  deleteDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { getFirebaseDb } from "../firebase";

const inviteId = (listId, toEmailKey) => `${listId}_${toEmailKey}`;

function sortByCreatedAtAsc(docs) {
  return [...docs].sort((a, b) => {
    const at = a.createdAt?.toMillis?.() ?? 0;
    const bt = b.createdAt?.toMillis?.() ?? 0;
    return at - bt;
  });
}

export async function createListInvite(
  listId,
  listName,
  fromUid,
  fromNickname,
  toEmailKey,
) {
  const id = inviteId(listId, toEmailKey);
  await setDoc(doc(getFirebaseDb(), "listInvites", id), {
    listId,
    listName,
    fromUid,
    fromNickname,
    toEmailKey,
    status: "pending",
    createdAt: serverTimestamp(),
    respondedAt: null,
  });
  return id;
}

export function subscribeToIncomingListInvites(emailKey, onNext, onError) {
  const q = query(
    collection(getFirebaseDb(), "listInvites"),
    where("toEmailKey", "==", emailKey),
    where("status", "==", "pending"),
  );
  return onSnapshot(
    q,
    (snap) =>
      onNext(sortByCreatedAtAsc(snap.docs.map((d) => ({ id: d.id, ...d.data() })))),
    onError,
  );
}

export function subscribeToOutgoingListInvites(listId, fromUid, onNext, onError) {
  const q = query(
    collection(getFirebaseDb(), "listInvites"),
    where("listId", "==", listId),
    where("fromUid", "==", fromUid),
    where("status", "==", "pending"),
  );
  return onSnapshot(
    q,
    (snap) =>
      onNext(sortByCreatedAtAsc(snap.docs.map((d) => ({ id: d.id, ...d.data() })))),
    onError,
  );
}

export async function acceptListInvite(id, listId, uid) {
  const db = getFirebaseDb();
  const batch = writeBatch(db);
  batch.update(doc(db, "lists", listId), {
    members: arrayUnion(uid),
    [`sharedWith.${uid}`]: true,
  });
  batch.update(doc(db, "listInvites", id), {
    status: "accepted",
    respondedAt: serverTimestamp(),
  });
  await batch.commit();
}

export async function declineListInvite(id) {
  await updateDoc(doc(getFirebaseDb(), "listInvites", id), {
    status: "declined",
    respondedAt: serverTimestamp(),
  });
}

export async function revokeListInvite(id) {
  await deleteDoc(doc(getFirebaseDb(), "listInvites", id));
}
```

- [ ] **Step 4: Run, expect pass**

Run: `npm test -- src/services/listInvites.real.test.js`
Expected: PASS.

- [ ] **Step 5: Add the mock store backing**

In `src/services/mockStore.js`:

Near the other `let ...ById` declarations (around line 21):

```js
let listInvitesById;
let listInvitesTopic;
```

In `ensureStore()` reset block (around line 336):

```js
listInvitesById = new Map();
listInvitesTopic = createTopic();
```

Add functions near `createListSend` / `acceptListSend`:

```js
export function createListInvite(listId, listName, fromUid, fromNickname, toEmailKey) {
  ensureStore();
  const id = `${listId}_${toEmailKey}`;
  listInvitesById.set(id, {
    id,
    listId,
    listName,
    fromUid,
    fromNickname,
    toEmailKey,
    status: "pending",
    createdAt: Date.now(),
    respondedAt: null,
  });
  listInvitesTopic.publish();
  return id;
}

export function subscribeToIncomingListInvites(emailKey, onNext) {
  ensureStore();
  return listInvitesTopic.subscribe(() => {
    onNext(
      [...listInvitesById.values()]
        .filter((i) => i.toEmailKey === emailKey && i.status === "pending")
        .sort((a, b) => a.createdAt - b.createdAt),
    );
  });
}

export function subscribeToOutgoingListInvites(listId, fromUid, onNext) {
  ensureStore();
  return listInvitesTopic.subscribe(() => {
    onNext(
      [...listInvitesById.values()]
        .filter(
          (i) =>
            i.listId === listId &&
            i.fromUid === fromUid &&
            i.status === "pending",
        )
        .sort((a, b) => a.createdAt - b.createdAt),
    );
  });
}

export function acceptListInvite(id, listId, uid) {
  ensureStore();
  const list = listsById.get(listId);
  if (list && !list.members.includes(uid)) {
    listsById.set(listId, {
      ...list,
      members: [...list.members, uid],
      sharedWith: { ...list.sharedWith, [uid]: true },
    });
    listsTopic.publish();
  }
  listInvitesById.set(id, {
    ...listInvitesById.get(id),
    status: "accepted",
    respondedAt: Date.now(),
  });
  listInvitesTopic.publish();
}

export function declineListInvite(id) {
  ensureStore();
  listInvitesById.set(id, {
    ...listInvitesById.get(id),
    status: "declined",
    respondedAt: Date.now(),
  });
  listInvitesTopic.publish();
}

export function revokeListInvite(id) {
  ensureStore();
  listInvitesById.delete(id);
  listInvitesTopic.publish();
}
```

(Confirm the list map/topic identifiers match this file — they are `listsById` and `listsTopic` per the existing `subscribeToLists`.)

- [ ] **Step 6: Implement the mock service passthrough**

`src/services/listInvites.mock.js`:

```js
import * as store from "./mockStore";

export function createListInvite(listId, listName, fromUid, fromNickname, toEmailKey) {
  return Promise.resolve(
    store.createListInvite(listId, listName, fromUid, fromNickname, toEmailKey),
  );
}

export function subscribeToIncomingListInvites(emailKey, onNext) {
  return store.subscribeToIncomingListInvites(emailKey, onNext);
}

export function subscribeToOutgoingListInvites(listId, fromUid, onNext) {
  return store.subscribeToOutgoingListInvites(listId, fromUid, onNext);
}

export async function acceptListInvite(id, listId, uid) {
  store.acceptListInvite(id, listId, uid);
}

export async function declineListInvite(id) {
  store.declineListInvite(id);
}

export async function revokeListInvite(id) {
  store.revokeListInvite(id);
}
```

- [ ] **Step 7: Implement the facade**

`src/services/listInvites.js` — identical switch style to `src/services/listSends.js`:

```js
import * as real from "./listInvites.real";
import * as mock from "./listInvites.mock";

const impl = import.meta.env.MODE === "mock" ? mock : real;

export const {
  createListInvite,
  subscribeToIncomingListInvites,
  subscribeToOutgoingListInvites,
  acceptListInvite,
  declineListInvite,
  revokeListInvite,
} = impl;
```

- [ ] **Step 8: Update `mockStore.test.js`**

Remove the `findUserByEmail` `describe`/`it` cases (they will be deleted with the function in Task 8, but the mock's `findUserByEmail` is removed here — so delete its tests now). Add:

```js
describe("mockStore listInvites", () => {
  beforeEach(() => store.__resetForTests?.()); // use whatever reset the file already uses

  it("createListInvite then subscribeToIncomingListInvites yields the pending invite", () => {
    const alice = store.findUserByEmail; // NOTE: removed — resolve alice uid via seeded data instead
  });
});
```

Replace that stub with a real test that seeds via the store's existing helpers (follow the patterns already in `mockStore.test.js`): create a list owned by a known uid, call `store.createListInvite(listId, "Nákup", ownerUid, "owner", "bob@example.com")`, subscribe with `subscribeToIncomingListInvites("bob@example.com", cb)`, assert `cb` last received one invite with `status: "pending"`; then `store.acceptListInvite(id, listId, bobUid)` and assert the list now has `bobUid` in `members` and the incoming subscription fires with an empty array.

- [ ] **Step 9: Run all touched tests**

Run: `npm test -- src/services/listInvites.real.test.js src/services/mockStore.test.js`
Expected: PASS.

- [ ] **Step 10: Commit**

```bash
git add src/services/listInvites.real.js src/services/listInvites.mock.js src/services/listInvites.js src/services/listInvites.real.test.js src/services/mockStore.js src/services/mockStore.test.js
git commit -m "feat: add listInvites service (real + mock + facade)

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01N1C9sTpZ4nmmCiEgbEpE1g"
```

---

## Task 7: Re-key `listSends` service to `toEmailKey`

**Files:**
- Modify: `src/services/listSends.real.js`
- Modify: `src/services/listSends.mock.js`
- Modify: `src/services/mockStore.js`
- Modify: `src/services/listSends.real.test.js`

**Interfaces:**
- Consumes: callers pass an already-normalized `toEmailKey`.
- Produces:
  - `createListSend(fromUid, fromNickname, toEmailKey, listName, items): Promise<string>` — doc field `toEmailKey`.
  - `subscribeToIncomingListSends(emailKey, onNext, onError): () => void` — filters `toEmailKey == emailKey`.
  - `acceptListSend` / `declineListSend` unchanged.

- [ ] **Step 1: Update `listSends.real.test.js`**

Change the `createListSend` call and assertion:

```js
const id = await createListSend("uid-from", "alice", "bob@example.com", "Nákup", [
  { text: "Mlieko", categoryName: null },
]);
// ...
expect(addDoc).toHaveBeenCalledWith(
  expect.objectContaining({ path: "listSends" }),
  expect.objectContaining({
    fromUid: "uid-from",
    fromNickname: "alice",
    toEmailKey: "bob@example.com",
    listName: "Nákup",
    items: [{ text: "Mlieko", categoryName: null }],
    status: "pending",
    respondedAt: null,
  }),
);
```

In the `subscribeToIncomingListSends` describe block, change any `toUid` seed data to `toEmailKey` and the subscribe call's first arg to an email string.

- [ ] **Step 2: Run, expect failure**

Run: `npm test -- src/services/listSends.real.test.js`
Expected: FAIL.

- [ ] **Step 3: Re-key `listSends.real.js`**

- `createListSend(fromUid, fromNickname, toEmailKey, listName, items)` — rename the param and the written field `toUid` → `toEmailKey`.
- `subscribeToIncomingListSends(emailKey, onNext, onError)` — rename the param; change `where("toUid", "==", uid)` → `where("toEmailKey", "==", emailKey)`.

- [ ] **Step 4: Re-key `listSends.mock.js`**

Rename `toUid` param → `toEmailKey` in `createListSend`; rename `uid` → `emailKey` in `subscribeToIncomingListSends`; pass straight through to the store.

- [ ] **Step 5: Re-key the mock store**

In `src/services/mockStore.js`:
- `createListSend(fromUid, fromNickname, toEmailKey, listName, items)` — store `toEmailKey` instead of `toUid`.
- `subscribeToIncomingListSends(emailKey, onNext)` — filter `send.toEmailKey === emailKey && send.status === "pending"`.

- [ ] **Step 6: Run, expect pass**

Run: `npm test -- src/services/listSends.real.test.js`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/services/listSends.real.js src/services/listSends.mock.js src/services/mockStore.js src/services/listSends.real.test.js
git commit -m "feat: re-key listSends recipient to toEmailKey

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01N1C9sTpZ4nmmCiEgbEpE1g"
```

---

## Task 8: Rewire `ListsContext` + delete `findUserByEmail`

**Files:**
- Modify: `src/contexts/ListsContext.jsx`
- Modify: `src/contexts/ListsContext.test.jsx`
- Modify: `src/services/lists.real.js` (delete `findUserByEmail`)
- Modify: `src/services/lists.mock.js` (delete `findUserByEmail`)
- Modify: `src/services/lists.js` (drop the `findUserByEmail` re-export)
- Modify: `src/services/mockStore.js` (delete `findUserByEmail`)

**Interfaces:**
- Consumes: `listInvites.js` (Task 6), re-keyed `listSends.js` (Task 7), `normalizeEmailKey` (Task 5).
- Produces (added to the `ListsContext` value):
  - `shareList(listId, email): Promise<void>` — now creates an invite; still sets `listsError` on self-address.
  - `sendList(listName, items, email): Promise<void>` — unchanged signature, email-key internally.
  - `incomingListInvites: Array<inviteDoc>`.
  - `acceptListInvite(invite): Promise<void>` — calls the service with `(invite.id, invite.listId, user.uid)`.
  - `declineListInvite(inviteId): Promise<void>`.
  - `revokeListInvite(inviteId): Promise<void>`.
- Removed: `lookupInvitee`, the `findUserByEmail` import.

- [ ] **Step 1: Update `ListsContext.test.jsx`**

- Delete the `findUserByEmail` mock (`vi.fn()` in the `vi.mock(".../lists")` factory and its `mockReset`/`mockResolvedValueOnce` calls).
- Add a `vi.mock("../services/listInvites", () => ({ createListInvite: vi.fn(), subscribeToIncomingListInvites: vi.fn(() => () => {}), subscribeToOutgoingListInvites: vi.fn(() => () => {}), acceptListInvite: vi.fn(), declineListInvite: vi.fn(), revokeListInvite: vi.fn() }))`.
- Rework the share tests:

```js
it("shareList creates a pending invite addressed to the normalized email", async () => {
  const { result } = renderListsHook(); // whatever the file's harness is
  await act(() => result.current.shareList("list-1", "  Bob@Example.com "));
  expect(createListInvite).toHaveBeenCalledWith(
    "list-1",
    expect.any(String), // current list name
    "test-uid",
    "tester", // profile nickname
    "bob@example.com",
  );
});

it("shareList refuses your own address without calling the service", async () => {
  const { result } = renderListsHook();
  await act(() => result.current.shareList("list-1", "TEST@example.com")); // == signed-in email
  expect(createListInvite).not.toHaveBeenCalled();
  expect(result.current.listsError).toBe("You can't share a list with yourself.");
});
```

- Rework the send tests: assert `createListSend` is called with the normalized email key in the 3rd position, and self-address is refused.
- Add:

```js
it("acceptListInvite forwards id, listId and uid to the service", async () => {
  const { result } = renderListsHook();
  await act(() =>
    result.current.acceptListInvite({ id: "list-1_bob@example.com", listId: "list-1" }),
  );
  expect(acceptListInvite).toHaveBeenCalledWith(
    "list-1_bob@example.com",
    "list-1",
    "test-uid",
  );
});
```

- [ ] **Step 2: Run, expect failure**

Run: `npm test -- src/contexts/ListsContext.test.jsx`
Expected: FAIL.

- [ ] **Step 3: Rewire `ListsContext.jsx`**

- Remove `findUserByEmail` from the `../services/lists` import.
- Add: `import { normalizeEmailKey } from "../utils/email";` and `import { createListInvite, subscribeToIncomingListInvites, acceptListInvite as serviceAcceptListInvite, declineListInvite as serviceDeclineListInvite, revokeListInvite as serviceRevokeListInvite } from "../services/listInvites";`
- Delete the `lookupInvitee` function and its entry in the `value` object.
- Replace `shareList`:

```js
const shareList = async (listId, email) => {
  if (!user || !profile?.nickname) return;
  const toEmailKey = normalizeEmailKey(email);
  if (toEmailKey === normalizeEmailKey(user.email)) {
    setListsError(t("share.cannotShareWithSelf"));
    return;
  }
  const listName = lists?.[listId]?.listName ?? currentListName ?? "";
  await createListInvite(listId, listName, user.uid, profile.nickname, toEmailKey);
};
```

(Use whatever this file already has to name the list — check for `lists[listId].listName` / `currentListName`.)

- Replace the `findUserByEmail` block in `sendList` with:

```js
const toEmailKey = normalizeEmailKey(email);
if (toEmailKey === normalizeEmailKey(user.email)) {
  setListsError(t("share.cannotShareWithSelf"));
  return;
}
await serviceCreateListSend(user.uid, profile.nickname, toEmailKey, listName, items);
```

- Change the incoming-sends `useEffect` to key on `user.email`:
  - guard `if (!user?.email) { setIncomingListSends([]); return undefined; }`
  - `subscribeToIncomingListSends(normalizeEmailKey(user.email), setIncomingListSends, (err) => setListsError(err.message))`
  - dependency array `[user]` → `[user?.email]` (or keep `[user]`; match the file's convention).
- Add a sibling `useEffect` + state for invites:

```js
const [incomingListInvites, setIncomingListInvites] = useState([]);

useEffect(() => {
  if (!user?.email) {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setIncomingListInvites([]);
    return undefined;
  }
  const unsub = subscribeToIncomingListInvites(
    normalizeEmailKey(user.email),
    setIncomingListInvites,
    (err) => setListsError(err.message),
  );
  return () => unsub();
}, [user]);
```

- Add the handlers:

```js
const acceptListInvite = async (invite) => {
  if (!user) return;
  await serviceAcceptListInvite(invite.id, invite.listId, user.uid);
};
const declineListInvite = async (inviteId) => {
  await serviceDeclineListInvite(inviteId);
};
const revokeListInvite = async (inviteId) => {
  await serviceRevokeListInvite(inviteId);
};
```

- Add `incomingListInvites`, `acceptListInvite`, `declineListInvite`, `revokeListInvite` to the `value` object; remove `lookupInvitee`.

- [ ] **Step 4: Delete `findUserByEmail`**

- `src/services/lists.real.js` — delete the `export async function findUserByEmail(...)`.
- `src/services/lists.mock.js` — delete its `findUserByEmail`.
- `src/services/lists.js` — remove `findUserByEmail` from the re-export list.
- `src/services/mockStore.js` — delete `export function findUserByEmail(...)`.
- `grep -rn "findUserByEmail" src/` → expect **zero** matches.

- [ ] **Step 5: Run the context + service tests**

Run: `npm test -- src/contexts/ListsContext.test.jsx src/services/lists.real.test.js src/services/mockStore.test.js`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/contexts/ListsContext.jsx src/contexts/ListsContext.test.jsx src/services/lists.real.js src/services/lists.mock.js src/services/lists.js src/services/mockStore.js
git commit -m "feat: ListsContext creates invites; delete findUserByEmail

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01N1C9sTpZ4nmmCiEgbEpE1g"
```

---

## Task 9: `useOutgoingListInvites` hook

**Files:**
- Create: `src/hooks/useOutgoingListInvites.js`
- Test: `src/hooks/useOutgoingListInvites.test.js`

**Interfaces:**
- Consumes: `subscribeToOutgoingListInvites` (Task 6), `useAuth` for the current uid.
- Produces: `useOutgoingListInvites(listId): Array<inviteDoc>` — live pending outgoing invites for `listId` created by the current user; `[]` until loaded or when `listId` is falsy.

- [ ] **Step 1: Write the failing test**

`src/hooks/useOutgoingListInvites.test.js` (mirror `useUserNicknames.test.js` structure):

```js
import { renderHook, waitFor } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { useOutgoingListInvites } from "./useOutgoingListInvites";

vi.mock("../contexts/AuthContext", () => ({
  useAuth: () => ({ user: { uid: "u-1" } }),
}));

const subscribeToOutgoingListInvites = vi.fn();
vi.mock("../services/listInvites", () => ({
  subscribeToOutgoingListInvites: (...a) => subscribeToOutgoingListInvites(...a),
}));

describe("useOutgoingListInvites", () => {
  it("returns [] and does not subscribe when listId is falsy", () => {
    const { result } = renderHook(() => useOutgoingListInvites(null));
    expect(result.current).toEqual([]);
    expect(subscribeToOutgoingListInvites).not.toHaveBeenCalled();
  });

  it("subscribes for the given list + current uid and surfaces the invites", async () => {
    subscribeToOutgoingListInvites.mockImplementation((_listId, _uid, onNext) => {
      onNext([{ id: "list-1_b@x.com", toEmailKey: "b@x.com", status: "pending" }]);
      return () => {};
    });
    const { result } = renderHook(() => useOutgoingListInvites("list-1"));
    await waitFor(() =>
      expect(result.current).toEqual([
        { id: "list-1_b@x.com", toEmailKey: "b@x.com", status: "pending" },
      ]),
    );
    expect(subscribeToOutgoingListInvites).toHaveBeenCalledWith(
      "list-1",
      "u-1",
      expect.any(Function),
      expect.any(Function),
    );
  });
});
```

- [ ] **Step 2: Run, expect failure**

Run: `npm test -- src/hooks/useOutgoingListInvites.test.js`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement**

`src/hooks/useOutgoingListInvites.js`:

```js
import { useEffect, useState } from "react";
import { useAuth } from "../contexts/AuthContext";
import { subscribeToOutgoingListInvites } from "../services/listInvites";

export function useOutgoingListInvites(listId) {
  const { user } = useAuth();
  const [invites, setInvites] = useState([]);

  useEffect(() => {
    if (!listId || !user?.uid) {
      setInvites([]);
      return undefined;
    }
    const unsub = subscribeToOutgoingListInvites(
      listId,
      user.uid,
      setInvites,
      () => {
        // A transient failure just means the pending list is stale for a
        // render — not worth a UI error.
      },
    );
    return () => unsub();
  }, [listId, user?.uid]);

  return invites;
}
```

- [ ] **Step 4: Run, expect pass**

Run: `npm test -- src/hooks/useOutgoingListInvites.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/hooks/useOutgoingListInvites.js src/hooks/useOutgoingListInvites.test.js
git commit -m "feat: add useOutgoingListInvites hook

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01N1C9sTpZ4nmmCiEgbEpE1g"
```

---

## Task 10: `ShareListModal` — echo confirm + pending invites

**Files:**
- Modify: `src/components/modals/ShareListModal.jsx`
- Modify: `src/components/modals/ShareListModal.test.jsx`
- Modify: `src/pages/ListDetailsPage.jsx`
- Modify: `src/locales/sk.json`, `src/locales/en.json`

**Interfaces:**
- Consumes: `useOutgoingListInvites` (Task 9); `onShare(listId, email)` and a new `onRevokeInvite(inviteId)` prop.
- Produces: props changed — `onLookupInvitee` removed, `onRevokeInvite` added.

- [ ] **Step 1: Add i18n keys**

Add to both `src/locales/sk.json` and `src/locales/en.json` under the existing `common` / `share` objects:

| key | sk | en |
| --- | --- | --- |
| `common.back` | `Späť` | `Back` |
| `share.confirmSharePrompt` | `Poslať pozvánku na {{email}}?` | `Send an invite to {{email}}?` |
| `share.confirmShareCta` | `Poslať pozvánku` | `Send invite` |
| `share.inviteSent` | `Pozvánka odoslaná na {{email}}.` | `Invite sent to {{email}}.` |
| `share.pendingInvitesTitle` | `Čakajúce pozvánky` | `Pending invites` |
| `share.revokeInvite` | `Zrušiť` | `Cancel` |

- [ ] **Step 2: Update the component test**

In `src/components/modals/ShareListModal.test.jsx`:
- Remove any `onLookupInvitee` prop and its assertions.
- Mock the hook: `vi.mock("../../hooks/useOutgoingListInvites", () => ({ useOutgoingListInvites: () => [] }))` (override per-test where needed).
- Add:

```js
it("shows an echo confirm before sharing, then calls onShare on confirm", async () => {
  const onShare = vi.fn().mockResolvedValue();
  renderModal({ onShare }); // the file's render helper
  await userEvent.type(screen.getByPlaceholderText("e-mailová adresa"), "bob@example.com");
  await userEvent.click(screen.getByRole("button", { name: "Pozvať" }));
  expect(screen.getByText("Poslať pozvánku na bob@example.com?")).toBeInTheDocument();
  expect(onShare).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole("button", { name: "Poslať pozvánku" }));
  expect(onShare).toHaveBeenCalledWith(expect.anything(), "bob@example.com");
});

it("Back returns from the confirm to the input keeping the typed email", async () => {
  renderModal();
  await userEvent.type(screen.getByPlaceholderText("e-mailová adresa"), "bob@example.com");
  await userEvent.click(screen.getByRole("button", { name: "Pozvať" }));
  await userEvent.click(screen.getByRole("button", { name: "Späť" }));
  expect(screen.getByPlaceholderText("e-mailová adresa")).toHaveValue("bob@example.com");
});

it("lists pending outgoing invites and calls onRevokeInvite", async () => {
  // override the hook mock for this test to return one invite
  const onRevokeInvite = vi.fn().mockResolvedValue();
  renderModal({ onRevokeInvite, outgoingInvitesOverride: [{ id: "l1_b@x.com", toEmailKey: "b@x.com" }] });
  expect(screen.getByText("b@x.com")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Zrušiť" }));
  expect(onRevokeInvite).toHaveBeenCalledWith("l1_b@x.com");
});
```

Adapt `renderModal` to the file's actual helper; if the hook needs a per-test return value, use `vi.mocked(useOutgoingListInvites).mockReturnValue(...)`.

- [ ] **Step 3: Run, expect failure**

Run: `npm test -- src/components/modals/ShareListModal.test.jsx`
Expected: FAIL.

- [ ] **Step 4: Rework the component**

In `src/components/modals/ShareListModal.jsx`:
- Remove the `onLookupInvitee` prop from the signature and propTypes; add `onRevokeInvite` (`PropTypes.func.isRequired`).
- Remove the `pendingInvitee` state and the async lookup path from PR #237's version if present (we branched from main, so main's version is the plain one-step form — confirm and keep this simple).
- Add local state `const [pendingEmail, setPendingEmail] = useState(null);`
- Submit handler for the input step: `const handleContinue = () => { const v = email.trim(); if (!v) return; setLocalError(null); setPendingEmail(v); };`
- `handleBack = () => setPendingEmail(null);` (keep `email` as-is).
- `handleConfirm = async () => { setSubmitting(true); try { await onShare(listId, pendingEmail); setEmail(""); setPendingEmail(null); } catch (err) { setLocalError(err.message); } finally { setSubmitting(false); } }`
- Render: when `pendingEmail` is set, show a `ConfirmPrompt` (`t("share.confirmSharePrompt", { email: pendingEmail })`), `ErrorText` if `localError`, and a `ConfirmButtons` row with a ghost `Back` button (`handleBack`) and a primary `t("share.confirmShareCta")` button (`handleConfirm`). Otherwise show the existing `Input` + a primary button labelled `t("share.invite")` wired to `handleContinue`.
- Add styled components `ConfirmPrompt`, `ConfirmButtons` sourced from `theme` (copy the token usage from `MembersList`/existing styled blocks — `props.theme.colors.text`, `props.theme.spacing` if present).
- Below the members list, add a pending-invites section:

```jsx
const outgoingInvites = useOutgoingListInvites(listId);
// ...
{outgoingInvites.length > 0 && (
  <PendingInvites>
    <PendingTitle>{t("share.pendingInvitesTitle")}</PendingTitle>
    {outgoingInvites.map((inv) => (
      <PendingRow key={inv.id}>
        <span>{inv.toEmailKey}</span>
        <Button visible btnType="ghost" clicked={() => onRevokeInvite(inv.id)}>
          {t("share.revokeInvite")}
        </Button>
      </PendingRow>
    ))}
  </PendingInvites>
)}
```

Style `PendingInvites`/`PendingTitle`/`PendingRow` after `MembersList`/its children.

- [ ] **Step 5: Wire `ListDetailsPage`**

In `src/pages/ListDetailsPage.jsx`:
- Pull `revokeListInvite` from `useListsContext()` (add to the existing destructure alongside `shareList`).
- On `<ShareListModal>`, remove any `onLookupInvitee`; add `onRevokeInvite={revokeListInvite}`.

- [ ] **Step 6: Run**

Run: `npm test -- src/components/modals/ShareListModal.test.jsx src/pages/ListDetailsPage.test.jsx`
Expected: PASS. Fix any `ListDetailsPage.test.jsx` breakage from the prop change (those tests currently drive `handleShare`; the extra confirm click may need adding — update them to click through the echo step).

- [ ] **Step 7: Commit**

```bash
git add src/components/modals/ShareListModal.jsx src/components/modals/ShareListModal.test.jsx src/pages/ListDetailsPage.jsx src/pages/ListDetailsPage.test.jsx src/locales/sk.json src/locales/en.json
git commit -m "feat: echo-confirm + pending invites in ShareListModal

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01N1C9sTpZ4nmmCiEgbEpE1g"
```

---

## Task 11: `SendListModal` — echo confirm

**Files:**
- Modify: `src/components/modals/SendListModal.jsx`
- Modify: `src/components/modals/SendListModal.test.jsx`
- Modify: `src/pages/ListDetailsPage.jsx` (remove any `onLookupInvitee` on `<SendListModal>` — none on main, so verify only)
- Modify: `src/locales/sk.json`, `src/locales/en.json`

**Interfaces:**
- Consumes: `onSend(email)`.
- Produces: no `onLookupInvitee` prop; a local echo-confirm step.

- [ ] **Step 1: Add i18n keys**

| key | sk | en |
| --- | --- | --- |
| `share.confirmSendPrompt` | `Poslať zoznam na {{email}}?` | `Send the list to {{email}}?` |
| `share.confirmSendCta` | `Poslať` | `Send` |

(`common.back` already added in Task 10.)

- [ ] **Step 2: Update the test**

In `src/components/modals/SendListModal.test.jsx`:

```js
it("echoes the address for confirmation, then sends on confirm", async () => {
  const onSend = vi.fn().mockResolvedValue();
  renderModal({ onSend });
  await userEvent.type(screen.getByPlaceholderText("e-mailová adresa"), "bob@example.com");
  await userEvent.click(screen.getByRole("button", { name: "Poslať" }));
  expect(screen.getByText("Poslať zoznam na bob@example.com?")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Poslať", exact: true }));
  // NOTE: the confirm CTA reuses "Poslať" — disambiguate by step or test id if needed
  expect(onSend).toHaveBeenCalledWith("bob@example.com");
});
```

If the confirm CTA label collides with the first-step button label, give the confirm CTA `share.confirmSendCta` = `Odoslať` in sk instead (`Send` in en) to keep them distinct, and update this test.

- [ ] **Step 3: Run, expect failure**

Run: `npm test -- src/components/modals/SendListModal.test.jsx`
Expected: FAIL.

- [ ] **Step 4: Rework the component**

Same shape as Task 10's ShareListModal changes: `pendingEmail` state, `handleContinue` / `handleBack` / `handleConfirm`, echo `t("share.confirmSendPrompt", { email })`, ghost Back + primary `t("share.confirmSendCta")`. Remove any `onLookupInvitee`/`pendingInvitee` code (main's version has none — confirm and leave the success (`sent`) branch intact). Keep the post-send `sent` success state.

- [ ] **Step 5: Run**

Run: `npm test -- src/components/modals/SendListModal.test.jsx src/pages/ListDetailsPage.test.jsx`
Expected: PASS (update the ListDetailsPage send-flow tests to click through the echo step).

- [ ] **Step 6: Commit**

```bash
git add src/components/modals/SendListModal.jsx src/components/modals/SendListModal.test.jsx src/pages/ListDetailsPage.test.jsx src/locales/sk.json src/locales/en.json
git commit -m "feat: echo-confirm in SendListModal

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01N1C9sTpZ4nmmCiEgbEpE1g"
```

---

## Task 12: `IncomingListInvites` component + `ListEditorPage` wiring

**Files:**
- Create: `src/components/lists/IncomingListInvites.jsx`
- Test: `src/components/lists/IncomingListInvites.test.jsx`
- Modify: `src/pages/ListEditorPage.jsx`
- Modify: `src/pages/ListEditorPage.test.jsx`
- Modify: `src/locales/sk.json`, `src/locales/en.json`

**Interfaces:**
- Consumes: `incomingListInvites`, `acceptListInvite`, `declineListInvite` from `useListsContext()`.
- Produces: `<IncomingListInvites invites onAccept onDecline respondingId />` — `onAccept(invite)`, `onDecline(inviteId)`.

- [ ] **Step 1: Add i18n keys**

| key | sk | en |
| --- | --- | --- |
| `listInvites.pendingTitle` | `Pozvánky do zoznamov` | `List invitations` |
| `listInvites.from` | `{{nickname}} ťa pozýva do zoznamu {{listName}}` | `{{nickname}} invited you to the list {{listName}}` |
| `listInvites.accept` | `Prijať` | `Accept` |
| `listInvites.decline` | `Odmietnuť` | `Decline` |

- [ ] **Step 2: Write the failing component test**

`src/components/lists/IncomingListInvites.test.jsx`:

```js
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi } from "vitest";
import { I18nextProvider } from "react-i18next";
import i18n from "../../i18n"; // match how other component tests get i18n
import { ThemeProvider } from "styled-components";
import theme from "../../theme";
import IncomingListInvites from "./IncomingListInvites";

const wrap = (ui) => (
  <I18nextProvider i18n={i18n}>
    <ThemeProvider theme={theme}>{ui}</ThemeProvider>
  </I18nextProvider>
);

const invite = {
  id: "l1_b@x.com",
  listId: "l1",
  listName: "Nákup",
  fromNickname: "alica",
  toEmailKey: "b@x.com",
  status: "pending",
};

describe("IncomingListInvites", () => {
  it("renders nothing when there are no invites", () => {
    const { container } = render(wrap(<IncomingListInvites invites={[]} onAccept={() => {}} onDecline={() => {}} />));
    expect(container).toBeEmptyDOMElement();
  });

  it("renders a row and fires onAccept / onDecline", async () => {
    const onAccept = vi.fn();
    const onDecline = vi.fn();
    render(wrap(<IncomingListInvites invites={[invite]} onAccept={onAccept} onDecline={onDecline} />));
    expect(screen.getByText(/alica/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Prijať" }));
    expect(onAccept).toHaveBeenCalledWith(invite);
    await userEvent.click(screen.getByRole("button", { name: "Odmietnuť" }));
    expect(onDecline).toHaveBeenCalledWith("l1_b@x.com");
  });
});
```

- [ ] **Step 3: Run, expect failure**

Run: `npm test -- src/components/lists/IncomingListInvites.test.jsx`
Expected: FAIL — module not found.

- [ ] **Step 4: Implement the component**

`src/components/lists/IncomingListInvites.jsx` — model on `IncomingListSends.jsx` but with no items/expand logic:

```jsx
import PropTypes from "prop-types";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import Button from "../ui/Button";

const Wrapper = styled.div`
  border-bottom: 1px solid ${(props) => props.theme.colors.border};
`;
const SectionLabel = styled.div`
  padding: 18px 12px 8px;
  font-size: 0.88rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: ${(props) => props.theme.colors.textMuted};
`;
const Row = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  padding: 11px 12px;
  border-bottom: 1px solid ${(props) => props.theme.colors.border};
  &:last-child { border-bottom: none; }
`;
const Info = styled.div`
  min-width: 0;
  font-size: 0.9rem;
  color: ${(props) => props.theme.colors.text};
`;
const Actions = styled.div`
  display: flex;
  gap: 8px;
  flex-shrink: 0;
`;

function IncomingListInvites({ invites, onAccept, onDecline, respondingId }) {
  const { t } = useTranslation();
  if (!invites || invites.length === 0) return null;
  return (
    <Wrapper>
      <SectionLabel>{t("listInvites.pendingTitle")}</SectionLabel>
      {invites.map((inv) => (
        <Row key={inv.id}>
          <Info>
            {t("listInvites.from", {
              nickname: String(inv.fromNickname),
              listName: String(inv.listName),
            })}
          </Info>
          <Actions>
            <Button
              visible
              btnType="ghost"
              disabled={respondingId === inv.id}
              clicked={() => onDecline(inv.id)}
            >
              {t("listInvites.decline")}
            </Button>
            <Button
              visible
              disabled={respondingId === inv.id}
              clicked={() => onAccept(inv)}
            >
              {t("listInvites.accept")}
            </Button>
          </Actions>
        </Row>
      ))}
    </Wrapper>
  );
}

IncomingListInvites.propTypes = {
  invites: PropTypes.arrayOf(PropTypes.object).isRequired,
  onAccept: PropTypes.func.isRequired,
  onDecline: PropTypes.func.isRequired,
  respondingId: PropTypes.string,
};
IncomingListInvites.defaultProps = { respondingId: null };

export default IncomingListInvites;
```

Confirm `theme.colors.border` / `textMuted` exist in `src/theme.js`; if the names differ, use the ones `IncomingListSends.jsx` uses.

- [ ] **Step 5: Wire `ListEditorPage`**

In `src/pages/ListEditorPage.jsx`:
- `import IncomingListInvites from "../components/lists/IncomingListInvites";`
- From `useListsContext()` destructure add `incomingListInvites`, `acceptListInvite`, `declineListInvite`.
- Add `const [respondingInviteId, setRespondingInviteId] = useState(null);`
- Handlers:

```js
const acceptInviteHandler = async (invite) => {
  setRespondingInviteId(invite.id);
  try {
    await acceptListInvite(invite);
  } finally {
    setRespondingInviteId(null);
  }
};
const declineInviteHandler = async (inviteId) => {
  setRespondingInviteId(inviteId);
  try {
    await declineListInvite(inviteId);
  } finally {
    setRespondingInviteId(null);
  }
};
```

- Render just above `<IncomingListSends ... />`:

```jsx
<IncomingListInvites
  invites={incomingListInvites}
  respondingId={respondingInviteId}
  onAccept={acceptInviteHandler}
  onDecline={declineInviteHandler}
/>
```

- [ ] **Step 6: Update `ListEditorPage.test.jsx`**

Add the `incomingListInvites: []`, `acceptListInvite: vi.fn()`, `declineListInvite: vi.fn()` entries to whatever `useListsContext` mock the file uses (so existing tests don't break), and one focused test: render with a seeded invite in the context mock, click `Prijať`, assert `acceptListInvite` was called with the invite.

- [ ] **Step 7: Run**

Run: `npm test -- src/components/lists/IncomingListInvites.test.jsx src/pages/ListEditorPage.test.jsx`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add src/components/lists/IncomingListInvites.jsx src/components/lists/IncomingListInvites.test.jsx src/pages/ListEditorPage.jsx src/pages/ListEditorPage.test.jsx src/locales/sk.json src/locales/en.json
git commit -m "feat: incoming collaborate-invite list on the lists page

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01N1C9sTpZ4nmmCiEgbEpE1g"
```

---

## Task 13: Delete a list's invites when the list is deleted

**Files:**
- Modify: `src/services/lists.real.js` (`deleteList`)
- Modify: `src/services/lists.mock.js` / `src/services/mockStore.js` (`deleteList`)
- Modify: `src/services/lists.real.test.js`

**Interfaces:**
- Consumes: nothing new.
- Produces: `deleteList(listId)` also removes every `listInvites` doc with `listId == listId`.

- [ ] **Step 1: Update `lists.real.test.js`**

Find the `deleteList` test. Add a `getDocs` mock returning two fake invite docs and assert both are `batch.delete`d (or `deleteDoc`d) along with the list. Match the file's existing mock style for `getDocs`/`writeBatch`.

```js
it("deleteList also deletes the list's pending invites", async () => {
  getDocs.mockResolvedValueOnce({
    forEach: (fn) =>
      [{ ref: { path: "listInvites/l1_a@x.com" } }, { ref: { path: "listInvites/l1_b@x.com" } }].forEach(fn),
  });
  const batch = { delete: vi.fn(), commit: vi.fn().mockResolvedValue() };
  writeBatch.mockReturnValueOnce(batch);
  await deleteList("l1");
  expect(batch.delete).toHaveBeenCalledWith(expect.objectContaining({ path: "listInvites/l1_a@x.com" }));
  expect(batch.delete).toHaveBeenCalledWith(expect.objectContaining({ path: "listInvites/l1_b@x.com" }));
});
```

Adapt to the real signature/shape of the existing `deleteList` (it may currently be a single `deleteDoc`; if so this task converts it to a `writeBatch` that deletes the invites and the list doc together).

- [ ] **Step 2: Run, expect failure**

Run: `npm test -- src/services/lists.real.test.js`
Expected: FAIL.

- [ ] **Step 3: Implement**

In `src/services/lists.real.js` `deleteList`:

```js
export async function deleteList(listId) {
  const db = getFirebaseDb();
  const invitesSnap = await getDocs(
    query(collection(db, "listInvites"), where("listId", "==", listId)),
  );
  const batch = writeBatch(db);
  invitesSnap.forEach((d) => batch.delete(d.ref));
  batch.delete(doc(db, "lists", listId));
  await batch.commit();
}
```

Add `getDocs`, `query`, `where`, `collection`, `writeBatch` to imports if missing. (If `deleteList` currently also cascades items/notes, preserve that logic and just add the invites deletion to the same batch or a preceding one.)

In `src/services/mockStore.js` `deleteList` (or wherever the mock implements it): after deleting the list, `for (const [id, inv] of listInvitesById) if (inv.listId === listId) listInvitesById.delete(id);` then `listInvitesTopic.publish()`.

- [ ] **Step 4: Run, expect pass**

Run: `npm test -- src/services/lists.real.test.js src/services/mockStore.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/services/lists.real.js src/services/lists.mock.js src/services/mockStore.js src/services/lists.real.test.js
git commit -m "feat: cascade-delete listInvites when a list is deleted

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01N1C9sTpZ4nmmCiEgbEpE1g"
```

---

## Task 14: e2e coverage

**Files:**
- Modify: `e2e/send-list.spec.js`
- Create: `e2e/share-list.spec.js`

**Interfaces:**
- Consumes: mock accounts `alice@example.com` / `Alice1234`, `bob@example.com` / `Bob12345` (from `src/services/mockStore.js` seed, per CLAUDE.md).

- [ ] **Step 1: Fix `send-list.spec.js` for the email-key path**

Run it first: `npm run test:e2e -- send-list`. The existing flow (alice sends "Darčeky" to bob by email, bob accepts) should still pass end-to-end because the modal still takes an email and the recipient still resolves a pending send — only the internal key changed. If the "Zoznam bol odoslaný" success copy moved behind the new echo-confirm step, add:

```js
await page.getByRole("button", { name: "Poslať", exact: true }).click();          // step 1: continue
await expect(page.getByText("Poslať zoznam na bob@example.com?")).toBeVisible();   // echo
await page.getByRole("button", { name: /Odoslať|Poslať/, exact: true }).click();   // confirm CTA
await expect(page.getByText("Zoznam bol odoslaný")).toBeVisible();
```

(Use the exact confirm CTA label chosen in Task 11.)

- [ ] **Step 2: Write the collaborate-share e2e**

`e2e/share-list.spec.js`:

```js
import { test, expect } from "@playwright/test";
import { ALICE, BOB, login, openNav } from "./helpers.js";

test.describe("share a list with another user", () => {
  test("alice invites bob to a list; bob accepts and can edit it", async ({ page }) => {
    await login(page, ALICE);
    await page.click("text=Darčeky");
    await page.waitForSelector("text=Sviečka");

    await page.getByLabel("Zdieľať zoznam").click();
    await expect(page.getByRole("heading", { name: "Zdieľať zoznam" })).toBeVisible();
    await page.getByPlaceholder("e-mailová adresa").fill(BOB.email);
    await page.getByRole("button", { name: "Pozvať" }).click();
    await expect(page.getByText(`Poslať pozvánku na ${BOB.email}?`)).toBeVisible();
    await page.getByRole("button", { name: "Poslať pozvánku" }).click();
    // pending invite row now visible
    await expect(page.getByText(BOB.email)).toBeVisible();
    await page.getByRole("button", { name: "Zatvoriť" }).first().click();

    // switch to bob via inline login (see send-list.spec.js note about mock store)
    await openNav(page);
    await page.getByRole("button", { name: /^alice/ }).click();
    await page.getByRole("link", { name: "Profil" }).click();
    await page.waitForURL("**/profile");
    await page.getByRole("button", { name: "Odhlásiť" }).click();
    await page.waitForURL("**/");
    await page.getByRole("link", { name: "Prihlásenie" }).click();
    await page.getByPlaceholder("e-mailová adresa").fill(BOB.email);
    await page.getByPlaceholder("heslo").fill(BOB.password);
    await page.getByRole("button", { name: "Prihlásiť" }).click();
    await page.waitForURL("**/");

    await expect(page.getByText(/pozýva ťa do zoznamu Darčeky/)).toBeVisible();
    await page.getByRole("button", { name: "Prijať" }).click();

    await page.click("text=Darčeky");
    await expect(page.getByText("Sviečka")).toBeVisible();
  });
});
```

Adjust selectors/labels to the real DOM (aria-labels for the share icon button, the login button text, the `listInvites.from` rendered string). Run iteratively until green.

- [ ] **Step 3: Run the e2e suite for these specs**

Run: `npm run test:e2e -- send-list share-list`
Expected: PASS. (The wider e2e suite has known pre-existing failures per project notes — do not chase those here.)

- [ ] **Step 4: Commit**

```bash
git add e2e/send-list.spec.js e2e/share-list.spec.js
git commit -m "test(e2e): collaborate-share invite accept flow

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01N1C9sTpZ4nmmCiEgbEpE1g"
```

---

## Task 15: Docs + version bump + final verification

**Files:**
- Modify: `CLAUDE.md`
- Modify: `package.json`

- [ ] **Step 1: Update `CLAUDE.md` data model**

In the Firestore data-model section:
- Add under the collection list:

```
listInvites/{inviteId}        ← inviteId = "{listId}_{toEmailKey}"; a pending
  listId, listName              collaborate-share invite. Resolved by the
  fromUid, fromNickname         recipient's client via request.auth.token.email;
  toEmailKey                    the sharer never looks up the address, so a typo
  status: pending|accepted|declined   just yields an unclaimed invite.
  createdAt, respondedAt
```

- On the `listSends` line, change the recipient key note to `toEmailKey` (was `toUid`).
- In the security-rules paragraph, add: "`users/{uid}` is readable only by exact-id `get` (no client queries) — sharing resolves recipients via `listInvites`/`listSends` keyed by `request.auth.token.email`, not by querying `users`. An invite addressee may add only themselves to a list's `members`/`sharedWith` (`isSelfJoinViaInvite`)."

- [ ] **Step 2: Pull main fresh, then bump the version**

```bash
git fetch origin
git rebase origin/main    # or merge — match the repo's convention; resolve nothing unexpected
```

Then set `package.json` `"version"` to `0.25.7` (confirm `origin/main` is still at `0.25.6`; if it moved, use the next patch above whatever is there).

- [ ] **Step 3: Full verification**

Run each and confirm PASS:

```bash
npm run lint
npm test
npm run test:rules
npm run build
```

For `npm run test:e2e` — run it, expect the pre-existing known failures only; `send-list` and `share-list` must pass. Record the before/after count.

- [ ] **Step 4: Confirm `findUserByEmail` is gone**

Run: `grep -rn "findUserByEmail\|lookupInvitee\|toUid" src/ firestore.rules`
Expected: no matches in `src/` or `firestore.rules` (test files under `firestore-tests/` that reference historic `toUid` in unrelated contexts are fine to inspect, but the `listSends` rules must not).

- [ ] **Step 5: Commit**

```bash
git add CLAUDE.md package.json
git commit -m "docs: document listInvites + users lockdown; bump to 0.25.7

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01N1C9sTpZ4nmmCiEgbEpE1g"
```

- [ ] **Step 6: Push and open the PR**

```bash
git push -u origin issue-43-share-invite-no-enumeration
gh pr create --title "Share by invite — remove account enumeration (issue #43)" --body "$(cat <<'EOF'
Reframes issue #43. Instead of a client-side email→account confirm step (PR #237,
now superseded), sharing is an email-addressed invite the recipient claims after
auth. The sharer performs no lookup and learns nothing about whether an address
is registered.

## Changes
- New `listInvites/{listId}_{toEmailKey}` collection + rules; new `lists`
  update-rule branch `isSelfJoinViaInvite()` letting an addressee add only
  themselves.
- `listSends` re-keyed `toUid` → `toEmailKey` (in-flight pending sends are
  dropped — see below).
- `findUserByEmail` deleted; `users` reads locked to exact-id `get` (no client
  queries).
- Share/Send modals keep a confirm step, reduced to a plain typed-email echo.
- New `IncomingListInvites` list on the lists page; `useOutgoingListInvites`
  hook powers a pending-invites section with revoke in the Share modal.
- Version 0.25.6 → 0.25.7.

## Deploy note
Re-keying `listSends` orphans any **pending** copy-sends in prod at deploy time.
Per design decision these are dropped (senders re-send); check the pending count
before deploy.

Closes #43. Supersedes #237 (please close that PR).

🤖 Generated with [Claude Code](https://claude.com/claude-code)
EOF
)"
```

---

## Self-Review

**1. Spec coverage**

| Spec section | Task |
| --- | --- |
| `normalizeEmailKey` util | 5 |
| `listInvites` collection + shape | 2 (rules), 6 (service) |
| `listInvites` rules (create/read/update/delete) | 2 |
| `lists` self-join branch | 3 |
| `listSends` re-key (rules) | 4 |
| `listSends` re-key (client) | 7 |
| `users` get/list split | 1 |
| `findUserByEmail` deletion | 8 |
| `ListsContext` `shareList`/`sendList`/subscriptions/accept/decline/revoke | 8 |
| `useOutgoingListInvites` hook | 9 |
| ShareListModal echo confirm + pending invites + revoke | 10 |
| SendListModal echo confirm | 11 |
| `IncomingListInvites` + ListEditorPage wiring | 12 |
| i18n keys | 10, 11, 12 |
| `deleteList` invite cleanup | 13 |
| Rules tests | 1–4 |
| Unit/component tests | 5–13 |
| e2e | 14 |
| CLAUDE.md + version bump | 15 |
| Drop in-flight `listSends` (no migration) | 15 Step 2 note + PR body deploy note |

No spec requirement is left without a task.

**2. Placeholder scan** — every code step carries real code. The e2e task explicitly says "adjust selectors to the real DOM and run iteratively" — that is guidance for a genuinely environment-dependent step, not a deferred placeholder; the spec structure and assertions are all concrete.

**3. Type consistency**
- Invite id format `"{listId}_{toEmailKey}"` — identical in rules (Task 2/3), real service (Task 6), mock (Task 6), tests.
- `createListInvite(listId, listName, fromUid, fromNickname, toEmailKey)` — same arg order in real (6), mock (6), facade (6), context call site (8), context test (8).
- `acceptListInvite(inviteId, listId, uid)` at the service layer (6, 9) vs `acceptListInvite(invite)` at the context layer (8) vs `onAccept(invite)` at the component layer (12) — deliberate: the context unwraps `invite` into `(invite.id, invite.listId, user.uid)`. Stated in Task 8's Interfaces block and Task 12.
- `subscribeToIncomingListInvites(emailKey, onNext, onError)` and `subscribeToOutgoingListInvites(listId, fromUid, onNext, onError)` — consistent across 6, 9, and the context (8).
- `subscribeToIncomingListSends` first arg is now `emailKey` everywhere (7, 8).
- i18n keys: `share.confirmSharePrompt` / `share.confirmShareCta` / `share.confirmSendPrompt` / `share.confirmSendCta` / `share.pendingInvitesTitle` / `share.revokeInvite` / `share.inviteSent` / `common.back` / `listInvites.*` — introduced once (Tasks 10–12), referenced consistently.

One deliberate open choice: the Send modal confirm CTA label (`share.confirmSendCta`) may need to be `Odoslať` rather than `Poslať` to stay distinct from the first-step button in tests/e2e — Tasks 11 and 14 both call this out and stay consistent with each other.
