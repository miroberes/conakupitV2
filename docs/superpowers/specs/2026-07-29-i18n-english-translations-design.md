# i18n English translations

Date: 2026-07-29

## Context

Sub-project 1 (issue #26) built the i18n mechanism; sub-project 2 migrated every hardcoded Slovak string in the app to `t()`/`Trans` lookups, but populated only `sk.json` — `en.json` was deliberately left at its original 4 keys, with missing English keys silently falling back to Slovak via `fallbackLng: "sk"`. This spec is the third and final sub-project: writing real English content for every key, plus two small related fixes the final review of sub-project 2 flagged as worth doing once real English content exists.

## Scope

In scope:

- Populating `src/locales/en.json` with an English translation for every key currently in `sk.json`.
- Restructuring `auth.switchToPrefix` (currently "Prepnúť na:" + a separately-translated word, e.g. "Switch to: Login" in English — awkward word order/capitalization) into two full-sentence keys, `auth.switchToLogin`/`auth.switchToSignup`, in both locale files. `LoginPage.jsx` changes accordingly.
- Making `index.html`'s `<html lang>` attribute track the selected language dynamically, via `src/i18n.js`.

Out of scope (explicitly deferred, filed as issue #30):

- Fixing error messages being translated at set-time instead of render-time (switching language mid-error leaves the old language showing until the next validation trigger). This needs a real architecture change (storing translation keys in state instead of translated strings, translating at render time) across five files — a separate future pass, not a content task.

## Design

### Full English translation set

`src/locales/en.json`'s final content (the 4 existing keys — `nav.home`, `nav.login`, `languageSwitcher.slovak`, `languageSwitcher.english` — are already correct and unchanged):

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

Notes:
- `item.markDone`/`item.delete`/`spinner.loading` are already English in `sk.json` (a pre-existing quirk flagged in an earlier review) — their English values are identical, which is correct, not a bug.
- The two `Trans`-based keys shared with `sk.json` (`item.listEmpty`, `deleteModal.confirm`, `catalog.saveModalPrompt`) keep the exact same `<1>...</1>` tag position — only the surrounding sentence text changes; the tag numbering is a structural property of the JSX `Trans` children, not the translation.
- `auth.switchToPrefix` is removed entirely (from both locale files) in favor of the two new keys below.

### `sk.json` changes: replacing `auth.switchToPrefix`

Remove:
```json
"auth.switchToPrefix": "Prepnúť na:",
```

Add:
```json
"auth.switchToLogin": "Prihlásiť sa",
"auth.switchToSignup": "Zaregistrovať sa",
```

### `LoginPage.jsx` changes

Currently:
```jsx
const submitButtonCaption = isSigningUp ? t("auth.signup") : t("auth.login");
const switchAuthModeCaption = isSigningUp ? t("auth.login") : t("auth.signup");
```
and, in the render:
```jsx
      <Button
        visible
        clicked={() => setIsSigningUp((prev) => !prev)}
        btnType="warning"
      >
        {t("auth.switchToPrefix")} {switchAuthModeCaption}
      </Button>
```

New:
```jsx
const submitButtonCaption = isSigningUp ? t("auth.signup") : t("auth.login");
const switchModeCaption = isSigningUp
  ? t("auth.switchToLogin")
  : t("auth.switchToSignup");
```
and:
```jsx
      <Button
        visible
        clicked={() => setIsSigningUp((prev) => !prev)}
        btnType="warning"
      >
        {switchModeCaption}
      </Button>
```

`submitButtonCaption` (the form's own submit button, still "Prihlásenie"/"Registrácia" via `auth.login`/`auth.signup`) is unaffected — only the "switch mode" button below the form changes, from a two-piece "prefix + word" construction to one complete, independently-translatable sentence per mode.

### `src/i18n.js` changes: dynamic `<html lang>`

After the existing `i18next.use(initReactI18next).init({...})` call, add:

```js
document.documentElement.lang = i18next.language;
i18next.on("languageChanged", (lng) => {
  document.documentElement.lang = lng;
});
```

This sets the initial value to match whatever language `i18next` resolved at init (stored preference or the Slovak default), then keeps it in sync on every future language change — covering both the immediate case and the `LanguageSwitcher`-driven case.

### Testing

- `src/pages/LoginPage.test.jsx` already exists with tests covering the login/signup toggle — extend it with a test asserting the switch-mode button shows the new key's text (`"Prihlásiť sa"` when in signup mode, or the equivalent for the default login mode) instead of the old prefix+word construction.
- `src/components/navigation/LanguageSwitcher.test.jsx` already exists — extend it with a test asserting `document.documentElement.lang` updates to `"en"` after switching, and back to `"sk"` after switching back (the existing `afterEach` already resets `i18n.language`; extend it to also reset `document.documentElement.lang` back to `"sk"` so this doesn't leak into other test files).
- No dedicated test for `en.json`'s content itself — a resource file has no logic to unit test. Manual smoke test in mock mode, switching to English and walking through every screen, is the actual verification that the translations read correctly and no key is missing (a missing key would fall back to Slovak, not show a raw key name, so this needs an eyeball check, not just an automated key-presence check — though a quick automated check that `en.json` and `sk.json` have exactly the same key set is cheap and worth adding as a guard).
- Add a small test — `src/locales/locales.test.js` (new) — asserting `Object.keys(sk).sort()` equals `Object.keys(en).sort()`, so a future key added to one file without the other is caught immediately by the test suite rather than relying on manual review each time.
