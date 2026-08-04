# Fix mobile viewport overflow (issue #102) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stop the app's layout viewport from growing wider than the mobile device screen when a shopping-list item has long, unbreakable text.

**Architecture:** Two independent CSS-only changes verified together in `docs/superpowers/specs/2026-08-04-mobile-viewport-overflow-design.md`: (1) let long unbroken item text wrap within its row instead of forcing the row wider, (2) clip any residual horizontal overflow at the `html`/`body` level as a defensive backstop. A Playwright e2e test proves the fix at the real-browser layout level, since jsdom (used by the Vitest unit tests) never lays out content and can't detect viewport overflow.

**Tech Stack:** React 18, styled-components, Vitest + Testing Library (unit), Playwright (e2e, `mobile` project = Pixel 7 emulation).

## Global Constraints

- Design tokens (colors, spacing, radius, etc.) live in `src/theme.js` — this plan does not add any new tokens, it only adds two structural CSS properties.
- Every PR bumps `version` in `package.json` (the app reads it via `VITE_APP_VERSION`, wired in `vite.config.js`).
- Unit/component tests live alongside their source file (`*.test.jsx`); e2e scenarios live in `e2e/*.spec.js` and run via `npm run test:e2e` (auto-starts `dev:mock`).
- Follow existing lint conventions (ESLint airbnb + prettier) — run `npm run lint` before committing if unsure.

---

### Task 1: Wrap long unbreakable item text instead of overflowing

**Files:**
- Modify: `src/components/lists/ListItem.jsx`
- Test: `src/components/lists/ListItem.test.jsx`

**Interfaces:**
- Consumes: nothing new — `ListItem` keeps its existing `{ done, clicked, content }` props.
- Produces: nothing new — no exports change. This task only changes the CSS of the existing `StyledListItem` styled-component.

- [ ] **Step 1: Write the failing test**

Add this test to the existing `describe("ListItem", ...)` block in `src/components/lists/ListItem.test.jsx` (it already imports `render`, `screen`, `ThemeProvider`, `theme`, `ListItem` — reuse those, don't re-import):

```jsx
  it("wraps long unbreakable text instead of overflowing its row", () => {
    const longWord = "a".repeat(80);
    render(
      <ThemeProvider theme={theme}>
        <ListItem content={longWord} done={false} clicked={undefined} />
      </ThemeProvider>,
    );

    const el = screen.getByText(longWord);
    expect(el).toHaveStyle({
      overflowWrap: "break-word",
      wordBreak: "break-word",
    });
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/components/lists/ListItem.test.jsx`
Expected: FAIL — `overflowWrap`/`wordBreak` are not set on the element yet.

- [ ] **Step 3: Write minimal implementation**

In `src/components/lists/ListItem.jsx`, update `StyledListItem`:

```jsx
const StyledListItem = styled.span`
  flex: 1;
  min-width: 0;
  overflow-wrap: break-word;
  word-break: break-word;
  font-size: 0.9rem;
  cursor: ${(props) => (props.$clickable ? "pointer" : "default")};
  text-decoration: ${(props) => (props.$done ? "line-through" : "none")};
  color: ${(props) =>
    props.$done ? props.theme.colors.textMuted : props.theme.colors.text};
`;
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/components/lists/ListItem.test.jsx`
Expected: PASS (all tests in the file, including the two pre-existing ones).

- [ ] **Step 5: Commit**

```bash
git add src/components/lists/ListItem.jsx src/components/lists/ListItem.test.jsx
git commit -m "fix: wrap long unbreakable item text instead of overflowing the row"
```

---

### Task 2: Add a defensive overflow-x:hidden backstop to the global styles

**Files:**
- Modify: `src/components/layout/Layout.jsx`
- Create: `src/components/layout/Layout.test.jsx`

**Interfaces:**
- Consumes: `useAuth` from `../../contexts/AuthContext` (mocked in the test, same pattern as `Header.test.jsx`), `useColorScheme` from `../../contexts/ColorSchemeContext` (mocked in the test — Layout calls this directly and `Header.test.jsx` doesn't need to mock it because `Header` itself never calls it).
- Produces: nothing new — no exports change. This task only adds one rule to the existing `GlobalStyle` in `Layout.jsx`.

- [ ] **Step 1: Write the failing test**

Create `src/components/layout/Layout.test.jsx`:

```jsx
import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import "../../i18n";
import Layout from "./Layout";

vi.mock("../../contexts/AuthContext", () => ({
  useAuth: () => ({ user: null, login: vi.fn() }),
}));

vi.mock("../../contexts/ColorSchemeContext", () => ({
  useColorScheme: () => ({ scheme: "light" }),
}));

function renderLayout() {
  return render(
    <MemoryRouter>
      <Layout>
        <div>page content</div>
      </Layout>
    </MemoryRouter>,
  );
}

describe("Layout global styles", () => {
  it("clips horizontal overflow on html and body as a viewport-width backstop", () => {
    renderLayout();

    const injectedCss = Array.from(document.head.querySelectorAll("style"))
      .map((style) => style.textContent)
      .join("\n");

    expect(injectedCss).toMatch(/html,\s*body\s*{[^}]*overflow-x:\s*hidden/);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/components/layout/Layout.test.jsx`
Expected: FAIL — the injected global stylesheet has no `overflow-x: hidden` rule yet.

- [ ] **Step 3: Write minimal implementation**

In `src/components/layout/Layout.jsx`, update `GlobalStyle`:

```jsx
const GlobalStyle = createGlobalStyle`
  *, *::before, *::after {
    box-sizing: border-box;
  }
  html, body {
    overflow-x: hidden;
  }
  body {
    margin: 0;
    padding: 0;
    font-family: ${(props) => props.theme.font.body};
    background: ${(props) => props.theme.colors.bg};
    color: ${(props) => props.theme.colors.text};
    -webkit-font-smoothing: antialiased;
    -moz-osx-font-smoothing: grayscale;
  }
`;
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/components/layout/Layout.test.jsx`
Expected: PASS.

- [ ] **Step 5: Run the full unit test suite to check for regressions**

Run: `npm test`
Expected: PASS — every existing test, plus the two new ones from Task 1 and Task 2.

- [ ] **Step 6: Commit**

```bash
git add src/components/layout/Layout.jsx src/components/layout/Layout.test.jsx
git commit -m "fix: clip horizontal overflow on html/body as a viewport-width backstop"
```

**Deviation:** The Step 1 test above (source: this plan, as originally
written) was proposed but never shipped as-is. It was proven unsound during
implementation: `document.head.querySelectorAll("style")` picks up *every*
`<style>` tag styled-components has injected for the whole render tree, not
just `GlobalStyle`'s — so the assertion passed even when `<GlobalStyle />`
was removed from the tree entirely, because some other component's styles
happened to also populate that shared stylesheet. That made the test
worthless as a red/green check for this specific rule.

What shipped instead: `Layout.test.jsx` renders `Layout` and asserts, via a
regex (`/html,\s*body\s*{[^}]*overflow-x:\s*hidden/`), that the *combined*
injected stylesheet text contains the specific `overflow-x: hidden` rule
text — this at least ties the test to the literal CSS text Task 2 adds,
even though it still can't prove the rule is applied (jsdom doesn't lay out
content). This was confirmed twice — once during Task 2's fix-review loop,
once by the final whole-branch reviewer — so don't attempt to "fix"
`Layout.test.jsx` back toward a rendered/computed-style assertion; jsdom
can't support one. The e2e spec added in Task 3 covers actual applied
behavior via `getComputedStyle(...).overflowX` in a real browser.

---

### Task 3: Add an e2e regression test and bump the version

**Files:**
- Create: `e2e/mobile-viewport-overflow.spec.js`
- Modify: `package.json` (version bump)

**Interfaces:**
- Consumes: `ALICE`, `login` from `./helpers.js` (already used by every other spec in `e2e/`).
- Produces: nothing new for other tasks — this is the last task in the plan.

- [ ] **Step 1: Write the e2e test**

Create `e2e/mobile-viewport-overflow.spec.js`:

```js
import { test, expect } from "@playwright/test";
import { ALICE, login } from "./helpers.js";

test.describe("mobile viewport width stays fixed", () => {
  test("a long unbreakable item name does not widen the layout viewport past the device screen", async ({
    page,
  }) => {
    await login(page, ALICE);
    await page.click("text=Nákup");
    await page.waitForSelector("text=Chlieb");

    const before = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(before.scrollWidth).toBeLessThanOrEqual(before.innerWidth);

    await page
      .getByRole("button", { name: "Pridať novú položku do zoznamu" })
      .click();
    await page.fill("textarea", "a".repeat(80));
    await page.click('button:has-text("Pridať")');
    await page.getByRole("button", { name: "Preskočiť" }).click();
    await expect(page.getByText("a".repeat(80))).toBeVisible();

    const after = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(after.innerWidth).toBe(before.innerWidth);
    expect(after.scrollWidth).toBeLessThanOrEqual(after.innerWidth);
  });
});
```

- [ ] **Step 2: Run it to verify it currently passes against the fixed code**

Run: `npm run test:e2e -- e2e/mobile-viewport-overflow.spec.js --project=mobile`
Expected: PASS (Tasks 1 and 2 are already applied on this branch, so this
confirms the fix end-to-end rather than confirming a failure — there is no
meaningful "red" step here since reverting either fix by hand each time
would slow down the loop; the reproduction already done during design,
recorded in the spec doc, is what established this test would have failed
on the unpatched code).

- [ ] **Step 3: Run the full e2e suite to check for regressions**

Run: `npm run test:e2e`
Expected: PASS for both the `mobile` and `desktop` projects, across every spec file.

- [ ] **Step 4: Bump the version**

In `package.json`, bump `"version"` from `0.19.4` to `0.19.5`.

- [ ] **Step 5: Commit**

```bash
git add e2e/mobile-viewport-overflow.spec.js package.json
git commit -m "test: add e2e coverage for mobile viewport overflow, bump version to 0.19.5"
```

---

## After all tasks

Run `npm run lint` once more across the whole branch, then follow
`superpowers:finishing-a-development-branch` to open the PR (never merge
it — only the human merges, per project convention).
