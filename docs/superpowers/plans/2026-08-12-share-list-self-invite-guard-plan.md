# Share-list self-invite guard + gate/maintenance font fix Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Two small, unrelated fixes bundled onto one branch per the spec: (1) prevent a list owner from sharing a list with themselves, (2) fix `NicknameGatePage`/`MaintenancePage` falling back to the browser's default font instead of the app's Inter font.

**Architecture:** Fix 1 adds one guard clause to `ListsContext.shareList`, reusing the existing `listsError` surface. Fix 2 adds one `font-family` CSS declaration to each affected page's outermost styled-component wrapper.

**Tech Stack:** React 18, styled-components, react-i18next, Vitest + Testing Library.

## Global Constraints

- Self-invite guard is client-side only (no Firestore rules change) — not a permission bypass, just a confusing display state.
- New i18n key added to both `sk.json` and `en.json` (this repo's `locales.test.js` enforces exact key-set parity).
- Font fix goes on each page's outermost `Wrapper`, not on `Body` alone, so it cascades to `Input`/`Button`/`ErrorText` (all `font: inherit`) the same way `Layout`'s `GlobalStyle` normally cascades `font-family` to everything inside it.
- `package.json` version bump included in this PR, per standing practice.

---

### Task 1: Share-list self-invite guard

**Files:**
- Modify: `src/contexts/ListsContext.jsx`
- Modify: `src/contexts/ListsContext.test.jsx`
- Modify: `src/locales/sk.json`
- Modify: `src/locales/en.json`

**Interfaces:**
- Consumes: nothing new.
- Produces: no interface change — `shareList(listId, email)`'s signature is unchanged, it just now also rejects a self-invite via the existing `listsError` state.

- [ ] **Step 1: Add the i18n key**

`src/locales/sk.json`, next to the existing `share.*` keys:

```json
  "share.cannotShareWithSelf": "Zoznam nemôžete zdieľať sami so sebou.",
```

`src/locales/en.json`:

```json
  "share.cannotShareWithSelf": "You can't share a list with yourself.",
```

- [ ] **Step 2: Write the failing test**

Add to `src/contexts/ListsContext.test.jsx`, inside the existing `describe("ListsContext shareList", ...)` block (after the "surfaces the translated user-not-found error" test):

```jsx
  it("surfaces the translated self-share error and does not call the service layer", async () => {
    findUserByEmail.mockResolvedValueOnce({
      uid: "test-uid",
      email: "alice@example.com",
    });

    render(
      <ListsProvider>
        <ShareListProbe listId="list-1" email="alice@example.com" />
      </ListsProvider>,
    );
    emitLists({ "list-1": { listName: "Nákup" } });

    await userEvent.click(screen.getByText("share"));

    expect(screen.getByTestId("error")).toHaveTextContent(
      "Zoznam nemôžete zdieľať sami so sebou.",
    );
    expect(shareList).not.toHaveBeenCalled();
  });
```

(`test-uid` matches this test file's mocked `useAuth()` current user — see the `vi.mock("./AuthContext", ...)` near the top of the file.)

- [ ] **Step 3: Run test to verify it fails**

Run: `npx vitest run src/contexts/ListsContext.test.jsx`
Expected: FAIL — `shareList` (the mocked service) is called, `error` testid shows empty string instead of the self-share message

- [ ] **Step 4: Implement**

In `src/contexts/ListsContext.jsx`:

```jsx
  const shareList = async (listId, email) => {
    const invitee = await findUserByEmail(email);
    if (!invitee) {
      setListsError(t("share.userNotFound"));
      return;
    }
    if (invitee.uid === user.uid) {
      setListsError(t("share.cannotShareWithSelf"));
      return;
    }
    await serviceShareList(listId, invitee.uid);
  };
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx vitest run src/contexts/ListsContext.test.jsx src/locales/locales.test.js`
Expected: PASS (including the pre-existing "user-not-found" and "shareList success" tests, unmodified)

- [ ] **Step 6: Commit**

```bash
git add src/contexts/ListsContext.jsx src/contexts/ListsContext.test.jsx src/locales/sk.json src/locales/en.json
git commit -m "fix: reject sharing a list with yourself"
```

---

### Task 2: Fix the missing app font on NicknameGatePage and MaintenancePage

**Files:**
- Modify: `src/pages/NicknameGatePage.jsx`
- Modify: `src/pages/NicknameGatePage.test.jsx`
- Modify: `src/pages/MaintenancePage.jsx`
- Modify: `src/pages/MaintenancePage.test.jsx`

**Interfaces:**
- No interface changes — CSS only.

- [ ] **Step 1: Write the failing tests**

Add to `src/pages/NicknameGatePage.test.jsx` (needs `readFileSync`/`fileURLToPath`/`dirname` imports, matching the existing source-inspection pattern used in `src/components/lists/ListRow.test.jsx`'s "stretches the text wrapper..." test):

```jsx
import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
// (add alongside the existing imports at the top of the file)
```

```jsx
  it("sets the app's body font on the page wrapper, since this page bypasses Layout's GlobalStyle", () => {
    const __filename = fileURLToPath(import.meta.url);
    const __dirname = dirname(__filename);
    const source = readFileSync(join(__dirname, "./NicknameGatePage.jsx"), "utf-8");

    const wrapperBlock = source.match(/const Wrapper = styled\.div`[^`]*`/)[0];
    expect(wrapperBlock).toMatch(/font-family:\s*\$\{\(props\) => props\.theme\.font\.body\}/);
  });
```

Add the equivalent to `src/pages/MaintenancePage.test.jsx`:

```jsx
import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
```

```jsx
  it("sets the app's body font on the page wrapper, since this page bypasses Layout's GlobalStyle", () => {
    const __filename = fileURLToPath(import.meta.url);
    const __dirname = dirname(__filename);
    const source = readFileSync(join(__dirname, "./MaintenancePage.jsx"), "utf-8");

    const wrapperBlock = source.match(/const Wrapper = styled\.div`[^`]*`/)[0];
    expect(wrapperBlock).toMatch(/font-family:\s*\$\{\(props\) => props\.theme\.font\.body\}/);
  });
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/pages/NicknameGatePage.test.jsx src/pages/MaintenancePage.test.jsx`
Expected: FAIL — neither `Wrapper` block currently contains a `font-family` declaration

- [ ] **Step 3: Implement**

In `src/pages/NicknameGatePage.jsx`:

```jsx
const Wrapper = styled.div`
  max-width: 320px;
  margin: 64px auto;
  padding: 0 16px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  font-family: ${(props) => props.theme.font.body};
`;
```

In `src/pages/MaintenancePage.jsx`:

```jsx
const Wrapper = styled.div`
  max-width: 320px;
  margin: 64px auto;
  padding: 0 16px;
  text-align: center;
  font-family: ${(props) => props.theme.font.body};
`;
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/pages/NicknameGatePage.test.jsx src/pages/MaintenancePage.test.jsx`
Expected: PASS (all tests in both files, including the pre-existing ones, unmodified)

- [ ] **Step 5: Commit**

```bash
git add src/pages/NicknameGatePage.jsx src/pages/NicknameGatePage.test.jsx src/pages/MaintenancePage.jsx src/pages/MaintenancePage.test.jsx
git commit -m "fix: apply the app's body font to NicknameGatePage and MaintenancePage"
```

---

### Task 3: Version bump

**Files:**
- Modify: `package.json`

- [ ] **Step 1: Bump the version**

Change `"version": "0.22.41"` to `"version": "0.22.42"`.

- [ ] **Step 2: Run the full test suite as a final sanity check**

Run: `npm test && npm run lint`
Expected: all tests pass, no lint errors

- [ ] **Step 3: Commit**

```bash
git add package.json
git commit -m "chore: bump version to 0.22.42"
```

---

## Final verification

- [ ] `npm run lint` — no errors.
- [ ] `npm test` — full suite passes.
- [ ] `npm run build` — production build succeeds.
- [ ] Manual check under `npm run dev:mock`: try sharing a list with your own email (confirm the error appears, no service call happens); view the nickname gate and the maintenance page (set `maintenanceMode = true` temporarily) and confirm the body text now renders in the app's sans-serif font, not a serif/system fallback.
