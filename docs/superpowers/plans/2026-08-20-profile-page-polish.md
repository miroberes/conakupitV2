# Profile Page Polish Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the logout button a subtle shadow so it stands out, and require a password to be typed before the danger-zone "Delete account" button becomes clickable.

**Architecture:** Two small, independent edits to `src/pages/ProfilePage.jsx`, plus one new design token in `src/theme.js` that the first edit consumes. No new components, no new files.

**Tech Stack:** React 18, styled-components, react-i18next, Vitest + @testing-library/react.

## Global Constraints

- Design tokens (colors, shadows, spacing, radius) live exclusively in `src/theme.js` — never hardcode CSS values in component files.
- All user-visible strings are Slovak via `react-i18next` (`t("...")`) — no new strings are needed for this plan, but any new strings must be added to both `src/locales/en.json` and `src/locales/sk.json`.
- Every feature needs tests — do not skip coverage because the touched file had prior gaps.
- Every PR bumps the version (see Task 3).

---

### Task 1: Add a subtle `shadowSm` token and apply it to the logout button

**Files:**
- Modify: `src/theme.js:58-61` (add `shadowSm` object) and `src/theme.js:65-75` (`buildTheme`, add `shadowSm: shadowSm[scheme]`)
- Modify: `src/pages/ProfilePage.jsx:11-18` (add a new styled wrapper) and `src/pages/ProfilePage.jsx:153-155` (wrap the logout button)
- Test: `src/pages/ProfilePage.test.jsx`

**Interfaces:**
- Produces: `theme.shadowSm` — a string CSS `box-shadow` value, present on every theme object returned by `buildTheme(scheme)`, alongside the existing `theme.shadow`.

- [ ] **Step 1: Add the `shadowSm` token to `src/theme.js`**

Add a new `shadowSm` object right after the existing `shadow` object (currently at lines 58-61):

```js
const shadow = {
  light: "0 12px 32px rgba(28, 27, 26, 0.14)",
  dark: "0 12px 32px rgba(0, 0, 0, 0.45)",
};

const shadowSm = {
  light: "0 1px 4px rgba(28, 27, 26, 0.18)",
  dark: "0 1px 4px rgba(0, 0, 0, 0.5)",
};
```

Then update `buildTheme` (currently lines 65-75) to expose it:

```js
function buildTheme(scheme) {
  return {
    scheme,
    colors: colors[scheme],
    space,
    radius,
    font,
    shadow: shadow[scheme],
    shadowSm: shadowSm[scheme],
    maxWidth,
  };
}
```

- [ ] **Step 2: Write the failing test for the shadow**

In `src/pages/ProfilePage.test.jsx`, add this test inside the top `describe("ProfilePage", ...)` block (e.g. right after the `"shows the account email"` test):

```jsx
it("gives the logout button a subtle shadow", () => {
  renderPage();
  const logoutButton = screen.getByText("Odhlásiť");
  expect(logoutButton.parentElement).toHaveStyle({
    boxShadow: theme.shadowSm,
  });
});
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `npx vitest run src/pages/ProfilePage.test.jsx -t "subtle shadow"`
Expected: FAIL — either `theme.shadowSm` is `undefined` or the logout button's parent has no `box-shadow` yet.

- [ ] **Step 4: Add the wrapper and apply it in `ProfilePage.jsx`**

Add a new styled component near the other styled components at the top of `src/pages/ProfilePage.jsx` (after `Card`, e.g. right before `DangerCard`):

```jsx
const LogoutButtonWrap = styled.span`
  display: inline-block;
  border-radius: ${(props) => props.theme.radius.sm};
  box-shadow: ${(props) => props.theme.shadowSm};
`;
```

Then wrap the logout button (currently):

```jsx
<Button visible btnType="ghost" clicked={logout}>
  {t("profile.logout")}
</Button>
```

with:

```jsx
<LogoutButtonWrap>
  <Button visible btnType="ghost" clicked={logout}>
    {t("profile.logout")}
  </Button>
</LogoutButtonWrap>
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `npx vitest run src/pages/ProfilePage.test.jsx -t "subtle shadow"`
Expected: PASS

- [ ] **Step 6: Run the full ProfilePage test file to check for regressions**

Run: `npx vitest run src/pages/ProfilePage.test.jsx`
Expected: All tests PASS (no other test references the logout button's markup structure, so none should break).

- [ ] **Step 7: Commit**

```bash
git add src/theme.js src/pages/ProfilePage.jsx src/pages/ProfilePage.test.jsx
git commit -m "feat: add a subtle shadow to the profile page logout button"
```

---

### Task 2: Gate the delete-account button behind a password field

**Files:**
- Modify: `src/pages/ProfilePage.jsx:229-232` (the `!confirmOpen` branch of the danger zone)
- Test: `src/pages/ProfilePage.test.jsx` (update two existing tests that click the delete button directly)

**Interfaces:**
- Consumes: the component's existing `password` / `setPassword` state (already declared at `ProfilePage.jsx:127`) and `openConfirm` (already declared at `ProfilePage.jsx:143-146`) — no new state.

- [ ] **Step 1: Update the two existing tests that assume the delete button is immediately clickable**

In `src/pages/ProfilePage.test.jsx`, replace the test `"loads the deletion manifest and shows a preview when Delete account is clicked"` with a version that types a password first:

```jsx
it("loads the deletion manifest and shows a preview when Delete account is clicked", async () => {
  const loadDeletionManifest = vi.fn();
  renderPage({
    loadDeletionManifest,
    deletionManifest: {
      ownedLists: [{ id: "l1", listName: "Nákup" }],
      memberOnlyLists: [],
      ownCategories: [],
    },
  });

  await userEvent.type(
    screen.getByPlaceholderText("Zadajte heslo pre potvrdenie"),
    "secret",
  );
  await userEvent.click(screen.getByText("Vymazať účet"));

  expect(loadDeletionManifest).toHaveBeenCalled();
  expect(screen.getByText(/Nákup/)).toBeInTheDocument();
});
```

Replace the test `"requires a password before the confirm button is enabled, then calls deleteAccount with it"` with a version that covers the new gate on the delete button itself, then confirms the follow-up screen already carries the same password through to `deleteAccount`:

```jsx
it("requires a password before the delete button is enabled, then calls deleteAccount with it", async () => {
  const deleteAccount = vi.fn();
  renderPage({
    deleteAccount,
    deletionManifest: {
      ownedLists: [],
      memberOnlyLists: [],
      ownCategories: [],
    },
  });

  const deleteButton = screen.getByText("Vymazať účet");
  expect(deleteButton).toBeDisabled();

  await userEvent.type(
    screen.getByPlaceholderText("Zadajte heslo pre potvrdenie"),
    "secret",
  );
  expect(deleteButton).not.toBeDisabled();

  await userEvent.click(deleteButton);

  const confirmButton = screen.getByText("Natrvalo vymazať môj účet");
  expect(confirmButton).not.toBeDisabled();

  await userEvent.click(confirmButton);
  expect(deleteAccount).toHaveBeenCalledWith("secret");
});
```

- [ ] **Step 2: Run the updated tests to verify they fail against current code**

Run: `npx vitest run src/pages/ProfilePage.test.jsx -t "Delete account"`
Run: `npx vitest run src/pages/ProfilePage.test.jsx -t "delete button is enabled"`
Expected: FAIL — today's `!confirmOpen` branch renders the delete button as a bare, always-enabled `<Button>` with no password field alongside it, so `expect(deleteButton).toBeDisabled()` fails.

- [ ] **Step 3: Implement the gate in `ProfilePage.jsx`**

Replace the current `!confirmOpen` branch:

```jsx
) : !confirmOpen ? (
  <Button visible btnType="warning" clicked={openConfirm}>
    {t("profile.deleteAccountButton")}
  </Button>
) : (
```

with:

```jsx
) : !confirmOpen ? (
  <>
    <Input
      type="password"
      placeholder={t("profile.passwordConfirmLabel")}
      value={password}
      inputChanged={(e) => setPassword(e.target.value)}
    />
    <ButtonRow>
      <Button
        visible
        btnType="warning"
        disabled={password.length === 0}
        clicked={openConfirm}
      >
        {t("profile.deleteAccountButton")}
      </Button>
    </ButtonRow>
  </>
) : (
```

No other branch changes — the `confirmOpen` branch immediately after this one already renders its own `Input` bound to the same `password` state, so it will show up already filled in once `openConfirm` is called.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/pages/ProfilePage.test.jsx`
Expected: All tests PASS.

- [ ] **Step 5: Run the full unit test suite to check for unrelated regressions**

Run: `npm test`
Expected: All tests PASS.

- [ ] **Step 6: Commit**

```bash
git add src/pages/ProfilePage.jsx src/pages/ProfilePage.test.jsx
git commit -m "feat: require a password before the delete-account button is clickable"
```

---

### Task 3: Version bump, lint, and PR

**Files:**
- Modify: `package.json` (version field)
- Modify: `package-lock.json` (version field, if it mirrors `package.json`'s top-level version)

- [ ] **Step 1: Pull main fresh and check the current version**

```bash
git fetch origin main
git log origin/main -1 -- package.json
cat package.json | grep '"version"'
```

Bump the patch version from whatever `origin/main`'s `package.json` currently has (this avoids colliding with any version bump merged on another branch in the meantime).

- [ ] **Step 2: Bump the version**

Edit the `"version"` field in `package.json` (and `package-lock.json` if present) to the next patch version.

- [ ] **Step 3: Lint**

Run: `npm run lint`
Expected: No errors.

- [ ] **Step 4: Commit the version bump**

```bash
git add package.json package-lock.json
git commit -m "chore: bump version"
```

- [ ] **Step 5: Push the branch and open a PR**

```bash
git push -u origin feature/profile-page-polish
gh pr create --title "Profile page: shadowed logout button, password-gated delete" --body "$(cat <<'EOF'
## Summary
- Adds a subtle shadow to the profile page's logout button so it stands out more.
- The danger-zone "Delete account" button now stays disabled until a password is typed into an adjacent field, adding friction to an irreversible action.

## Test plan
- [x] `npx vitest run src/pages/ProfilePage.test.jsx`
- [x] `npm run lint`
EOF
)"
```

Do **not** merge the PR — per project convention, only the human merges.

---

## Self-Review Notes

- **Spec coverage:** Change 1 (logout shadow) → Task 1. Change 2 (gated delete button) → Task 2. Testing section of the spec → covered by the updated/new tests in Tasks 1 and 2. Out-of-scope items (no `Button.jsx` changes, no new reusable component, other danger-zone states untouched) are respected — Task 2 only touches the `!confirmOpen` branch.
- **Placeholder scan:** No TBDs; every step has literal code or literal commands.
- **Type/name consistency:** `shadowSm` is defined once in `theme.js` (Task 1, Step 1) and consumed once in `ProfilePage.jsx` (Task 1, Step 4) with the same name. `password` / `setPassword` / `openConfirm` in Task 2 are the exact identifiers already declared in the file (`ProfilePage.jsx:126-146`), not new names.
