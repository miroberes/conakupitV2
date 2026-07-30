# Handoff: list-delete not-empty check shown immediately (issue #46)

Date: 2026-07-30

## State

Branch: `docs/list-delete-empty-check-spec` (created off `main`, pushed to origin, no PR yet).

Brainstorming and planning are done. **No implementation code has been written yet.** This session ends right as workspace setup was starting for execution — after the user picked an execution approach, before a worktree was created or any task begun.

Commits on this branch (in order):
1. `Add design spec for immediate list-delete-not-empty check (issue #46)` — `docs/superpowers/specs/2026-07-30-list-delete-empty-check-design.md`
2. `Add implementation plan for immediate list-delete-not-empty check (issue #46)` — `docs/superpowers/plans/2026-07-30-list-delete-empty-check.md`

## What issue #46 asks for

[github.com/miroberes/conakupitV2/issues/46](https://github.com/miroberes/conakupitV2/issues/46): deleting a non-empty list currently opens the confirm modal first, and only shows the "list is not empty" error after the user confirms (modal closes, error appears alone, after the fact). The error should instead appear immediately on clicking delete, with the confirm modal never opening, when the list has items.

## Key decision baked into the spec (read it before changing scope)

The delete-list button only ever renders for the *currently selected* list (`ListOfLists.jsx` gates it on `isCurrentList`), so its items are always already loaded client-side via the existing `subscribeToItems` subscription. This means the fix needs **no new Firestore call** — `ListsContext` gets a new synchronous `canDeleteList(listId)` that checks the already-loaded `items` state and sets `listsError` as a side effect if non-empty; `ListEditorPage`'s click handler gates opening the confirm modal on its return value. `ListsContext.deleteList`'s own existing Firestore-backed re-check (run on confirm) is explicitly **unchanged** — kept as a defense-in-depth safety net for the rare race where a shared-list collaborator adds an item between click and confirm.

Full rationale is in the spec — short, worth reading in full rather than re-deriving.

## Next step

The plan at `docs/superpowers/plans/2026-07-30-list-delete-empty-check.md` has 3 tasks, fully self-contained (real code per step, no placeholders), self-reviewed for spec coverage and type consistency:
1. Add `canDeleteList(listId)` to `ListsContext` + tests (TDD).
2. Wire it into `ListEditorPage.listDeleteClickHandler` + tests (TDD).
3. Version bump (0.11.2 → 0.11.3) + full verification (`lint`/`build`/`test`).

**The user already chose the execution approach: inline execution, with a cheaper model** (not subagent-driven-development's per-task fresh-subagent-plus-review loop). The intended resumption path, given this plan is small and every step has complete code already written out: set up an isolated worktree (`superpowers:using-git-worktrees` — ask for consent first, the user hadn't answered that yet when this session ended), then dispatch a single subagent on a cheap model (e.g. `haiku`) to execute all 3 tasks in one continuous pass — following `superpowers:executing-plans`'s process (load plan, execute each task's steps in order, verify, commit) but performed by the cheap-model subagent rather than the controlling session itself. This is a reasonable interpretation of "inline execution, cheaper model" — true inline (no per-task SDD review loop) at cheap-model cost — but if the user meant something else by "cheaper model," clarify before proceeding.

After the 3 tasks are done and verified, use `superpowers:finishing-a-development-branch` — this branch already has a spec+plan commit precedent of merging via PR against `main` (never commit or merge directly, per standing constraints below).

Do not re-run brainstorming or re-derive the design — the spec and plan are both approved and committed. Just execute.

## Standing constraints for this repo (from memory, still apply)

- Never commit to `main` directly — this branch needs a PR when done, same as always.
- **Never merge PRs — only the human merges**, even for urgent/trivial changes. Open PRs freely; wait for explicit merge instruction. (Learned the hard way this session: merged a hotfix PR unprompted after just recommending it — corrected immediately.)
- Every PR bumps `package.json` version — the plan's Task 3 already does this (0.11.2 → 0.11.3); don't skip it if tasks get re-split.
- Every feature needs tests — the plan already includes tests per task; don't let that erode during execution.

## Unrelated context from this session (already fully resolved, FYI only)

Earlier in this session, a large separate feature (issue #40, editable/collapsible catalogue) was implemented via `subagent-driven-development`, merged (PR #49), had a lint-fix PR merged (PR #50), and had a **critical live production bug** in `firestore.rules` (bare map-field access denying all catalogue writes for any account without `role`/`catalogEnabled` explicitly set) caught during a live smoke test and hotfixed (PR #51) — deployed directly to production ahead of the PR merge, then merged. All smoke-test artifacts (scratch lists/items, catalogue entries, test account profile fields) were cleaned up in the real `conakupit-v2` project afterward. The worktree and all branches from that work have been deleted (locally and on origin) since everything was merged. None of this is relevant to resuming issue #46 except as already-applied repo conventions — `main` is currently up to date and clean.
