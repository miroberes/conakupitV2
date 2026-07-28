# List Alphanumeric Sorting Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Order the "Moje zoznamy" list-of-lists view alphanumerically by name, case-insensitively, respecting Slovak accents, so list order is stable and predictable instead of following whatever arbitrary order the backend delivers.

**Architecture:** Sort `Object.entries(lists)` once, at render time, in `ListOfLists.jsx` — the single place that already iterates and renders the lists. No changes to `ListsContext.jsx`, `lists.real.js`, or `mockStore.js`; they continue to pass through data in whatever order they receive it.

**Tech Stack:** React, `Intl.Collator`/`String.prototype.localeCompare` (built into JS, no new dependency), Vitest + RTL for tests.

## Global Constraints

- Comparator: `a.listName.localeCompare(b.listName, "sk", { numeric: true, sensitivity: "accent" })` — locale pinned to `"sk"` (not left to the browser default), `numeric: true` for natural sort of numbered names, `sensitivity: "accent"` for case-insensitive comparison that still respects Slovak accented letters.
- Only `src/components/lists/ListOfLists.jsx` and `src/components/lists/ListOfLists.test.jsx` change. No other file is touched.
- `npm run lint`, `npm run build`, and `npm run test` must all pass at the end.

---

### Task 1: Sort lists alphanumerically in `ListOfLists.jsx`

**Files:**

- Modify: `src/components/lists/ListOfLists.jsx:92` (the `Object.entries(lists).map(...)` call)
- Test: `src/components/lists/ListOfLists.test.jsx` (extend the existing file)

**Interfaces:**

- No new exports or props. `ListOfLists`'s existing prop shape (`lists`, `currentListName`, `clicked`, `loadingLists`, `onDelete`, `isDeleteListModalVisible`, `isListModalVisible`, `onCreateList`, `onUpdateList`, `onShare`, `confirmDelete`, `cancelDelete`, `listContent`) is unchanged.

- [ ] **Step 1: Write the failing test**

Add this to the end of `src/components/lists/ListOfLists.test.jsx` (it already has the `CURRENT_USER` constant and the `useAuth` mock at the top of the file — reuse those, don't duplicate them):

```jsx
function renderMultipleLists(lists) {
  return render(
    <ThemeProvider theme={theme}>
      <ListOfLists
        lists={lists}
        currentListName={null}
        clicked={() => {}}
        loadingLists={false}
        onDelete={() => {}}
        isDeleteListModalVisible={false}
        isListModalVisible={false}
        onCreateList={() => {}}
        onUpdateList={() => {}}
        onShare={() => {}}
        confirmDelete={() => {}}
        cancelDelete={() => {}}
        listContent={null}
      />
    </ThemeProvider>,
  );
}

describe("ListOfLists ordering", () => {
  it("sorts lists alphanumerically, case-insensitively, respecting Slovak accents", () => {
    const lists = {
      list1: { listName: "Nákup 10", ownerId: CURRENT_USER.uid },
      list2: { listName: "nákup 2", ownerId: CURRENT_USER.uid },
      list3: { listName: "Ulica", ownerId: CURRENT_USER.uid },
      list4: { listName: "Auto", ownerId: CURRENT_USER.uid },
      list5: { listName: "banán", ownerId: CURRENT_USER.uid },
    };

    const { container } = renderMultipleLists(lists);

    const expectedOrder = ["Auto", "banán", "nákup 2", "Nákup 10", "Ulica"];
    const positions = expectedOrder.map((name) =>
      container.textContent.indexOf(name),
    );

    positions.forEach((pos, i) => {
      expect(pos).toBeGreaterThanOrEqual(0);
      if (i > 0) expect(pos).toBeGreaterThan(positions[i - 1]);
    });
  });
});
```

This test data was verified against Node's actual `Intl.Collator("sk", { numeric: true, sensitivity: "accent" })` — the expected order `["Auto", "banán", "nákup 2", "Nákup 10", "Ulica"]` is the real, confirmed output, not a guess. It exercises: case-insensitivity (`"nákup 2"` sorting before `"Nákup 10"` despite the case difference, and `"Auto"` before `"banán"` despite case), and natural/numeric ordering (`"nákup 2"` before `"Nákup 10"`, not lexicographic where "10" would sort before "2").

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run src/components/lists/ListOfLists.test.jsx`
Expected: FAIL — the new test's assertions fail because `lists` is currently rendered via `Object.entries(lists)` with no sorting, so DOM order follows object key insertion order (`list1, list2, list3, list4, list5` → "Nákup 10", "nákup 2", "Ulica", "Auto", "banán"), not the expected alphanumeric order.

- [ ] **Step 3: Implement the sort**

In `src/components/lists/ListOfLists.jsx`, inside the `if (lists && Object.keys(lists).length !== 0) {` block (currently starting at line 74), add the sorted entries computation right before the `return (` on line 75, and change the `.map` call on line 92 to use it:

```jsx
  if (lists && Object.keys(lists).length !== 0) {
    const sortedEntries = Object.entries(lists).sort(([, a], [, b]) =>
      a.listName.localeCompare(b.listName, "sk", {
        numeric: true,
        sensitivity: "accent",
      }),
    );

    return (
```

Then change:

```jsx
          {Object.entries(lists).map(([listId, listData]) => {
```

to:

```jsx
          {sortedEntries.map(([listId, listData]) => {
```

Nothing else in the file changes — the rest of the render body (current-list highlighting, icon buttons, owner tags) depends only on which `[listId, listData]` pair is being rendered, not on iteration order.

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run src/components/lists/ListOfLists.test.jsx`
Expected: PASS (all tests in the file, including the pre-existing ownership-gating tests and the new ordering test).

- [ ] **Step 5: Run the full test suite, lint, and build**

Run: `npm run test && npm run lint && npm run build`
Expected: all tests PASS, lint reports no new errors, build succeeds.

- [ ] **Step 6: Commit**

```bash
git add src/components/lists/ListOfLists.jsx src/components/lists/ListOfLists.test.jsx
git commit -m "Sort the list-of-lists view alphanumerically"
```
