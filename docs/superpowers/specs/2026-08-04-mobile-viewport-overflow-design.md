# Fix: app grows out of the mobile viewport (issue #102)

## Problem

On mobile devices, the app's width is not fixed — it can grow wider than the
device viewport without any deliberate user action (no pinch-zoom, no
scroll). Issue: https://github.com/miroberes/conakupitV2/issues/102

## Root cause

`ListItem.jsx` (the item-text `<span>` rendered inside each shopping-list
row) is the only place in the app that renders unpredictable-length
user-generated text without overflow protection. Every comparable component
already guards against this:

- `ListOfLists.jsx` (list name) — `overflow: hidden; text-overflow:
  ellipsis; white-space: nowrap;`
- `CategoryGroup.jsx` (category chip) — same pattern
- `Dropdown.jsx` — same pattern

`ListItem.jsx` only has `flex: 1; min-width: 0;`, which lets the flex item
shrink but does nothing to a single unbreakable run of text (a long word, a
pasted URL, text with no spaces). That text renders at its natural width,
forcing the row — and the whole page — wider than the screen.

Reproduced and confirmed on a Pixel 7 emulation (Playwright, `dev:mock`):
adding a list item consisting of one 80-character unbroken word caused
`window.innerWidth` to grow from 412px to 683px. This is not just a
scrollbar/overflow artifact — the mobile browser's layout viewport itself
expands to fit the oversized content, which is exactly the reported
symptom ("width is not fixed, app grows out of the viewport").

## Fix

Two changes, verified together via the same reproduction:

1. **Targeted fix — `src/components/lists/ListItem.jsx`**
   Add `overflow-wrap: break-word;` and `word-break: break-word;` to
   `StyledListItem`. Long unbreakable text now wraps onto additional lines
   within the row instead of forcing the row wider. Full item text stays
   visible (chosen over truncating with an ellipsis, since — unlike a list
   title — the shopper needs to read the whole item text).

2. **Defensive fix — `src/components/layout/Layout.jsx`**
   Add `overflow-x: hidden;` to `html, body` in `GlobalStyle`. This is a
   safety net: if some other, currently-unknown element ever overflows the
   viewport width again, the layout viewport can no longer expand to
   accommodate it — the app stays pinned at the device width. Verified this
   alone (without the `ListItem` fix) already stops the viewport growth,
   but it clips overflowing text with no wrap/visibility, so it's a
   backstop, not a substitute for fix #1.

Both changes were prototyped directly and confirmed together: the long word
wraps within its row, and `window.innerWidth` / `document.documentElement
.scrollWidth` stay equal to the device width throughout.

## Testing

Add an e2e scenario (`e2e/`, Playwright `mobile` project) that:

- Logs in, opens a list, adds an item whose text is one long unbroken
  string (e.g. 80 non-space characters).
- Asserts `document.documentElement.scrollWidth <= window.innerWidth` (or
  equivalently, an overflow helper similar to the existing
  `assertWithinViewport` in `e2e/helpers.js`) both before and after the
  item is added.

In addition, two unit tests were added:

- `ListItem.test.jsx` — asserts the item-text element has
  `overflow-wrap: break-word` and `word-break: break-word` applied (a
  straightforward Testing Library style assertion — jsdom computes styles
  from inline/rendered CSS, so this works fine).
- `Layout.test.jsx` — asserts, via a source-text regex, that the injected
  global stylesheet contains the `html, body { overflow-x: hidden }` rule.
  It uses a regex over the stylesheet's raw text rather than a rendered/
  computed-style assertion because jsdom (the Vitest test environment)
  doesn't lay out content, so `overflow-x: hidden` can never be observed as
  applied there — only whether the rule text was emitted at all. This was
  confirmed independently twice (once during Task 2's fix-review loop, once
  by the final whole-branch reviewer), so don't try to "upgrade" this test
  to a computed-style assertion; it can't work in jsdom. The e2e spec's
  `getComputedStyle(document.documentElement).overflowX` assertion is what
  actually verifies the rule is applied in a real browser.

## Out of scope

- Auditing every other component for the same class of bug. The defensive
  `overflow-x: hidden` covers unknown future cases; if a *specific* new
  overflow bug is found later, it should be fixed (and tested) on its own.
- Any change to how item text is validated/limited at entry time (e.g.
  max-length on the add-item textarea). Not requested, and wrapping already
  solves the visual/layout problem without restricting what a user can
  type.
