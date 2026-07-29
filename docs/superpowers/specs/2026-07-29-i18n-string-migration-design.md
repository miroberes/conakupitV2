# i18n string migration

Date: 2026-07-29

## Context

Sub-project 1 (issue #26) shipped the i18n mechanism (`i18next`/`react-i18next`, `src/i18n.js`, a language switcher) and migrated exactly two strings (the nav bar's "Domov"/"Prihlásiť") as a proof of concept. Every other hardcoded Slovak string in the app — roughly 70 occurrences across 16 files, per a full-repo audit — is still a raw literal. This spec covers migrating all of them to `t()`/`Trans` lookups against `sk.json`. It does **not** cover writing real English translations for the new keys (that's sub-project 3) — see Scope.

## Scope

In scope: every hardcoded user-facing string in the 16 files listed below (full file-by-file mapping in Design).

Out of scope (explicitly deferred):

- **English translations for the new keys.** Only `sk.json` gets new entries in this sub-project; `en.json` stays at its current 4 keys (`nav.home`, `nav.login`, `languageSwitcher.slovak`, `languageSwitcher.english`). `i18next`'s existing `fallbackLng: "sk"` config means any key missing from `en.json` automatically renders its Slovak text — so switching to English after this migration shows the nav bar in English and everything else still in Slovak. That's an intentional, honest interim state, not a bug. Writing real English copy for ~45 new keys is sub-project 3.
- `HomePage.jsx`'s `"Čo nakúpiť"` (line 53) — the app's own brand name used as a clickable title, not a translatable UI sentence. Left hardcoded, same treatment `NavigationItem.jsx`'s `altText` props already get.
- Any change to validation *logic* — only the string literals move; every `if`/error-message-selection branch stays exactly as it is today.

## Design

### Naming convention

Dot-namespaced keys, one namespace per feature area: `common.*` (strings reused verbatim across 2+ files), `nav.*` (existing), `auth.*`, `home.*`, `list.*`, `item.*`, `catalog.*`, `share.*`, `deleteModal.*`, `listModal.*`, `errorBoundary.*`, `footer.*`, `spinner.*`, `userMenu.*`.

### Deduplication

Several strings are exact duplicates across files and get **one shared key**, not one per occurrence:

| Key | Slovak text | Used in |
|---|---|---|
| `common.cancel` | Zrušiť | `ListEditorForm.jsx`, `DeleteModal.jsx`, `ListModal.jsx` |
| `common.close` | Zatvoriť | `CatalogPickerModal.jsx`, `ShareListModal.jsx` |
| `common.errorPrefix` | Chyba: {{message}} | `ListEditorForm.jsx`, `CatalogPickerModal.jsx`, `SaveToCatalogModal.jsx`, `ListEditorPage.jsx`, `LoginPage.jsx` |
| `common.emailPlaceholder` | e-mailová adresa | `ShareListModal.jsx`, `LoginPage.jsx` (×2) |
| `list.share` | Zdieľať zoznam | `ListOfLists.jsx` (IconButton altName), `ShareListModal.jsx` (modal title) |
| `list.createNew` | Vytvoriť nový zoznam | `ListOfLists.jsx` (IconButton altName + empty-state button, same file) |
| `item.pickFromCatalog` | Vybrať z katalógu | `ListOfItems.jsx` (IconButton altName), `CatalogPickerModal.jsx` (modal title) |
| `auth.login` | Prihlásenie | `LoginPage.jsx` (submit caption when logging in, switch-mode caption when signing up), `HomePage.jsx`, `ListEditorPage.jsx` (decorative link) |
| `auth.signup` | Registrácia | `LoginPage.jsx` (submit caption when signing up, switch-mode caption when logging in) |
| `auth.accessPrompt` | Pre prístup k zoznamom | `HomePage.jsx`, `ListEditorPage.jsx` |
| `auth.backToLogin` | Späť na prihlásenie | `LoginPage.jsx` (×2, both branches of the password-reset modal) |
| `list.nameRequired` | Zoznam musí mať názov | `ListEditorPage.jsx` (×2: create + rename handlers) |
| `list.nameTooShort` | Názov zoznamu musí mať aspoň 3 znaky | `ListEditorPage.jsx` (×2) |
| `list.duplicateName` | Zoznam s názvom {{name}} už existuje | `ListEditorPage.jsx` (×2) |
| `item.textRequired` | Položka zoznamu neobsahuje žiadny text | `ListEditorPage.jsx` (×2: edit + create branches) |
| `item.textTooShort` | Položka zoznamu musí mať aspoň 3 znaky | `ListEditorPage.jsx` (×2) |
| `item.duplicate` | Táto položka sa už v zozname nachádza | `ListEditorPage.jsx` (×3: form submit, picker, autocomplete) |

Every other string below gets its own single-use key.

### Interpolation: two mechanisms, not one

Plain `t(key, { var })` with `{{var}}` placeholders handles most interpolated strings (e.g. `list.duplicateName`, `footer.version`, `auth.resetLinkSent`, `list.notEmpty`).

**Three spots bold-wrap an interpolated value inside a sentence** — `DeleteModal.jsx:34`, `SaveToCatalogModal.jsx:86`, and `ListOfItems.jsx`'s empty-state message (currently split across two JSX text nodes around a `<strong>`). Plain `t()` can't preserve the `<strong>` on just the interpolated word — this needs `react-i18next`'s `Trans` component instead, e.g. for `DeleteModal.jsx`:

```jsx
import { Trans, useTranslation } from "react-i18next";
// ...
<Trans i18nKey="deleteModal.confirm" values={{ name: caption }}>
  Naozaj chcete zmazať <strong>{{ name: caption }}</strong>?
</Trans>
```

with `sk.json` holding `"deleteModal.confirm": "Naozaj chcete zmazať <0>{{name}}</0>?"` — the `<0>` refers to the first (and only) *element* child inside `Trans` (`<strong>`); text nodes don't count toward the index. The same pattern applies to `catalog.saveModalPrompt` (`SaveToCatalogModal.jsx`) and `item.listEmpty` (`ListOfItems.jsx`).

**Implementer note:** `Trans` index numbering is a common source of subtle bugs and isn't something to get right from memory alone — each of these three call sites has its own test (see Testing) asserting the rendered DOM actually contains a `<strong>` element with the expected text in the expected position. Treat that test as the source of truth: if the bold text doesn't render correctly, the index is wrong, fix it and re-run, don't assume the documented convention was applied correctly on the first try.

### Class component exception: `ErrorBoundary.jsx`

`ErrorBoundary` is a class component (`extends React.Component`), so it cannot use the `useTranslation()` hook. It needs `react-i18next`'s `withTranslation()` higher-order component instead, which injects `t` as a prop:

```jsx
import { withTranslation } from "react-i18next";
// ...
class ErrorBoundary extends React.Component {
  // ...
  render() {
    const { hasError } = this.state;
    const { children, t } = this.props;
    if (hasError) {
      return (
        <ThemeProvider theme={theme}>
          <ErrorWrapper>
            <p>{t("errorBoundary.message")}</p>
            <Button visible btnType="plain" clicked={() => window.location.reload()}>
              {t("errorBoundary.reload")}
            </Button>
          </ErrorWrapper>
        </ThemeProvider>
      );
    }
    return children;
  }
}

ErrorBoundary.propTypes = {
  children: PropTypes.node.isRequired,
  t: PropTypes.func.isRequired,
};

export default withTranslation()(ErrorBoundary);
```

This is the only file in the app using this pattern — every other component is a function component using `useTranslation()`.

### Complete file-by-file mapping

**`src/components/ErrorBoundary.jsx`** (class component — see above)
- `errorBoundary.message` = "Niečo sa pokazilo."
- `errorBoundary.reload` = "Obnoviť stránku"

**`src/components/layout/Footer.jsx`**
- `footer.version` = "ver. {{version}}" — `t("footer.version", { version: import.meta.env.VITE_APP_VERSION || "" })`

**`src/components/lists/ListRow.jsx`**
- `item.markDone` = "mark list item as done" (IconButton altName — already English, migrate anyway for consistency)
- `item.delete` = "delete list item" (IconButton altName)

**`src/components/lists/ListOfItems.jsx`**
- `item.addNew` = "Pridať novú položku do zoznamu"
- `item.pickFromCatalog` = "Vybrať z katalógu" (shared, see Deduplication)
- `item.listEmpty` = "Zoznam <0>{{name}}</0> je prázdny" (Trans, see above) — replaces the current three-part JSX (`` {`Zoznam `} ``, `<strong>{currentListName}</strong>`, `` {` je prázdny `} ``)

**`src/components/lists/ListOfLists.jsx`**
- `list.myLists` = "Moje zoznamy"
- `list.createNew` = "Vytvoriť nový zoznam" (shared, both the IconButton altName and the empty-state button in this same file)
- `list.renameTitle` = "Upraviť názov zoznamu"
- `list.share` = "Zdieľať zoznam" (shared, see Deduplication)
- `list.delete` = "Zmazať zoznam"
- `list.noLists` = "Nemáte žiadne zoznamy"

**`src/components/modals/CatalogPickerModal.jsx`**
- `item.pickFromCatalog` = shared (modal title, reuses the key from `ListOfItems.jsx`)
- `common.errorPrefix` = shared
- `common.close` = shared

**`src/components/modals/DeleteModal.jsx`**
- `deleteModal.confirm` = "Naozaj chcete zmazať <0>{{name}}</0>?" (Trans, see above)
- `deleteModal.delete` = "Zmazať" (the confirm button — distinct from `list.delete`'s "Zmazať zoznam", this is just the bare verb)
- `common.cancel` = shared

**`src/components/modals/ListModal.jsx`**
- `listModal.renameSubmit` = "Zmeniť názov zoznamu"
- `listModal.createSubmit` = "Pridať zoznam"
- `listModal.renameTitle` = "Zmeňte názov zoznamu"
- `listModal.createTitle` = "Vytvorte nový zoznam"
- `common.cancel` = shared

**`src/components/modals/SaveToCatalogModal.jsx`**
- `catalog.categoryTooShort` = "Kategória musí mať aspoň 3 znaky" (already exists as a raw string from the minimum-name-length feature — just move it behind `t()`, no behavior change)
- `catalog.saveModalPrompt` = "Uložiť <0>{{itemText}}</0> do katalógu?" (Trans, see above)
- `catalog.categoryPlaceholder` = "Kategória"
- `common.errorPrefix` = shared (this file already combines `catalogError || localError` into one `common.errorPrefix` call)
- `catalog.save` = "Uložiť"
- `catalog.skip` = "Preskočiť"

**`src/components/modals/ShareListModal.jsx`**
- `list.share` = shared (modal title, reuses the key from `ListOfLists.jsx`)
- `common.emailPlaceholder` = shared
- `share.invite` = "Pozvať"
- `share.sharedWith` = "Zdieľané s:"
- `share.remove` = "Odobrať"
- `common.close` = shared

**`src/components/navigation/UserMenu.jsx`**
- `userMenu.logout` = "Odhlásiť" (shared between the `alt` text and the link text in this same file)

**`src/components/ui/Spinner.jsx`**
- `spinner.loading` = "Loading..." (already English, migrate anyway for consistency)

**`src/components/ListEditorForm/ListEditorForm.jsx`**
- `common.errorPrefix` = shared
- `common.cancel` = shared

**`src/contexts/ListsContext.jsx`**
- `list.notEmpty` = "Zoznam \"{{name}}\" nie je prázdny. Pred zmazaním zoznamu vymažte položky." — plain `t()` interpolation (no bold-wrapping here, unlike the similar-looking `ListOfItems.jsx` case)
- `share.userNotFound` = "Používateľ s týmto e-mailom neexistuje."

(`ListsContext.jsx`'s `ListsProvider` is a function component, so `useTranslation()` works directly inside it, same as everywhere else.)

**`src/pages/HomePage.jsx`**
- `home.shoppingListLink` = "Nákupný zoznam"
- `auth.login` = shared (reuses the key from `LoginPage.jsx`)
- `auth.accessPrompt` = "Pre prístup k zoznamom" (shared, see Deduplication)
- `"Čo nakúpiť"` stays hardcoded (see Scope)

**`src/pages/LoginPage.jsx`**
- `auth.login` / `auth.signup` = "Prihlásenie" / "Registrácia" — both `submitButtonCaption` and `switchAuthModeCaption` become `isSigningUp ? t("auth.signup") : t("auth.login")` and its inverse, reusing the same two keys rather than four
- `auth.switchToPrefix` = "Prepnúť na:" — rendered as `{t("auth.switchToPrefix")} {switchAuthModeCaption}`
- `common.errorPrefix` = shared
- `auth.resetInstructions` = "Skontrolujte alebo vypíšte prihlasovaciu e-mailovú adresu:"
- `common.emailPlaceholder` = shared (×2 in this file)
- `auth.passwordPlaceholder` = "heslo"
- `auth.createNewPassword` = "Vytvoriť nové heslo"
- `auth.backToLogin` = shared (×2 in this file)
- `auth.resetLinkSent` = "Na e-mail {{email}} bude zaslaný odkaz na vytvorenie nového hesla." — plain `t()` interpolation
- `auth.forgotPassword` = "Zabudnuté heslo?"

**`src/pages/ListEditorPage.jsx`** (the largest single file — 17 occurrences collapsing to far fewer unique keys via the Deduplication table above)
- `auth.accessPrompt` = shared (plain text here, not a link — same key as `HomePage.jsx`)
- `auth.login` = shared — rendered as `` {`>> ${t("auth.login")} << `} `` (the decorative `>>`/`<<` markers stay as literal JS template-literal text around the translated word, not part of the translation itself)
- `item.textRequired`, `item.textTooShort`, `item.duplicate` = shared (each used 2-3× within this file, per Deduplication)
- `list.nameRequired`, `list.nameTooShort`, `list.duplicateName` = shared (each used 2× within this file)
- `item.editSubmit` = "Upraviť" / `item.addSubmit` = "Pridať" (the `submitButtonCaption` ternary)
- `common.errorPrefix` = shared

### Testing

Every touched file gets (or has extended) a test asserting its migrated strings render correctly in Slovak — matching the pattern already established for `NavigationItems.jsx` in sub-project 1. Files that already have a test file get it extended: `ListOfLists.test.jsx`, `SaveToCatalogModal.test.jsx`, `CatalogPickerModal.test.jsx`, `ListEditorForm.test.jsx`, `ListEditorPage.test.jsx` (currently only tests its exported pure helpers — this sub-project adds actual page-render assertions for the first time, which will need the same context-mocking approach `ListOfLists.test.jsx`/`NavigationItems.test.jsx` already use). Files with no test file yet get a new minimal one: `ErrorBoundary.jsx`, `Footer.jsx`, `Spinner.jsx`, `ListRow.jsx`, `UserMenu.jsx`, `ShareListModal.jsx`, `DeleteModal.jsx`, `ListModal.jsx`, `LoginPage.jsx`, `HomePage.jsx`.

For the three `Trans`-based strings specifically, the covering test must assert the interpolated value actually renders inside a `<strong>` element (e.g. via `screen.getByText(name).closest("strong")` or an equivalent DOM-structure check) — not just that the text appears somewhere on the page — since that's the one thing a naive `t()`-only test wouldn't catch if the `Trans` index were wrong.

No English-rendering tests are added in this sub-project (mirrors the scope boundary above — there's nothing new to translate into English yet beyond what sub-project 1 already tested).
