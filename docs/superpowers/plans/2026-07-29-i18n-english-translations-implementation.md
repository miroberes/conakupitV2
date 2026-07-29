# i18n English Translations Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Populate `src/locales/en.json` with a real English translation for every key used by the app, restructure the awkward `auth.switchToPrefix` key into two full-sentence keys, and make `<html lang>` track the active language dynamically.

**Architecture:** Pure content + two small code touch-points. No new components, no new dependencies. `src/locales/sk.json` and `src/locales/en.json` must always carry the exact same key set — a new test enforces this going forward. `src/pages/LoginPage.jsx` swaps its two-piece "prefix + word" switch-mode button for one key per mode. `src/i18n.js` gains a two-line side effect syncing `document.documentElement.lang` to `i18next.language`, both at init and on every `languageChanged` event.

**Tech Stack:** react-i18next / i18next (existing), Vitest + React Testing Library (existing).

## Global Constraints

- `fallbackLng` is `"sk"` — do not change this; a missing English key must keep falling back to Slovak text, never a raw key.
- `sk.json` and `en.json` must have identical key sets after this plan — enforced by a new test, not just eyeballing.
- The three `Trans`-based keys (`item.listEmpty`, `deleteModal.confirm`, `catalog.saveModalPrompt`) use `<1>...</1>` around the interpolated value in JSX — the tag numbering is a property of the `Trans` component's children ordering, not the translation string, so the English values must keep the identical `<1>...</1>` wrapper in the identical position relative to the surrounding sentence.
- Every PR must include a `package.json` version bump in the same branch as the change (no exceptions) — this plan bumps `0.5.0` → `0.6.0` in the final task.
- Every feature ships with automated tests — no skipping tests because a touched file lacked prior coverage.
- Never commit directly to `main`; work happens on `feature/i18n-english-translations` (already checked out).
- Follow existing patterns: `useTranslation()` for function components, resource files are flat key → string JSON (no nesting).

---

### Task 1: Populate English translations and restructure the switch-mode key

**Files:**
- Modify: `src/locales/en.json`
- Modify: `src/locales/sk.json`
- Modify: `src/pages/LoginPage.jsx:82-85,162`
- Modify: `src/pages/LoginPage.test.jsx`
- Create: `src/locales/locales.test.js`

**Interfaces:**
- Consumes: nothing new — `useTranslation()`'s `t()` function, already used throughout `LoginPage.jsx`.
- Produces: `auth.switchToLogin` / `auth.switchToSignup` keys (replacing `auth.switchToPrefix`) — no other task depends on these names, but keep them exact since they're referenced in both locale files and `LoginPage.jsx`.

- [ ] **Step 1: Write the failing test for the new switch-mode button text**

Open `src/pages/LoginPage.test.jsx` and replace the first test (`"shows the translated login submit button and switch-mode link by default"`) with:

```jsx
describe("LoginPage", () => {
  it("shows the translated login submit button and switch-mode link by default", () => {
    useAuth.mockReturnValue({ ...baseAuth });

    renderLoginPage();

    expect(screen.getByText("Prihlásenie")).toBeInTheDocument();
    expect(screen.getByText("Zaregistrovať sa")).toBeInTheDocument();
    expect(screen.getByText("Zabudnuté heslo?")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("e-mailová adresa")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("heslo")).toBeInTheDocument();
  });

  it("shows the login switch-mode caption when in signup mode", async () => {
    useAuth.mockReturnValue({ ...baseAuth });

    renderLoginPage();
    await userEvent.click(screen.getByText("Zaregistrovať sa"));

    expect(screen.getByText("Registrácia", { exact: false })).toBeInTheDocument();
    expect(screen.getByText("Prihlásiť sa")).toBeInTheDocument();
  });
```

Leave the remaining three tests (`"shows the translated password-reset modal instructions"`, `"shows the translated reset-sent confirmation..."`, `"shows the translated error prefix..."`) and the closing `});` untouched.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test -- LoginPage`
Expected: FAIL — `"Zaregistrovať sa"` and `"Prihlásiť sa"` are not yet in `sk.json`, and `LoginPage.jsx` still renders `t("auth.switchToPrefix")` + the old two-piece caption.

- [ ] **Step 3: Update `src/locales/sk.json`**

Remove the line:
```json
  "auth.switchToPrefix": "Prepnúť na:",
```

Replace it with:
```json
  "auth.switchToLogin": "Prihlásiť sa",
  "auth.switchToSignup": "Zaregistrovať sa",
```

(Keep everything else in the file — including key order — exactly as-is; this only touches that one line.)

- [ ] **Step 4: Replace the full content of `src/locales/en.json`**

```json
{
  "nav.home": "Home",
  "nav.login": "Log in",
  "languageSwitcher.slovak": "Slovenčina",
  "languageSwitcher.english": "English",

  "common.cancel": "Cancel",
  "common.close": "Close",
  "common.errorPrefix": "Error: {{message}}",
  "common.emailPlaceholder": "email address",

  "errorBoundary.message": "Something went wrong.",
  "errorBoundary.reload": "Reload page",

  "footer.version": "ver. {{version}}",

  "item.markDone": "mark list item as done",
  "item.delete": "delete list item",
  "item.addNew": "Add new item to the list",
  "item.pickFromCatalog": "Choose from catalog",
  "item.listEmpty": "The list <1>{{name}}</1> is empty",
  "item.textRequired": "The list item has no text",
  "item.textTooShort": "The list item must be at least 3 characters long",
  "item.duplicate": "This item is already on the list",
  "item.editSubmit": "Edit",
  "item.addSubmit": "Add",

  "list.myLists": "My lists",
  "list.createNew": "Create new list",
  "list.renameTitle": "Rename list",
  "list.share": "Share list",
  "list.delete": "Delete list",
  "list.noLists": "You don't have any lists",
  "list.nameRequired": "The list must have a name",
  "list.nameTooShort": "The list name must be at least 3 characters long",
  "list.duplicateName": "A list named {{name}} already exists",
  "list.notEmpty": "The list \"{{name}}\" is not empty. Delete its items before deleting the list.",

  "listModal.renameSubmit": "Rename list",
  "listModal.createSubmit": "Add list",
  "listModal.renameTitle": "Rename the list",
  "listModal.createTitle": "Create a new list",

  "deleteModal.confirm": "Are you sure you want to delete <1>{{name}}</1>?",
  "deleteModal.delete": "Delete",

  "catalog.categoryTooShort": "The category must be at least 3 characters long",
  "catalog.saveModalPrompt": "Save <1>{{itemText}}</1> to the catalog?",
  "catalog.categoryPlaceholder": "Category",
  "catalog.save": "Save",
  "catalog.skip": "Skip",

  "share.invite": "Invite",
  "share.sharedWith": "Shared with:",
  "share.remove": "Remove",
  "share.userNotFound": "No user found with this email address.",

  "userMenu.logout": "Log out",

  "spinner.loading": "Loading...",

  "home.shoppingListLink": "Shopping list",

  "auth.login": "Log in",
  "auth.signup": "Sign up",
  "auth.accessPrompt": "To access your lists",
  "auth.switchToLogin": "Log in instead",
  "auth.switchToSignup": "Sign up instead",
  "auth.resetInstructions": "Check or enter your login email address:",
  "auth.passwordPlaceholder": "password",
  "auth.createNewPassword": "Create new password",
  "auth.backToLogin": "Back to login",
  "auth.resetLinkSent": "A link to create a new password will be sent to {{email}}.",
  "auth.forgotPassword": "Forgot password?"
}
```

- [ ] **Step 5: Update `src/pages/LoginPage.jsx`**

Replace:
```jsx
  const submitButtonCaption = isSigningUp ? t("auth.signup") : t("auth.login");
  const switchAuthModeCaption = isSigningUp
    ? t("auth.login")
    : t("auth.signup");
```
with:
```jsx
  const submitButtonCaption = isSigningUp ? t("auth.signup") : t("auth.login");
  const switchModeCaption = isSigningUp
    ? t("auth.switchToLogin")
    : t("auth.switchToSignup");
```

Replace:
```jsx
      <Button
        visible
        clicked={() => setIsSigningUp((prev) => !prev)}
        btnType="warning"
      >
        {t("auth.switchToPrefix")} {switchAuthModeCaption}
      </Button>
```
with:
```jsx
      <Button
        visible
        clicked={() => setIsSigningUp((prev) => !prev)}
        btnType="warning"
      >
        {switchModeCaption}
      </Button>
```

- [ ] **Step 6: Run the tests to verify they pass**

Run: `npm test -- LoginPage`
Expected: PASS

- [ ] **Step 7: Write the locale key-parity test**

Create `src/locales/locales.test.js`:

```js
import { describe, expect, it } from "vitest";
import sk from "./sk.json";
import en from "./en.json";

describe("locale resource files", () => {
  it("have the exact same set of keys", () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(sk).sort());
  });
});
```

- [ ] **Step 8: Run the new test to verify it passes**

Run: `npm test -- locales`
Expected: PASS — `en.json` and `sk.json` both have the same 59 keys after Steps 3-4.

- [ ] **Step 9: Run the full test suite**

Run: `npm test`
Expected: PASS, all suites green.

- [ ] **Step 10: Commit**

```bash
git add src/locales/en.json src/locales/sk.json src/locales/locales.test.js src/pages/LoginPage.jsx src/pages/LoginPage.test.jsx
git commit -m "Populate English translations and restructure switch-mode auth keys"
```

---

### Task 2: Sync `<html lang>` dynamically and bump version

**Files:**
- Modify: `src/i18n.js`
- Modify: `src/components/navigation/LanguageSwitcher.test.jsx`
- Modify: `package.json`

**Interfaces:**
- Consumes: `i18next` default export from Task 1's unchanged `src/i18n.js` module shape (`i18next.language`, `i18next.on`).
- Produces: nothing consumed by later tasks — this is the final task in the plan.

- [ ] **Step 1: Extend `LanguageSwitcher.test.jsx` with a failing assertion**

Open `src/components/navigation/LanguageSwitcher.test.jsx`. Update the `afterEach` block to also reset `document.documentElement.lang`:

```jsx
afterEach(() => {
  i18n.changeLanguage("sk");
  document.documentElement.lang = "sk";
  localStorage.clear();
});
```

Then update the `"switches to English and persists the choice"` test to also assert the `<html lang>` sync:

```jsx
  it("switches to English and persists the choice", async () => {
    renderSwitcher();
    await userEvent.click(screen.getByText(/SK/));
    await userEvent.click(screen.getByText("English"));

    expect(i18n.language).toBe("en");
    expect(localStorage.getItem("language")).toBe("en");
    expect(document.documentElement.lang).toBe("en");
  });
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- LanguageSwitcher`
Expected: FAIL — `document.documentElement.lang` is still `"sk"` (from `index.html`'s static attribute); nothing currently updates it on language change.

- [ ] **Step 3: Add the `<html lang>` sync to `src/i18n.js`**

After the existing `i18next.use(initReactI18next).init({...})` call (i.e. at the end of the file, before `export default i18next;`), add:

```js
document.documentElement.lang = i18next.language;
i18next.on("languageChanged", (lng) => {
  document.documentElement.lang = lng;
});
```

The full file now reads:

```js
import i18next from "i18next";
import { initReactI18next } from "react-i18next";
import sk from "./locales/sk.json";
import en from "./locales/en.json";

const STORAGE_KEY = "language";
let storedLanguage = null;
try {
  storedLanguage = localStorage.getItem(STORAGE_KEY);
} catch {
  // storage unavailable (privacy mode, blocked site data, etc.) — fall through to the Slovak default
}

i18next.use(initReactI18next).init({
  lng: storedLanguage === "en" ? "en" : "sk",
  fallbackLng: "sk",
  resources: {
    sk: { translation: sk },
    en: { translation: en },
  },
  interpolation: {
    escapeValue: false,
  },
});

document.documentElement.lang = i18next.language;
i18next.on("languageChanged", (lng) => {
  document.documentElement.lang = lng;
});

export default i18next;
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test -- LanguageSwitcher`
Expected: PASS

- [ ] **Step 5: Run the full test suite**

Run: `npm test`
Expected: PASS, all suites green (this also re-confirms Task 1's `locales.test.js` and `LoginPage.test.jsx` still pass alongside this change).

- [ ] **Step 6: Bump the version**

In `package.json`, change:
```json
  "version": "0.5.0",
```
to:
```json
  "version": "0.6.0",
```

- [ ] **Step 7: Commit**

```bash
git add src/i18n.js src/components/navigation/LanguageSwitcher.test.jsx package.json
git commit -m "Sync html lang attribute with active language; bump version to 0.6.0"
```

---

## After Both Tasks: Manual Smoke Test

Not a task with its own commit — a verification pass before final review:

1. Run `npm run dev:mock`.
2. Log in as `alice@example.com` / `Alice1234`.
3. Open the language switcher, choose English.
4. Confirm every visible string across the home page, list editor, item add/edit forms, share modal, delete-confirmation modal, and catalog-save modal reads in English (no raw key names, no leftover Slovak from a missed key).
5. Confirm the login/signup switch-mode button reads "Sign up instead" / "Log in instead" correctly in both modes, in English.
6. Inspect the DOM (`document.documentElement.lang`) to confirm it reads `"en"` while English is selected, and switch back to Slovak to confirm it reverts to `"sk"`.
7. Kill the dev server.
