# Handoff: Send-a-list-to-another-user — final review fix wave

**Status:** Implementation complete (11/11 tasks), final whole-branch review complete. Fixes for the review's findings are the only remaining work before this branch is ready to finish.

**Date:** 2026-08-17

**Branch:** `docs/send-list-to-user-design`
**HEAD at handoff:** `2f639692b2d1a6c895bd9e6112d8be59875f24c2`
**Base (tip of `main` before this feature):** `e436b9048c442070e3c17516db8744bd4a3d03b8`

---

## What this feature is

A "send a list to another user" feature for this Slovak shopping-list PWA. A list owner emails an invite to another user; the recipient sees it as a pending invite and, on accept, gets an independent copy of the list plus the items merged into their own catalog. New top-level Firestore collection: `listSends/{sendId}`, holding an item-text + category-name snapshot taken at send time.

Full plan (already executed): `docs/superpowers/plans/2026-08-17-send-list-to-user.md`

## What's been completed

1. ✓ All 11 plan tasks implemented via `superpowers:subagent-driven-development` — Firestore rules, mock store, service layer, `ListsContext`, `SendListModal`, `IncomingListSends`, wiring into both pages, e2e coverage, version bump (`0.23.0`).
2. ✓ Every task passed its own task-scoped spec+quality review, with fix rounds where needed (3 fix rounds total across the whole plan — see ledger below).
3. ✓ Full whole-branch final review completed (dispatched on Opus). Result: **"Ready to merge? With fixes"** — 2 Critical, 3 Important, 8 Minor findings.
4. ✓ Human partner decision on scope: **fix everything, including the deploy-order (CI/CD) change**, before finishing this branch.

**Not yet done:** the fix wave itself. This handoff exists because the fix-wave dispatch was interrupted before it started.

## Where everything lives

- **Plan:** `docs/superpowers/plans/2026-08-17-send-list-to-user.md`
- **SDD workspace/ledger:** `.superpowers/sdd/2026-08-17-send-list-to-user/progress.md` (per-task history, fix rounds, deferred minors — read this for full context on what each task did and why)
- **Final review diff package:** `.superpowers/sdd/2026-08-17-send-list-to-user/review-e436b90..2f63969.diff` (full 16-commit diff the final reviewer read — regenerate with `scripts/review-package` from the `subagent-driven-development` skill if it's gone)
- **Task briefs/reports:** `.superpowers/sdd/2026-08-17-send-list-to-user/task-{1..11}-{brief,report}.md`

## Housekeeping note: stray uncommitted files

`git status --short` currently shows three modified-but-uncommitted files:
```
M src/components/ui/Modal.jsx
M src/contexts/CatalogContext.test.jsx
M src/services/mockStore.test.js
```
These were investigated during the plan's execution and are **pure Prettier-formatting diffs, no logic change** (`npx prettier --check` confirms the working tree matches Prettier's style; the committed versions don't). They predate this session's work and were deliberately left out of every task's commits as out-of-scope.

**Correction from the final reviewer (finding M5, see below):** the `mockStore.test.js` piece of this is **not actually unrelated** — it's an unformatted chunk of this feature's own Task 2 test code that Prettier fixed in the working tree but was never committed. So the committed branch has a real formatting violation in `mockStore.test.js` that this stray diff happens to fix. Recommendation: run `npm run format` and commit the result (folding in `mockStore.test.js`'s fix; the other two files' diffs are genuinely unrelated pre-existing debt — use your judgment on whether to fold those in too or split them out).

---

## Final review findings — full text

**Reviewer's overall verdict:** Ready to merge, with fixes. Architecture, rules design, service layering, field parity, i18n, and test structure were all praised as solid and consistent with the surrounding codebase.

### Critical (Must Fix)

**C1 — Missing Firestore composite index breaks the feature for 100% of users.**

`src/services/listSends.real.js:18-23` queries `where("toUid","==") + where("status","==") + orderBy("createdAt")`. Two equality filters combined with an `orderBy` on a third field requires a composite index `(toUid ASC, status ASC, createdAt ASC)` that does not exist — no `firestore.indexes.json` in the repo, no `"indexes"` key in `firebase.json`, CI only deploys `--only firestore:rules`. This is the **first query in the codebase that needs a composite index** (checked every other `.real.js` query). Nothing in the test suite catches this (rules emulator auto-creates indexes; mock mode has no Firestore; `listSends.real.test.js` mocks `firebase/firestore` wholesale).

Failure mode: `onSnapshot` errors `FAILED_PRECONDITION`, flows into `onError → setListsError(err.message)`, rendering a raw English Firestore error string inside the Slovak error banner on `ListEditorPage` for **every logged-in user** (the subscription is unconditional, not just for recipients).

**Recommended fix (reviewer's preference — no infra change needed):** drop `orderBy("createdAt")` from the query in `listSends.real.js` and sort client-side in the service function instead (`.sort((a,b) => a.createdAt - b.createdAt)`), matching the mock implementation's existing sort behavior. Makes real/mock behavior identical.

**Alternative fix:** add `firestore.indexes.json`, add `"indexes"` to `firebase.json`, change CI's `--only firestore:rules` to `--only firestore`, and let the index finish building before shipping. More moving parts, no clear advantage over the client-side-sort fix — prefer the recommended fix unless there's a reason to keep server-side ordering.

**C2 — Accepting an invite creates duplicate catalog categories (N+1 per new category name).**

`src/pages/ListEditorPage.jsx`'s `acceptSendHandler`: after resolving a category via `resolveOwnCategoryId(item.categoryName)`, it separately calls `saveToCatalog(item.text, item.categoryName)` — which **internally calls `resolveOwnCategoryId(categoryName)` again**. The plan predicted this second call is "harmless (idempotent: finds the just-created category)" — that's wrong.

`CatalogContext.jsx:154-172` resolves against the `categories` **React state array** captured at render time. The handler closes over that render's functions; nothing refreshes `categories` mid-handler (no `await` yields to a Firestore snapshot update). So for a send of two items sharing a not-yet-owned category name, you get: `resolveOwnCategoryId` creates `cat-A` (cached, used for both list items) → first `saveToCatalog` call's internal resolve misses the stale `categories` array, creates `cat-B` → second call misses again, creates `cat-C`. **Three categories named the same thing**, list items filed under `cat-A` (empty of catalog items), catalog items scattered across `cat-B`/`cat-C`. Fires whenever the recipient doesn't already own that category name — i.e., the common case for this feature.

**Recommended fix:** replace `saveToCatalog(item.text, item.categoryName)` with `addItemToCategory(categoryId, item.text)` — already exported from `CatalogContext.jsx:301`, takes the already-resolved id, no second resolve. Also eliminates the redundant round-trip the plan itself flagged as wasteful.

**Why this escaped every prior gate:** `ListEditorPage.test.jsx` mocks `resolveOwnCategoryId`/`saveToCatalog`, asserting call shape rather than effect; `e2e/send-list.spec.js` deliberately uses alice's "Darčeky" list whose only item is *uncategorized* (chosen specifically to keep that test unambiguous — see the comment at the top of that file), so the category/catalog path has zero integration coverage. **Add a regression test:** either an e2e scenario using a categorized item, or a `ListEditorPage.test.jsx` case asserting `resolveOwnCategoryId` is called exactly once *total* across the whole accept (not once per item sharing a category).

### Important (Should Fix — human has elected to fix these too, including I1)

**I1 — Deploy ordering is backwards for this change.** `.github/workflows/deploy.yml` deploys hosting first (line 69), Firestore rules second (line 81). Between those steps, the new client code is live while `listSends` has no matching rule → every user's new subscription gets `permission-denied`, the `onSnapshot` listener detaches permanently, and the error banner persists until they reload — even after rules land. **Fix:** swap the two deploy steps so rules deploy before hosting (or deploy rules manually ahead of merging this specific PR). This is a `.github/workflows/deploy.yml` change — treat as a CI/CD pipeline edit (confirm the new step order doesn't break anything else in the workflow before merging).

**I2 — The `create` rule for `listSends` validates identity but not shape.** Currently only checks `fromUid`, `status == "pending"`, `toUid != self`. Nothing constrains `listName`, `fromNickname`, `items`, `createdAt`, `respondedAt`. Since `users/{uid}` is readable by any authenticated user, any signed-up user can enumerate every uid and forge an invite with a malformed `listName` (e.g. an object instead of a string) that crashes the victim's `IncomingListSends` render (React throws rendering an object as a child) — and since `allow delete: if false`, the victim can't clear it even after reload; the button to decline never renders because the component crashed. `fromNickname` is also unverified, so any user can send an invite that displays as coming from someone else's nickname.

**Fix:** add shape/type validation to the `create` rule in `firestore.rules`, matching the existing house style used for `users/{uid}.nickname` (`validNicknameField`, a type/length check): `listName is string && fromNickname is string && items is list && items.size() <= 500 && respondedAt == null && createdAt is timestamp`. Consider also hardening the component with a defensive `String(send.listName)` render, and/or reconsider `allow delete: if false` to let `toUid` clear a bad doc.

**I3 — Category/catalog failures during accept are silent.** `resolveOwnCategoryId`/`saveToCatalog` swallow errors internally, set `catalogError`, and return `null` — they never throw. `ListEditorPage` only renders `listsError || localError`, never `catalogError`. So a permission error, an offline blip, or a `categoryName` that collides with the reserved "Nezaradené" (rejected by `assertNotReserved`) silently produces an uncategorized item with no catalog entry and zero user-visible feedback — accept *looks* fully successful. **Note:** this is the same failure class as a prior incident (issue #197 — non-owner marking an uncategorized item done triggered an unhandled Firestore-rules-blocked `updateItem` call, silently stuck modal). **Fix:** either surface `catalogError` on `ListEditorPage` (consume it alongside `listsError`/`localError`), or track per-item failures explicitly inside the accept loop and report them to the user after the loop completes.

### Minor (Nice to Have — non-blocking; use judgment on which to fold into this pass)

- **M1.** Two-phase `acceptListSend` (list `setDoc`, then batch items+status) has no recovery path if the batch fails after the list is created: recipient gets an orphan empty list, send stuck `pending`, and retrying creates a *second* list (slug loop produces `chalupa-2` because the orphan already occupies `chalupa`). Acceptable given the app's general error-handling conventions, but the in-code comment explains only why the phases are split, not what happens if phase 2 fails — worth a sentence.
- **M2.** `acceptListSend`'s batch doesn't use the repo's existing `FIRESTORE_BATCH_LIMIT = 500` chunking convention (see `lists.real.js:83`, `deleteRefsInChunks`). Practically unreachable for a grocery list, but inconsistent with an established pattern in a sibling file.
- **M3.** Rules tests cover `getDoc` but never the actual compound-query `list`/`getDocs` path the app uses in production. Add `assertSucceeds(getDocs(query(...)))` for the recipient and `assertFails` for an unconstrained query. (Note: this specific addition would *not* have caught C1, since the rules emulator auto-creates indexes.)
- **M4.** `resolveOwnCategoryId` skips system categories by design, so accepting items filed under a system category (e.g. "Pečivo") creates a personal duplicate rather than reusing the system one — consistent with the existing save-to-catalog flow, but diverges from `ListDetailsPage`'s assign-category flow (`resolveCategoryId`, which considers own + system). Worth a conscious decision, since sender category names will often be system names.
- **M5.** Prettier violations at HEAD: `IncomingListSends.test.jsx:47,59`. Also — see the "Housekeeping note" above — the stray `mockStore.test.js` working-tree diff is actually this feature's own unformatted code, not unrelated debt. Run `npm run format` + commit. (`npm run lint` has no `--max-warnings`, so this doesn't fail CI, but it's still a real fix.)
- **M6.** `buildListSendSnapshot` silently sends `[]` if `items` hasn't loaded yet (Send icon is available before items arrive). `sendList` also returns silently with no error when `!user || !profile?.nickname` — button does nothing, no feedback.
- **M7.** Argument-order asymmetry: `sendList(listName, items, email)` puts the recipient last; `shareList(listId, email)` puts it second. Trivial, but it's the one place the two flows read differently.
- **M8.** No dedupe or rate limit on invites — a user can be sent 1000 pending invites and must decline each individually one at a time. Reviewer flagged as spec-acknowledged/out of scope, noting for the record only.

### Deferred Minors from per-task reviews (already ledgered, non-blocking; reviewer confirmed none should hold merge)

- Task 1: implementer's report had a harmless self-reported test-count miscount (code itself correct).
- Task 2: `declineListSend`/`acceptListSend` in `mockStore.js` don't guard against an unknown `sendId` (inherited from the plan's own code).
- Task 3: `subscribeToIncomingListSends` in `listSends.real.js` has no direct unit test (matches the plan).
- Task 8: `Button`'s `type` prop left undefined on Accept/Decline in `IncomingListSends.jsx` (harmless outside a form).
- Task 11: no concrete follow-up issue filed yet for the 6 pre-existing stale e2e specs (`c9357eb` two-step modal split) — process hygiene only, unrelated to this feature.

### Plan-level defects noted by the reviewer (not implementer errors)

The plan's own text contained two incorrect claims that the implementation faithfully followed:
1. That `saveToCatalog`'s second resolve is "harmless (idempotent)" — this is C2.
2. That the new `listSends` collection has "no special ordering concern" — this is C1/I1's root.

It also mandated `no-await-in-loop` eslint-disable directives for a rule this repo doesn't actually enable — already caught and fixed during Task 9's fix round (see ledger).

---

## Next steps for the follow-up session

This is a **final-review fix wave**, governed by `superpowers:subagent-driven-development`'s "Final Review" section:

1. Load this handoff + the ledger (`.superpowers/sdd/2026-08-17-send-list-to-user/progress.md`) + the plan for full context.
2. Dispatch **ONE fix subagent** with the complete findings list above (not one fixer per finding) — scope per the human's decision: **Critical (C1, C2) + Important (I1, I2, I3) + the deploy-order swap**. Use your judgment on which Minors to fold in opportunistically (M5's `mockStore.test.js` piece is arguably part of "this feature's own code" and cheap to include; the rest can stay deferred/ledgered).
3. Run exactly **one scoped re-review** of the fix wave (`scripts/review-package PLAN_FILE FIX_BASE HEAD` over the fix commit range, using `re-review-prompt.md`).
4. Adjudicate any residual findings as in the task loop's breaker: park with rulings, or stop on load-bearing ones. There is no second fix wave at the final-review stage — residual load-bearing findings surface to the human when `finishing-a-development-branch` presents options.
5. When clean, delete the SDD workspace (`.superpowers/sdd/2026-08-17-send-list-to-user/`) — git history is the record from that point.
6. Use `superpowers:finishing-a-development-branch` to wrap up (this project's convention, per memory: **never commit to main directly, never merge PRs — open the PR and let the human merge**; also remember to note the version bump already happened in Task 11, `0.23.0` — don't bump again unless the fix wave is treated as a separate PR).

**Reminder on C1's fix:** since it removes `orderBy("createdAt")` from `listSends.real.js`, double check `listSends.real.test.js`'s existing assertions on the `query(...)` call args still make sense (that test currently mocks `orderBy` — the mock call may need removing/adjusting alongside the implementation).
