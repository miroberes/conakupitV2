# Login hint for accounts migrated from conakupit Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When a login fails because of a wrong/unknown credential, show a hint about resetting the password (instead of the raw Firebase error) right above the "forgot password" button — covering accounts migrated from the old conakupit app without needing to identify them specifically.

**Architecture:** `AuthContext.login()` branches on the Firebase error code: the three "your credentials didn't work" codes set a new `showMigrationNotice` flag instead of `authError`; every other code keeps today's behavior. `LoginPage` renders a new hint element next to the forgot-password button when that flag is set.

**Tech Stack:** React, styled-components, react-i18next, Vitest + Testing Library (existing stack, no new dependencies).

## Global Constraints

- Only `login()`'s error handling changes — `signup()` keeps setting `authError` for every failure, unchanged.
- Any Firebase error code other than `auth/invalid-credential`, `auth/wrong-password`, `auth/user-not-found` keeps today's generic `Chyba: {{message}}` / `Error: {{message}}` banner, unchanged.
- The hint replaces the top-of-page error banner for these three codes — it does not additionally show `errorEl`.
- New i18n key must be added to both `src/locales/sk.json` and `src/locales/en.json` — `src/locales/locales.test.js` asserts both files have the exact same key set.

---

### Task 1: `AuthContext` — `showMigrationNotice` state

**Files:**
- Modify: `src/contexts/AuthContext.jsx`
- Test: `src/contexts/AuthContext.test.jsx`

**Interfaces:**
- Produces (used by Task 2): `useAuth()` now also returns `showMigrationNotice: boolean`. `clearAuthError()`'s existing signature and name are unchanged, but it now also resets `showMigrationNotice` to `false`.

- [ ] **Step 1: Write the failing tests**

Add this new probe component and `describe` block to `src/contexts/AuthContext.test.jsx`, right after the existing `describe("AuthContext role/catalog permission flags", ...)` block (before the `ListMateProbe`/`describe("AuthContext listMateUids", ...)` block):

```jsx
function LoginErrorProbe() {
  const { authError, showMigrationNotice, login, clearAuthError } = useAuth();
  return (
    <div>
      <span data-testid="authError">{String(authError)}</span>
      <span data-testid="showMigrationNotice">
        {String(showMigrationNotice)}
      </span>
      <button type="button" onClick={() => login("alice@example.com", "wrong")}>
        login
      </button>
      <button type="button" onClick={clearAuthError}>
        clear
      </button>
    </div>
  );
}

describe("AuthContext login error handling", () => {
  it("sets showMigrationNotice (not authError) when login rejects with auth/invalid-credential", async () => {
    login.mockRejectedValueOnce({ code: "auth/invalid-credential", message: "bad creds" });
    render(
      <AuthProvider>
        <LoginErrorProbe />
      </AuthProvider>,
    );

    await act(async () => {
      screen.getByText("login").click();
      await Promise.resolve();
    });

    expect(screen.getByTestId("showMigrationNotice")).toHaveTextContent("true");
    expect(screen.getByTestId("authError")).toHaveTextContent("null");
  });

  it.each(["auth/wrong-password", "auth/user-not-found"])(
    "also sets showMigrationNotice for %s",
    async (code) => {
      login.mockRejectedValueOnce({ code, message: "bad creds" });
      render(
        <AuthProvider>
          <LoginErrorProbe />
        </AuthProvider>,
      );

      await act(async () => {
        screen.getByText("login").click();
        await Promise.resolve();
      });

      expect(screen.getByTestId("showMigrationNotice")).toHaveTextContent(
        "true",
      );
    },
  );

  it("sets authError (not showMigrationNotice) for any other error code", async () => {
    login.mockRejectedValueOnce({
      code: "auth/network-request-failed",
      message: "offline",
    });
    render(
      <AuthProvider>
        <LoginErrorProbe />
      </AuthProvider>,
    );

    await act(async () => {
      screen.getByText("login").click();
      await Promise.resolve();
    });

    expect(screen.getByTestId("authError")).toHaveTextContent("offline");
    expect(screen.getByTestId("showMigrationNotice")).toHaveTextContent(
      "false",
    );
  });

  it("clearAuthError resets both authError and showMigrationNotice", async () => {
    login.mockRejectedValueOnce({ code: "auth/invalid-credential", message: "bad creds" });
    render(
      <AuthProvider>
        <LoginErrorProbe />
      </AuthProvider>,
    );

    await act(async () => {
      screen.getByText("login").click();
      await Promise.resolve();
    });
    expect(screen.getByTestId("showMigrationNotice")).toHaveTextContent(
      "true",
    );

    act(() => {
      screen.getByText("clear").click();
    });

    expect(screen.getByTestId("showMigrationNotice")).toHaveTextContent(
      "false",
    );
    expect(screen.getByTestId("authError")).toHaveTextContent("null");
  });
});
```

This uses the `login` mock already imported and reset by the file's existing `vi.mock("../services/auth", ...)` block — no new mocks needed. `login` isn't reset in `beforeEach` today (only `subscribeToAuthState`/`subscribeToUserProfile`/`updateListMateUids`/`subscribeToLists` are), so `mockRejectedValueOnce` on each test is safe without adding a reset.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/contexts/AuthContext.test.jsx`
Expected: FAIL — `showMigrationNotice` is `undefined` on the context value (renders as the string `"undefined"`, not `"false"`/`"true"`), so the assertions on it fail.

- [ ] **Step 3: Write the implementation**

In `src/contexts/AuthContext.jsx`, add this constant near the top of the file, after the imports:

```js
const MIGRATION_HINT_ERROR_CODES = [
  "auth/invalid-credential",
  "auth/wrong-password",
  "auth/user-not-found",
];
```

Add new state right after the existing `const [authError, setAuthError] = useState(null);` line:

```js
  const [showMigrationNotice, setShowMigrationNotice] = useState(false);
```

Replace the existing `login` function:

```js
  const login = async (email, password) => {
    setAuthError(null);
    setShowMigrationNotice(false);
    try {
      const loggedInUser = await authLogin(email, password);
      await upsertUserProfile(loggedInUser.uid, loggedInUser.email);
    } catch (err) {
      if (MIGRATION_HINT_ERROR_CODES.includes(err.code)) {
        setShowMigrationNotice(true);
      } else {
        setAuthError(err.message);
      }
    }
  };
```

Replace the existing `clearAuthError`:

```js
  const clearAuthError = () => {
    setAuthError(null);
    setShowMigrationNotice(false);
  };
```

Add `showMigrationNotice` to the context's `value` object, alongside the existing `authError`:

```js
  const value = {
    user,
    loading,
    authError,
    showMigrationNotice,
    passwordResetSent,
    isAdmin,
    listMateUids,
    login,
    signup,
    logout,
    resetPassword,
    clearAuthError,
  };
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/contexts/AuthContext.test.jsx`
Expected: PASS, all tests including the 6 new ones (1 + 2 parameterized + 1 + 1 existing-suite-untouched).

- [ ] **Step 5: Commit**

```bash
git add src/contexts/AuthContext.jsx src/contexts/AuthContext.test.jsx
git commit -m "feat: add showMigrationNotice to AuthContext for wrong-credential logins"
```

---

### Task 2: `LoginPage` — render the hint, add i18n keys

**Files:**
- Modify: `src/pages/LoginPage.jsx`
- Modify: `src/locales/sk.json`
- Modify: `src/locales/en.json`
- Test: `src/pages/LoginPage.test.jsx`

**Interfaces:**
- Consumes: `useAuth()`'s `showMigrationNotice: boolean` from Task 1.

- [ ] **Step 1: Write the failing tests**

In `src/pages/LoginPage.test.jsx`, add `showMigrationNotice: false` to the `baseAuth` object (alongside the existing `authError: null` line):

```js
const baseAuth = {
  user: null,
  loading: false,
  authError: null,
  showMigrationNotice: false,
  passwordResetSent: false,
  login: vi.fn(),
  signup: vi.fn(),
  resetPassword: vi.fn(),
  clearAuthError: vi.fn(),
};
```

Add these two tests at the end of the `describe("LoginPage", ...)` block, after the existing `"shows the translated error prefix when authError is set"` test:

```jsx
  it("shows the migration hint above the forgot-password button when showMigrationNotice is set", () => {
    useAuth.mockReturnValue({ ...baseAuth, showMigrationNotice: true });

    renderLoginPage();

    expect(
      screen.getByText(
        "Bola vydaná nová verzia Čo nakúpiť, pred prihlásením si obnovte heslo.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/^Chyba:/)).not.toBeInTheDocument();
  });

  it("does not show the migration hint when showMigrationNotice is false", () => {
    useAuth.mockReturnValue({ ...baseAuth, showMigrationNotice: false });

    renderLoginPage();

    expect(
      screen.queryByText(
        "Bola vydaná nová verzia Čo nakúpiť, pred prihlásením si obnovte heslo.",
      ),
    ).not.toBeInTheDocument();
  });
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/pages/LoginPage.test.jsx`
Expected: FAIL on the first new test — the hint text isn't rendered anywhere yet.

- [ ] **Step 3: Add the i18n keys**

In `src/locales/sk.json`, change the last line of the file from:

```json
  "auth.forgotPassword": "Zabudnuté heslo?"
```

to:

```json
  "auth.forgotPassword": "Zabudnuté heslo?",
  "auth.migrationLoginError": "Bola vydaná nová verzia Čo nakúpiť, pred prihlásením si obnovte heslo."
```

In `src/locales/en.json`, change the last line of the file from:

```json
  "auth.forgotPassword": "Forgot password?"
```

to:

```json
  "auth.forgotPassword": "Forgot password?",
  "auth.migrationLoginError": "A new version of Čo nakúpiť has been released — please reset your password before logging in."
```

- [ ] **Step 4: Implement the hint in `LoginPage.jsx`**

Add this new styled component right after the existing `ErrorText` styled component:

```jsx
const MigrationHint = styled.p`
  font-size: 0.85rem;
  font-weight: 600;
  color: ${(props) => props.theme.colors.ink};
  margin: 0;
  text-align: center;
`;
```

Destructure `showMigrationNotice` from `useAuth()`, alongside the existing `authError`:

```jsx
  const {
    user,
    loading,
    authError,
    showMigrationNotice,
    passwordResetSent,
    login,
    signup,
    resetPassword,
    clearAuthError,
  } = useAuth();
```

Replace the `ActionRow` block (the one in the main return, not the password-reset-modal branch) with:

```jsx
      <ActionRow>
        <Button
          visible
          btnType="ghost"
          clicked={() => setIsSigningUp((prev) => !prev)}
        >
          {switchModeCaption}
        </Button>
        {showMigrationNotice && (
          <MigrationHint>{t("auth.migrationLoginError")}</MigrationHint>
        )}
        <Button visible btnType="ghost" clicked={showPasswordResetModalHandler}>
          {t("auth.forgotPassword")}
        </Button>
      </ActionRow>
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npx vitest run src/pages/LoginPage.test.jsx src/locales/locales.test.js`
Expected: PASS — both new `LoginPage` tests, the existing `LoginPage` suite unchanged, and `locales.test.js`'s key-parity check.

- [ ] **Step 6: Run the full suite**

Run: `npm test`
Expected: PASS, no regressions.

- [ ] **Step 7: Commit**

```bash
git add src/pages/LoginPage.jsx src/locales/sk.json src/locales/en.json src/pages/LoginPage.test.jsx
git commit -m "feat: show a migration hint instead of the raw error on wrong-credential login"
```

---

### Task 3: Version bump

**Files:**
- Modify: `package.json`

**Interfaces:** none.

- [ ] **Step 1: Bump the version**

In `package.json`, change:

```json
  "version": "0.19.1",
```

to:

```json
  "version": "0.19.2",
```

If `package.json`'s version no longer reads `"0.19.1"` when you reach this step (other work may have landed on `main` since this plan was written), bump whatever the current value actually is by one patch instead.

- [ ] **Step 2: Commit**

```bash
git add package.json
git commit -m "chore: bump version"
```
