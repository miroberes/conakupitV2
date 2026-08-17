# List-Send Invite Preview Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a recipient tap a pending list invite to see its items, grouped by category, before deciding to Accept or Decline.

**Architecture:** Pure display change. `send.items` (`{ text, categoryName }[]`) already carries everything needed — no new data, no Firestore/rules changes. A new pure grouping function buckets items by category name; `IncomingListSends.jsx` gets local expand/collapse state (a `Set` of expanded send ids) and renders the grouped preview inline below whichever invite is expanded.

**Tech Stack:** React 18, styled-components, react-i18next, Vitest + Testing Library.

## Global Constraints

- No changes to the `listSends` data model or `firestore.rules` — this is display-only.
- No new i18n keys — reuse the existing `catalog.uncategorized` key ("Nezaradené" / "Uncategorized") for items with `categoryName: null`.
- Category-name and item-text sort order: `localeCompare` with `"sk"`, `{ numeric: true, sensitivity: "accent" }` — matches the existing convention in `src/components/lists/groupListItemsByCategory.js`.
- Expand/collapse state is local `IncomingListSends` component state, not lifted to `ListEditorPage` — matches the existing precedent in `src/components/lists/ListOfItems.jsx`, which owns its own category collapse state locally rather than in its parent page.
- Multiple invites expand independently (not an accordion).
- An invite with an empty `items` array is not expandable — no chevron, no click handler on its name/sender area.
- Clicking Accept or Decline must never toggle the preview open/closed.
- Every PR bumps `package.json`'s version (project convention) — bump `0.23.0` → `0.23.1` (patch: UI-only enhancement to an already-shipped feature, not a new feature in its own right).

---

### Task 1: Category-grouping helper for send items

**Files:**
- Create: `src/components/lists/groupSendItemsByCategoryName.js`
- Test: `src/components/lists/groupSendItemsByCategoryName.test.js`

**Interfaces:**
- Produces: `export default function groupSendItemsByCategoryName(items, uncategorizedLabel)`, where `items` is `{ text: string, categoryName: string|null }[]`. Returns `{ categoryName: string, entries: string[] }[]`, one entry per distinct `categoryName` (items with `categoryName: null` bucket under `uncategorizedLabel`), sorted by `categoryName` then by each entry's text using `localeCompare(..., "sk", { numeric: true, sensitivity: "accent" })`. Task 2 imports this function directly.

- [ ] **Step 1: Write the failing test**

Create `src/components/lists/groupSendItemsByCategoryName.test.js`:

```js
import { describe, expect, it } from "vitest";
import groupSendItemsByCategoryName from "./groupSendItemsByCategoryName";

describe("groupSendItemsByCategoryName", () => {
  it("groups an item under its categoryName", () => {
    const items = [{ text: "Mlieko", categoryName: "Mliečne" }];

    const groups = groupSendItemsByCategoryName(items, "Nezaradené");

    expect(groups).toEqual([
      { categoryName: "Mliečne", entries: ["Mlieko"] },
    ]);
  });

  it("buckets an item with categoryName null under the uncategorized label", () => {
    const items = [{ text: "Banán", categoryName: null }];

    const groups = groupSendItemsByCategoryName(items, "Nezaradené");

    expect(groups).toEqual([
      { categoryName: "Nezaradené", entries: ["Banán"] },
    ]);
  });

  it("sorts categories alphabetically and items within a category alphabetically", () => {
    const items = [
      { text: "Chlieb", categoryName: "Pekáreň" },
      { text: "Mlieko", categoryName: "Mliečne" },
      { text: "Maslo", categoryName: "Mliečne" },
    ];

    const groups = groupSendItemsByCategoryName(items, "Nezaradené");

    expect(groups.map((g) => g.categoryName)).toEqual(["Mliečne", "Pekáreň"]);
    expect(groups[0].entries).toEqual(["Maslo", "Mlieko"]);
  });

  it("groups multiple items under the same category together, preserving neither original order", () => {
    const items = [
      { text: "Mlieko", categoryName: "Mliečne" },
      { text: "Jogurt", categoryName: "Mliečne" },
    ];

    const groups = groupSendItemsByCategoryName(items, "Nezaradené");

    expect(groups).toEqual([
      { categoryName: "Mliečne", entries: ["Jogurt", "Mlieko"] },
    ]);
  });

  it("returns an empty array for no items", () => {
    expect(groupSendItemsByCategoryName([], "Nezaradené")).toEqual([]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/components/lists/groupSendItemsByCategoryName.test.js`
Expected: FAIL — `groupSendItemsByCategoryName.js` does not exist (`Failed to resolve import`).

- [ ] **Step 3: Write minimal implementation**

Create `src/components/lists/groupSendItemsByCategoryName.js`:

```js
export default function groupSendItemsByCategoryName(
  items,
  uncategorizedLabel,
) {
  const groups = new Map();

  items.forEach(({ text, categoryName }) => {
    const key = categoryName || uncategorizedLabel;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(text);
  });

  return [...groups.entries()]
    .sort(([a], [b]) =>
      a.localeCompare(b, "sk", { numeric: true, sensitivity: "accent" }),
    )
    .map(([categoryName, entries]) => ({
      categoryName,
      entries: [...entries].sort((a, b) =>
        a.localeCompare(b, "sk", { numeric: true, sensitivity: "accent" }),
      ),
    }));
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/components/lists/groupSendItemsByCategoryName.test.js`
Expected: PASS (5/5 tests).

- [ ] **Step 5: Commit**

```bash
git add src/components/lists/groupSendItemsByCategoryName.js src/components/lists/groupSendItemsByCategoryName.test.js
git commit -m "feat: add groupSendItemsByCategoryName helper"
```

---

### Task 2: Expandable item preview in IncomingListSends

**Files:**
- Modify: `src/components/lists/IncomingListSends.jsx`
- Modify: `src/components/lists/IncomingListSends.test.jsx`
- Modify: `package.json`

**Interfaces:**
- Consumes: `groupSendItemsByCategoryName(items, uncategorizedLabel)` from Task 1 (`src/components/lists/groupSendItemsByCategoryName.js`), returning `{ categoryName: string, entries: string[] }[]`.
- Consumes: `ChevronIcon` from `src/components/ui/icons.jsx` (already exported, used elsewhere via `import { ChevronIcon } from "../ui/icons"`).
- No change to `IncomingListSends`'s public props (`sends`, `respondingId`, `onAccept`, `onDecline`) — `ListEditorPage.jsx`, which renders it, needs no changes.

- [ ] **Step 1: Write the failing tests**

The current `src/components/lists/IncomingListSends.test.jsx` reads:

```jsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../../i18n";
import theme from "../../theme";
import IncomingListSends from "./IncomingListSends";

function renderList(props = {}) {
  const onAccept = vi.fn();
  const onDecline = vi.fn();
  const result = render(
    <ThemeProvider theme={theme}>
      <IncomingListSends
        sends={[]}
        respondingId={null}
        onAccept={onAccept}
        onDecline={onDecline}
        {...props}
      />
    </ThemeProvider>,
  );
  return { ...result, onAccept, onDecline };
}

describe("IncomingListSends", () => {
  it("renders nothing when there are no pending sends", () => {
    const { container } = renderList({ sends: [] });
    expect(container).toBeEmptyDOMElement();
  });

  it("renders one row per pending invite with the list name and sender", () => {
    renderList({
      sends: [
        { id: "send-1", listName: "Nákup", fromNickname: "alice", items: [] },
        { id: "send-2", listName: "Darčeky", fromNickname: "bob", items: [] },
      ],
    });

    expect(screen.getByText("Nákup")).toBeInTheDocument();
    expect(screen.getByText("od alice")).toBeInTheDocument();
    expect(screen.getByText("Darčeky")).toBeInTheDocument();
    expect(screen.getByText("od bob")).toBeInTheDocument();
  });

  it("calls onAccept with the full send and onDecline with just the id", async () => {
    const send = {
      id: "send-1",
      listName: "Nákup",
      fromNickname: "alice",
      items: [],
    };
    const { onAccept, onDecline } = renderList({ sends: [send] });

    await userEvent.click(screen.getByRole("button", { name: "Prijať" }));
    expect(onAccept).toHaveBeenCalledWith(send);

    await userEvent.click(screen.getByRole("button", { name: "Odmietnuť" }));
    expect(onDecline).toHaveBeenCalledWith("send-1");
  });

  it("disables both buttons for the row currently being responded to", () => {
    renderList({
      sends: [
        { id: "send-1", listName: "Nákup", fromNickname: "alice", items: [] },
      ],
      respondingId: "send-1",
    });

    expect(screen.getByRole("button", { name: "Prijať" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Odmietnuť" })).toBeDisabled();
  });
});
```

Keep all four tests above exactly as they are (they still pass against the new implementation — sends with `items: []` stay non-expandable, so `screen.getByText("Nákup")` still finds a plain text node), and append this `describe` block to the end of the file, inside the existing outer `describe("IncomingListSends", ...)` block (i.e. add these as more `it(...)` entries alongside the four above, not a new top-level `describe`):

```jsx
  it("starts collapsed even when items are present", () => {
    renderList({
      sends: [
        {
          id: "send-1",
          listName: "Nákup",
          fromNickname: "alice",
          items: [{ text: "Mlieko", categoryName: "Mliečne" }],
        },
      ],
    });

    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
  });

  it("expands to show items grouped by category when the invite is tapped", async () => {
    renderList({
      sends: [
        {
          id: "send-1",
          listName: "Nákup",
          fromNickname: "alice",
          items: [
            { text: "Mlieko", categoryName: "Mliečne" },
            { text: "Chlieb", categoryName: null },
          ],
        },
      ],
    });

    await userEvent.click(screen.getByRole("button", { name: /Nákup/ }));

    expect(screen.getByText("Mliečne (1)")).toBeInTheDocument();
    expect(screen.getByText("Mlieko")).toBeInTheDocument();
    expect(screen.getByText("Nezaradené (1)")).toBeInTheDocument();
    expect(screen.getByText("Chlieb")).toBeInTheDocument();
  });

  it("collapses again on a second tap", async () => {
    renderList({
      sends: [
        {
          id: "send-1",
          listName: "Nákup",
          fromNickname: "alice",
          items: [{ text: "Mlieko", categoryName: "Mliečne" }],
        },
      ],
    });

    const toggle = screen.getByRole("button", { name: /Nákup/ });
    await userEvent.click(toggle);
    expect(screen.getByText("Mlieko")).toBeInTheDocument();

    await userEvent.click(toggle);
    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
  });

  it("expands invites independently", async () => {
    renderList({
      sends: [
        {
          id: "send-1",
          listName: "Nákup",
          fromNickname: "alice",
          items: [{ text: "Mlieko", categoryName: "Mliečne" }],
        },
        {
          id: "send-2",
          listName: "Darčeky",
          fromNickname: "bob",
          items: [{ text: "Sviečka", categoryName: null }],
        },
      ],
    });

    await userEvent.click(screen.getByRole("button", { name: /Nákup/ }));

    expect(screen.getByText("Mlieko")).toBeInTheDocument();
    expect(screen.queryByText("Sviečka")).not.toBeInTheDocument();
  });

  it("does not toggle the preview when clicking Accept or Decline", async () => {
    const send = {
      id: "send-1",
      listName: "Nákup",
      fromNickname: "alice",
      items: [{ text: "Mlieko", categoryName: "Mliečne" }],
    };
    renderList({ sends: [send] });

    await userEvent.click(screen.getByRole("button", { name: "Prijať" }));
    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Odmietnuť" }));
    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
  });

  it("is not expandable when the invite has no items", () => {
    renderList({
      sends: [
        { id: "send-1", listName: "Nákup", fromNickname: "alice", items: [] },
      ],
    });

    expect(
      screen.queryByRole("button", { name: /Nákup/ }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("Nákup")).toBeInTheDocument();
  });
```

- [ ] **Step 2: Run tests to verify the new ones fail**

Run: `npx vitest run src/components/lists/IncomingListSends.test.jsx`
Expected: the 4 pre-existing tests PASS; the 6 new tests FAIL (no chevron/toggle button exists yet, so `getByRole("button", { name: /Nákup/ })` finds nothing and `queryByText("Mlieko")` after expand-attempts never appears).

- [ ] **Step 3: Write the implementation**

Replace the full contents of `src/components/lists/IncomingListSends.jsx` with:

```jsx
import { useState } from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import Button from "../ui/Button";
import { ChevronIcon } from "../ui/icons";
import groupSendItemsByCategoryName from "./groupSendItemsByCategoryName";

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

const InviteRow = styled.div`
  border-bottom: 1px solid ${(props) => props.theme.colors.border};

  &:last-child {
    border-bottom: none;
  }
`;

const InviteHeaderRow = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  padding: 11px 12px;
`;

const InviteInfo = styled.div`
  min-width: 0;
  flex: 1;
`;

const InviteInfoButton = styled.button`
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 1;
  min-width: 0;
  background: none;
  border: none;
  padding: 0;
  margin: 0;
  cursor: pointer;
  font: inherit;
  text-align: left;
  color: inherit;

  svg {
    width: 16px;
    height: 16px;
    flex-shrink: 0;
    transform: rotate(${(props) => (props.$open ? "90deg" : "0deg")});
    transition: transform 0.15s ease;
  }
`;

const InviteListName = styled.div`
  font-size: 0.92rem;
  font-weight: 500;
  color: ${(props) => props.theme.colors.text};
`;

const InviteFrom = styled.div`
  font-size: 0.8rem;
  color: ${(props) => props.theme.colors.textMuted};
`;

const InviteActions = styled.div`
  display: flex;
  gap: 8px;
  flex-shrink: 0;
`;

const InvitePreview = styled.div`
  padding: 0 12px 12px 34px;
`;

const PreviewGroupLabel = styled.div`
  font-size: 0.78rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: ${(props) => props.theme.colors.textMuted};
  margin-top: 8px;

  &:first-child {
    margin-top: 0;
  }
`;

const PreviewItem = styled.div`
  font-size: 0.88rem;
  color: ${(props) => props.theme.colors.text};
  padding: 2px 0;
`;

function IncomingListSends({ sends, respondingId, onAccept, onDecline }) {
  const { t } = useTranslation();
  const [expandedSendIds, setExpandedSendIds] = useState(() => new Set());

  if (!sends || sends.length === 0) return null;

  const toggleExpanded = (sendId) => {
    setExpandedSendIds((prev) => {
      const next = new Set(prev);
      if (next.has(sendId)) {
        next.delete(sendId);
      } else {
        next.add(sendId);
      }
      return next;
    });
  };

  return (
    <Wrapper>
      <SectionLabel>{t("listSends.pendingTitle")}</SectionLabel>
      {sends.map((send) => {
        const hasItems = Boolean(send.items && send.items.length > 0);
        const isOpen = hasItems && expandedSendIds.has(send.id);
        const infoText = (
          <InviteInfo>
            <InviteListName>{String(send.listName)}</InviteListName>
            <InviteFrom>
              {t("listSends.from", { nickname: String(send.fromNickname) })}
            </InviteFrom>
          </InviteInfo>
        );

        return (
          <InviteRow key={send.id}>
            <InviteHeaderRow>
              {hasItems ? (
                <InviteInfoButton
                  type="button"
                  $open={isOpen}
                  onClick={() => toggleExpanded(send.id)}
                  aria-expanded={isOpen}
                >
                  <ChevronIcon />
                  {infoText}
                </InviteInfoButton>
              ) : (
                infoText
              )}
              <InviteActions>
                <Button
                  visible
                  btnType="ghost"
                  disabled={respondingId === send.id}
                  clicked={() => onDecline(send.id)}
                >
                  {t("listSends.decline")}
                </Button>
                <Button
                  visible
                  disabled={respondingId === send.id}
                  clicked={() => onAccept(send)}
                >
                  {t("listSends.accept")}
                </Button>
              </InviteActions>
            </InviteHeaderRow>
            {isOpen && (
              <InvitePreview>
                {groupSendItemsByCategoryName(
                  send.items,
                  t("catalog.uncategorized"),
                ).map(({ categoryName, entries }) => (
                  <div key={categoryName}>
                    <PreviewGroupLabel>
                      {`${categoryName} (${entries.length})`}
                    </PreviewGroupLabel>
                    {entries.map((text, index) => (
                      <PreviewItem key={`${index}:${text}`}>
                        {text}
                      </PreviewItem>
                    ))}
                  </div>
                ))}
              </InvitePreview>
            )}
          </InviteRow>
        );
      })}
    </Wrapper>
  );
}

export default IncomingListSends;
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/components/lists/IncomingListSends.test.jsx`
Expected: PASS (10/10 tests).

- [ ] **Step 5: Run the full unit suite and lint**

Run: `npm test`
Expected: all test files pass (885 pre-existing + 5 new in Task 1 + 6 new in Task 2 = 896).

Run: `npm run lint`
Expected: 0 errors (pre-existing warnings in unrelated files are fine).

- [ ] **Step 6: Commit**

```bash
git add src/components/lists/IncomingListSends.jsx src/components/lists/IncomingListSends.test.jsx
git commit -m "feat: preview invite items grouped by category on tap"
```

- [ ] **Step 7: Bump version and commit**

In `package.json`, change:

```json
  "version": "0.23.0",
```

to:

```json
  "version": "0.23.1",
```

```bash
git add package.json
git commit -m "chore: bump version to 0.23.1"
```

---

## Self-Review Notes

- **Spec coverage:** every section of `docs/superpowers/specs/2026-08-17-list-send-preview-design.md` maps to a task above — grouping logic (Task 1), component/interaction/locale/rollout (Task 2). No gaps.
- **Placeholders:** none — every step has literal code, exact file paths, and exact commands.
- **Type/name consistency:** `groupSendItemsByCategoryName(items, uncategorizedLabel)` signature and `{ categoryName, entries }[]` return shape are identical between Task 1's implementation/tests and Task 2's usage. `send.items` shape (`{ text, categoryName }[]`) matches the existing `listSends` data model — no new fields introduced.
