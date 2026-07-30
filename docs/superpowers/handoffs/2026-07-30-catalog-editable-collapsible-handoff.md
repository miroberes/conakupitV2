# Handoff: catalogue editable/collapsible (issue #40)

Date: 2026-07-30

## State

Branch: `docs/catalog-editable-collapsible-spec` (created off `main`, not pushed, no PR yet).

Brainstorming and planning are done. **No implementation code has been written yet.** This session ends at the handoff point in `superpowers:writing-plans` — right after the plan was presented and before an execution approach (subagent-driven vs. inline) was chosen.

Commits on this branch (in order):
1. `Add design spec for editable/collapsible catalogue (issue #40)` — `docs/superpowers/specs/2026-07-30-catalog-editable-collapsible-design.md`
2. `Add implementation plan for editable/collapsible catalogue (issue #40)` — `docs/superpowers/plans/2026-07-30-catalog-editable-collapsible.md`

## What issue #40 asks for

[github.com/miroberes/conakupitV2/issues/40](https://github.com/miroberes/conakupitV2/issues/40): catalogue should be editable, categories collapsible, sorted alphabetically. Sorting was already done (pre-existing). Editable + collapsible are the net-new work.

## Key decisions baked into the spec (read it before changing scope)

The catalogue is a single global `catalogItems` collection with no ownership today, and Firestore currently hard-blocks all `update`/`delete` on it. Making it editable required deciding *who* can edit *what*, which is why this ballooned from "add edit buttons" into a small permissions model:

- `catalogItems` gains `createdBy` (uid).
- `users/{uid}` gains two optional fields: `role` ("admin" = can edit/delete anything) and `catalogEnabled` (false = can't create or edit-own; absent/true = normal).
- **No admin UI in this plan** — `role`/`catalogEnabled` are set by hand in the Firestore console; an admin UI is an explicit follow-up issue, not part of this work.
- The user will **manually clear the `catalogItems` collection** before the new rules deploy (existing seed/prod entries have no `createdBy`) — this is on them, not a plan task.
- Categories default to **collapsed** in both the existing picker modal and the new manage modal, via a shared `CategoryGroup` component.
- Editing is a separate "manage catalogue" modal (not inline in the picker), reached via a link inside the picker. Inline edit-in-place for text/category, `DeleteModal` (generalized) for delete confirmation.

Full rationale for each of these is in the spec's Context/Scope sections — it's short, worth reading in full rather than re-deriving.

## Next step

The plan at `docs/superpowers/plans/2026-07-30-catalog-editable-collapsible.md` has 14 tasks, fully self-contained (real code per step, no placeholders), self-reviewed for spec coverage and type consistency across tasks. Task order matters (later tasks consume symbols earlier tasks produce — see each task's Interfaces block).

To resume: ask the user to pick an execution approach, then follow the corresponding skill against this plan file:
- **Subagent-driven** (recommended by the plan): `superpowers:subagent-driven-development`
- **Inline**: `superpowers:executing-plans`

Do not re-run brainstorming or re-derive the design — the spec and plan are both approved and committed. Just execute.

## Standing constraints for this repo (from memory, still apply)

- Never commit to `main` directly — this branch needs a PR when done, same as always.
- Every PR bumps `package.json` version — the plan's last task already does this (0.10.2 → 0.11.0); don't skip it if tasks get re-split.
- Every feature needs tests — the plan already includes tests per task; don't let that erode during execution.
