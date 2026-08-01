# Handoff: Issue #75 — Route to List Details View

**Status:** Design complete and approved. Ready to proceed with implementation planning.

**Date:** 2026-08-01

---

## Overview

This handoff document captures the completion of brainstorming and design for issue #75. The next step is to invoke the `superpowers:writing-plans` skill to create a detailed implementation plan.

## What's Been Completed

1. ✓ **Brainstorming session** — explored architecture, routing options, URL format decisions
2. ✓ **Design document** — comprehensive spec covering routing, components, data model, testing
3. ✓ **User approval** — design validated and approved
4. ✓ **Spec committed to git** — ready for implementation

## Key Design Decisions

| Decision | Details |
|----------|---------|
| **URL Format** | `/list-editor/:userId/:listSlug` |
| **Data Model** | Add `listSlug` field to list documents |
| **Slug Collisions** | Show error + force rename (no auto-suffix) |
| **Architecture** | New ListDetailsPage component, refactor modals into custom hooks |
| **Error Handling** | 404 with 3-second auto-redirect |
| **Migration** | Generate slugs on-demand during lookup |

## Files to Review

**Design Specification:**
→ `docs/superpowers/specs/2026-08-01-route-to-list-details-view-design.md`

Read this before starting implementation. It contains:
- Complete routing structure
- Component architecture
- Data model changes
- Testing strategy
- Edge cases and migration approach

## What's Next: Implementation Planning

**In the next session, run:**

```
/superpowers:writing-plans
```

Pass the design spec to the skill. It will generate:
- Task breakdown (ordered by dependencies)
- File modifications and new files needed
- Implementation approach for each component
- Testing requirements
- Estimated complexity

## Key Context for Implementer

**Files to modify:**
- `src/pages/ListEditorPage.jsx` — remove inline items, update navigation
- `src/App.jsx` — add new route
- `src/contexts/ListsContext.jsx` — add slug generation + lookup

**New files to create:**
- `src/pages/ListDetailsPage.jsx` — detail view component
- `src/hooks/useListModals.js` — refactored modal state

**Testing scope:**
- Unit: ListDetailsPage rendering, 404 handling, back button
- E2E: navigation flow, item CRUD on detail page, shared list behavior
- Integration: slug generation and lookup

## Branch Strategy

✓ **Working on clean branch:** `feature/route-to-list-details`

This branch was created from `main` and contains **only**:
- Design spec
- This handoff document
- Nothing else

**Why:** User preference is focused, single-concern PRs. Implementation work builds from here with no other features mixed in.

This approach keeps the next agent's PR clean and focused on just issue #75.

## Success Criteria (from design)

- ✓ Clicking a list navigates to `/list-editor/:userId/:listSlug`
- ✓ Detail view shows only that list's items
- ✓ Back button returns to `/list-editor`
- ✓ Missing/invalid list shows 404 + auto-redirect
- ✓ Slug collisions show error, force rename
- ✓ All item modals work on detail page
- ✓ Shared lists work
- ✓ E2E tests cover navigation flow

---

**Ready to start implementation planning?** Invoke `/superpowers:writing-plans` in the next session.
