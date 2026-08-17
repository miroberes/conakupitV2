# Preview items on a pending list invite

Date: 2026-08-17

## Context

Follow-up to the send-a-list-to-another-user feature (`docs/superpowers/specs/2026-08-17-send-list-to-user-design.md`, shipped in PR #215). Today `IncomingListSends` shows only the sender's nickname and the list's name — the recipient has to Accept blind, with no way to see what's actually on the list before deciding. This adds a preview: tapping a pending invite expands it in place to show the sent items, grouped by category.

## Scope

In scope:
- Tapping anywhere on an invite's name/sender area (not the Accept/Decline buttons) expands that invite to show its items, grouped by category name, with a category-count header. Tapping again collapses it.
- Multiple invites can be expanded independently.
- A chevron indicator that rotates to reflect expanded/collapsed state, matching the existing pattern in `ListOfItems.jsx`.

Out of scope:
- Any change to the `listSends` data model — `send.items` (`{ text, categoryName }[]`) already carries everything needed; this is a display-only change.
- Any change to the Accept/Decline flow itself.
- Persisting expand/collapse state across a page reload or across sessions (resets to all-collapsed on remount, matching `ListOfItems`'s existing collapse-state behavior).

## Data

No new data. `send.items` is already present on every object in `incomingListSends` (from `ListsContext`) — this is purely a rendering change in `IncomingListSends.jsx`.

## Grouping logic

New pure function `src/components/lists/groupSendItemsByCategoryName.js`:

```js
export default function groupSendItemsByCategoryName(items, uncategorizedLabel) {
  // groups `items` ({ text, categoryName: string|null }[]) by categoryName,
  // items with categoryName === null fall under uncategorizedLabel
  // returns [{ categoryName, entries: string[] }], sorted sk-locale-aware
  // by categoryName then by item text, matching groupListItemsByCategory.js's
  // sort convention
}
```

Separate file (not inlined in the component) to match the existing `groupListItemsByCategory.js`/`groupCatalogItemsByCategory.js` pattern and to keep it independently unit-testable.

## Component changes (`IncomingListSends.jsx`)

- New local state: `expandedSendIds` (`useState(() => new Set())`), toggled via a `toggleExpanded(sendId)` helper — independent per-invite, not an accordion. Local to this component, matching `ListOfItems.jsx`'s existing convention of owning its own collapse/expand state rather than lifting it to the page.
- `InviteInfo` becomes clickable (`onClick={() => toggleExpanded(send.id)}`), with a `ChevronIcon` added inside it that rotates 90° when `expandedSendIds.has(send.id)` — reusing the same rotate-on-`$open` styled pattern already in `ListOfItems.jsx`. Not clickable/no chevron when `send.items.length === 0` (nothing to preview).
- When expanded, render a new `InvitePreview` block below the row: for each group from `groupSendItemsByCategoryName(send.items, t("catalog.uncategorized"))`, a small muted label `${categoryName} (${entries.length})` (same wording convention as `ListOfItems.jsx`'s section headers) followed by each item's text as a plain line. Read-only — no checkboxes, since these items don't exist as real list items yet.
- Accept/Decline `Button`s keep their existing `clicked` handlers unchanged; they sit in `InviteActions`, outside the clickable `InviteInfo`, so clicking them does not toggle the preview.

No props change — `sends`, `respondingId`, `onAccept`, `onDecline` stay as-is; `expandedSendIds` is internal.

## Locale keys

No new keys needed. The category header reuses `catalog.uncategorized` (already defined, "Nezaradené" / "Uncategorized") and is built with plain string interpolation — `` `${categoryName} (${entries.length})` `` — exactly like `ListOfItems.jsx`'s existing section headers (`src/components/lists/ListOfItems.jsx:238`), which use no i18n key for the count either.

## Testing

- `groupSendItemsByCategoryName.test.js`: groups items correctly, sorts sk-locale-aware, puts `categoryName: null` items under the uncategorized label, handles an empty `items` array.
- `IncomingListSends.test.jsx`: invite starts collapsed; tapping `InviteInfo` reveals grouped items; tapping again collapses; two invites can be expanded independently; clicking Accept/Decline does not toggle expansion; an invite with an empty `items` array has no chevron and isn't clickable.

## Rollout

Normal PR: lint + build on CI, version bump per standing project practice. No Firestore rules or data-model changes, so no deploy-ordering concerns like the original feature had.
