# Internationalization (i18n) infrastructure

Date: 2026-07-29

## Context

The app currently has zero internationalization capability — every UI string is a hardcoded Slovak literal spread across at least 11 component files (`ListEditorPage.jsx`, `LoginPage.jsx`, `ListModal.jsx`, `NavigationItems.jsx`, `SaveToCatalogModal.jsx`, `Layout.jsx`, `UserMenu.jsx`, `ListOfItems.jsx`, `ListOfLists.jsx`, `ListsContext.jsx`, `Spinner.jsx`, and likely more not caught by a rough grep), and `index.html` has a fixed `lang="sk"`. Filed as issue #26.

That issue is too large for a single spec — it covers both building the i18n mechanism and migrating every hardcoded string to use it. This spec covers only the first, independent piece: **the infrastructure**. A user picking a language and seeing at least some UI text respond is the deliverable; migrating the rest of the app's strings is explicitly a separate, later sub-project.

## Scope

In scope:

- Adding `react-i18next`/`i18next` as dependencies and initializing them.
- Slovak and English resource files, each covering just the nav bar's existing captions ("Domov", "Prihlásiť") plus the language switcher's own UI text — enough to prove the mechanism works, not a full migration.
- A language switcher UI: a new standalone icon in the nav bar (`NavigationItems.jsx`), visible whether the user is logged in or out, working on both the desktop header and the mobile side menu (both already render `NavigationItems.jsx`, so one insertion point covers both).
- Persisting the user's chosen language in `localStorage`, read back on next load.
- Slovak as the always-on default until the user manually switches — no browser/OS language auto-detection.

Out of scope (explicitly deferred to a later sub-project):

- Migrating the other 10+ files' hardcoded strings into the translation resources.
- Auto-detecting the visitor's browser language (the `i18next-browser-languagedetector` plugin is not added).
- Updating `index.html`'s `lang` attribute dynamically to match the chosen language (a small follow-up once the main migration is done — not meaningful with only two strings translated).
- Any language beyond Slovak and English.

## Design

### Library

`i18next` + `react-i18next`, not a hand-rolled Context. Slovak has genuinely complex plural rules (three categories: "1 položka" / "2-4 položky" / "5+ položiek"), which a hand-rolled solution would get subtly wrong; `i18next` handles this via its built-in CLDR plural rules. The `i18next-browser-languagedetector` companion plugin is deliberately not added, since auto-detection is out of scope — persistence is one `localStorage` key we read/write ourselves.

### File structure

```
src/i18n.js                                          ← new
src/locales/sk.json                                  ← new
src/locales/en.json                                  ← new
src/components/navigation/LanguageSwitcher.jsx       ← new
src/components/navigation/LanguageSwitcher.test.jsx  ← new
src/components/navigation/NavigationItems.jsx        ← modified
src/main.jsx                                         ← modified
```

`src/i18n.js` is a dedicated setup module with no React in it, mirroring the role `src/firebase.js` already plays for Firebase initialization: it configures and initializes the shared `i18next` instance, and every component that needs translated text imports `useTranslation` from `react-i18next` and calls it — there is no new custom Context, no new Provider component to wrap in `main.jsx` beyond importing `./i18n` once for its initialization side effect (react-i18next's `useTranslation()` works off the module-level `i18next` singleton once `.init()` has run; no `I18nextProvider` wrapper is needed since this app only ever has one i18next instance).

`src/i18n.js`:

```js
import i18next from "i18next";
import { initReactI18next } from "react-i18next";
import sk from "./locales/sk.json";
import en from "./locales/en.json";

const STORAGE_KEY = "language";
const storedLanguage = localStorage.getItem(STORAGE_KEY);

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

export default i18next;
```

`src/locales/sk.json` and `src/locales/en.json` each hold a flat key-value map for exactly the strings this phase migrates:

```json
{
  "nav.home": "Domov",
  "nav.login": "Prihlásiť",
  "languageSwitcher.slovak": "Slovenčina",
  "languageSwitcher.english": "English"
}
```

(English resource: same keys, English values — `"nav.home": "Home"`, `"nav.login": "Log in"`, etc.)

### `NavigationItems.jsx` changes

`NavigationItems.jsx` currently reads (relevant excerpt):

```jsx
<NavigationItem
  clicked={close}
  link="/"
  icon={logo}
  altText="Čo nakúpiť - Domov"
  caption="Domov"
/>
```

and

```jsx
<NavigationItem
  clicked={close}
  link="/login"
  icon={loginIcon}
  altText="Čo nakúpiť - Prihlásiť"
  caption="Prihlásiť"
/>
```

Both `caption` props switch to `t("nav.home")` / `t("nav.login")` via a `const { t } = useTranslation();` added to the component (the `altText` props — which embed the app's own name, not a translatable phrase — are left as-is; only `caption` changes). A new `<LanguageSwitcher />` is added as an always-rendered sibling inside `NavigationItemsUl`, outside both the `!isAuthenticated`/`isAuthenticated` branches, so it shows up regardless of login state.

### `LanguageSwitcher.jsx`

Mirrors `UserMenu.jsx`'s existing click-to-open dropdown pattern exactly (same `useState`/`useRef`/click-outside-closes structure as `UserMenu.jsx:61-96`), rather than introducing a new interaction model: a globe icon toggles a small dropdown open/closed on click, showing two options ("Slovenčina" / "English"). Clicking an option calls `i18n.changeLanguage(lang)`, writes the same value to `localStorage.setItem("language", lang)`, and closes the dropdown — matching how `UserMenu`'s `Odhlásiť` link closes its own dropdown on click.

### Testing

New `LanguageSwitcher.test.jsx`:
- Renders the switcher and confirms both language options are present.
- Clicking the English option calls `i18n.changeLanguage("en")` and writes `"en"` to `localStorage`.
- A fresh render with `localStorage` pre-set to `"en"` starts in English (verifies `src/i18n.js`'s stored-value read-back, exercised by asserting `i18n.language === "en"` after re-importing/re-initializing in that test's setup — matching how `firebase.test.js` resets modules between cases via `vi.resetModules()`).

Manual smoke test: `npm run dev:mock`, click the new nav-bar icon, confirm "Domov"/"Prihlásiť" switch to "Home"/"Log in" and back, and confirm the choice survives a full page reload (persisted via `localStorage`).
