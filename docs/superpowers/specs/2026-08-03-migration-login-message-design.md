# Login hint for accounts migrated from the old conakupit app

Date: 2026-08-03

## Context

conakupitV2's Firestore data was just seeded from the old `conakupit` app via
[2026-08-03-conakupit-migration-design.md](2026-08-03-conakupit-migration-design.md).
Migrated accounts got a Firebase Auth user created with a random password
they don't know (see that spec's Out of Scope: "Auth accounts need a
password the migration can't know"). Their first login attempt on
conakupitV2 will fail, and today's login page shows the raw Firebase error
(`Chyba: Firebase: Error (auth/invalid-credential).`) with no indication of
what to do.

Precisely detecting "is this email one of the migrated accounts" isn't
cheaply buildable: Firestore rules require auth to read `users`
(`firestore.rules`, `match /users/{uid}` `allow read: if request.auth !=
null`), so an unauthenticated login-page client can't look that up, and this
app has no backend/Cloud Functions to do it server-side instead.

## Scope

In scope:

- Any failed login whose Firebase error code is `auth/invalid-credential`,
  `auth/wrong-password`, or `auth/user-not-found` shows a hint about
  resetting the password instead of the raw Firebase error message — this
  covers migrated accounts without needing to identify them specifically,
  and is harmless/still-true for anyone else who mistyped their password.
- The hint renders directly above the "Zabudnuté heslo?" (forgot password)
  button on the login page, not in the existing top-of-page generic error
  slot, so it sits right next to the control that fixes it.
- Signup failures are unaffected — only `login()`'s error handling changes.
- Any other login error (network failure, malformed email, etc.) keeps
  today's generic `Chyba: {{message}}` behavior unchanged.

Out of scope:

- Precisely targeting only the actually-migrated accounts (see Context —
  not cheaply buildable with this app's current architecture).
- A dismissible page-wide announcement banner unrelated to a failed login
  attempt — not requested.
- Removing the migration hint after some time window or number of logins —
  it's a static, permanent behavior change for these three error codes, not
  a temporary campaign that needs cleanup later.

## Design

### 1. `AuthContext.jsx`

New state `showMigrationNotice` (boolean), alongside the existing
`authError`. `login()`'s catch block branches on `err.code`:

```js
const MIGRATION_HINT_ERROR_CODES = [
  "auth/invalid-credential",
  "auth/wrong-password",
  "auth/user-not-found",
];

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

`clearAuthError` clears both pieces of state (it's already the single
"reset auth-page error state" entry point `LoginPage` calls when switching
modes or opening the reset-password view):

```js
const clearAuthError = () => {
  setAuthError(null);
  setShowMigrationNotice(false);
};
```

`showMigrationNotice` is added to the context's exposed `value`, alongside
`authError`.

`signup()` is untouched — it keeps setting `authError` for every failure,
matching today's behavior.

### 2. `LoginPage.jsx`

New i18n key `auth.migrationLoginError`, rendered via a new styled
component (bold, `theme.colors.ink` — a highlighted hint, not a `danger`-red
error, since it isn't reporting something the user did wrong) placed
directly above the existing "Zabudnuté heslo?" button in `ActionRow`:

```jsx
const MigrationHint = styled.p`
  font-size: 0.85rem;
  font-weight: 600;
  color: ${(props) => props.theme.colors.ink};
  margin: 0;
  text-align: center;
`;
```

```jsx
<ActionRow>
  <Button visible btnType="ghost" clicked={() => setIsSigningUp((prev) => !prev)}>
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

`showMigrationNotice` is destructured from `useAuth()` alongside the
existing `authError`. The top-of-page `errorEl` block is unchanged — it
simply won't render for these three error codes, since `authError` stays
`null` for them.

### 3. i18n

New key in `src/locales/sk.json` / `en.json`:

- `auth.migrationLoginError`
  - sk: "Bola vydaná nová verzia Čo nakúpiť, pred prihlásením si obnovte
    heslo."
  - en: "A new version of Čo nakúpiť has been released — please reset your
    password before logging in."

### 4. Testing

- `AuthContext`: a login rejecting with each of the three migration error
  codes sets `showMigrationNotice` true and leaves `authError` null; a
  login rejecting with any other code (e.g. `auth/network-request-failed`)
  sets `authError` and leaves `showMigrationNotice` false; a successful
  login clears both; `clearAuthError` clears both.
- `LoginPage`: `showMigrationNotice` true renders the hint text above the
  forgot-password button and not the top error banner; `authError` set
  (non-migration case) renders the existing top banner and not the hint.
