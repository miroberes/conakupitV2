# i18n Infrastructure Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the internationalization mechanism (library, resource files, persistence, a language switcher) so the app can switch between Slovak and English, proven by translating the nav bar's existing captions — not by migrating the rest of the app's strings (that's a separate, later sub-project, per issue #26).

**Architecture:** `i18next`/`react-i18next` initialized once in a new `src/i18n.js` module (mirroring `src/firebase.js`'s role as a dedicated non-component setup file), imported once in `main.jsx` for its side effect. No new React Context — every component that needs translated text imports `useTranslation` from `react-i18next` directly, same as `useAuth()`/`useLists()` are imported today, just library-provided instead of hand-rolled. A new `LanguageSwitcher.jsx` component, mirroring `UserMenu.jsx`'s existing click-to-open dropdown pattern, is added as an always-rendered item in `NavigationItems.jsx` (covering both the desktop header and the mobile side menu, since both already render `NavigationItems.jsx`).

**Tech Stack:** React, `i18next` + `react-i18next` (new dependencies), Vitest + RTL, `react-router-dom`'s `MemoryRouter` for the one new test that needs routing context.

## Global Constraints

- Default language is always Slovak (`"sk"`) until the user explicitly switches — no browser/OS language auto-detection, no `i18next-browser-languagedetector` dependency.
- The user's chosen language persists in `localStorage` under the key `"language"`, read back on the next load.
- Only the nav bar's existing captions ("Domov", "Prihlásiť") get translated in this phase — no other file's hardcoded strings are touched. That migration is explicitly out of scope here.
- Every feature must ship with real automated test coverage of the new behavior.
- `npm run lint`, `npm run build`, and `npm run test` must all pass at the end.
- This PR must include a version bump in `package.json` (project policy: every PR bumps the version).

---

### Task 1: Install and initialize i18next

**Files:**

- Modify: `package.json` (via `npm install`, not hand-edited)
- Create: `src/i18n.js`
- Create: `src/locales/sk.json`
- Create: `src/locales/en.json`
- Modify: `src/main.jsx`

**Interfaces:**

- Produces: a default-exported, initialized `i18next` instance from `src/i18n.js`, ready for any component to consume via `react-i18next`'s `useTranslation()`. Used directly by Task 2 and Task 3.

No dedicated test file for this task — `src/i18n.js` has no component to render and no branching logic of its own beyond a single `localStorage` read at module load, which Task 3's `LanguageSwitcher.test.jsx` exercises directly (per the design spec's own testing section). This task is verified via the full suite/lint/build in Step 5, and behaviorally via Tasks 2-3's tests once something actually consumes the translations.

- [ ] **Step 1: Install the dependencies**

Run: `npm install i18next react-i18next`

This adds both packages to `package.json`'s `dependencies` (let `npm` resolve and pin the versions — do not hand-type version numbers into `package.json`).

- [ ] **Step 2: Create the locale resource files**

Create `src/locales/sk.json`:

```json
{
  "nav.home": "Domov",
  "nav.login": "Prihlásiť",
  "languageSwitcher.slovak": "Slovenčina",
  "languageSwitcher.english": "English"
}
```

Create `src/locales/en.json`:

```json
{
  "nav.home": "Home",
  "nav.login": "Log in",
  "languageSwitcher.slovak": "Slovenčina",
  "languageSwitcher.english": "English"
}
```

(The language names themselves — "Slovenčina"/"English" — are the same in both files: a language's own name is conventionally shown in that language, not translated, which is why both resource files have identical values for these two keys.)

- [ ] **Step 3: Create `src/i18n.js`**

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

- [ ] **Step 4: Import it once in `main.jsx`**

In `src/main.jsx`, change:

```jsx
import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { AuthProvider } from "./contexts/AuthContext";
```

to:

```jsx
import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import "./i18n";
import { AuthProvider } from "./contexts/AuthContext";
```

- [ ] **Step 5: Run the full test suite, lint, and build**

Run: `npm run test && npm run lint && npm run build`
Expected: all existing tests still PASS (these are new files, nothing consumes them yet), lint reports no new errors, build succeeds.

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json src/i18n.js src/locales/sk.json src/locales/en.json src/main.jsx
git commit -m "Add i18next/react-i18next and initialize with sk/en resources"
```

---

### Task 2: Translate the nav bar captions

**Files:**

- Modify: `src/components/navigation/NavigationItems.jsx`
- Test: `src/components/navigation/NavigationItems.test.jsx` (new)

**Interfaces:**

- Consumes: `useTranslation()` from `react-i18next` (Task 1); the initialized `i18next` instance from `src/i18n.js`, imported for its side effect in the test file (mirrors how `main.jsx` imports it — the test needs the instance initialized too, since nothing else in a test run imports `main.jsx`).
- No change to `NavigationItems`'s props (`isAuthenticated`, `close`).

- [ ] **Step 1: Write the failing test**

Create `src/components/navigation/NavigationItems.test.jsx`:

```jsx
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../../i18n";
import theme from "../../theme";
import NavigationItems from "./NavigationItems";

vi.mock("../../contexts/AuthContext", () => ({
  useAuth: () => ({ user: null }),
}));

function renderNavigationItems(isAuthenticated) {
  return render(
    <MemoryRouter>
      <ThemeProvider theme={theme}>
        <NavigationItems isAuthenticated={isAuthenticated} close={() => {}} />
      </ThemeProvider>
    </MemoryRouter>,
  );
}

describe("NavigationItems captions", () => {
  it("shows the Slovak Domov caption when logged out", () => {
    renderNavigationItems(false);
    expect(screen.getByText("Domov")).toBeInTheDocument();
  });

  it("shows the Slovak Prihlásiť caption when logged out", () => {
    renderNavigationItems(false);
    expect(screen.getByText("Prihlásiť")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run src/components/navigation/NavigationItems.test.jsx`
Expected: FAIL — the captions are currently the hardcoded strings `"Domov"`/`"Prihlásiť"` already, so this specific test would actually PASS as-is before the change. This is the one exception in this plan to "write a failing test first": the visible Slovak text doesn't change (the `sk.json` values are identical to today's hardcoded strings by design), so there is no RED phase to observe here — the test's purpose is to lock in that translated rendering still produces the same visible Slovak text, guarding against a future regression (e.g. someone renaming a translation key without updating the resource file). Skip to Step 3 and confirm GREEN in Step 4 instead.

- [ ] **Step 3: Wire `useTranslation` into `NavigationItems.jsx`**

Change:

```jsx
import React from "react";
import styled from "styled-components";
import logo from "../../assets/logo.png";
import loginIcon from "../../assets/loginIcon.png";
import NavigationItem from "./NavigationItem";
import UserMenu from "./UserMenu";
import { useAuth } from "../../contexts/AuthContext";
```

to:

```jsx
import React from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import logo from "../../assets/logo.png";
import loginIcon from "../../assets/loginIcon.png";
import NavigationItem from "./NavigationItem";
import UserMenu from "./UserMenu";
import { useAuth } from "../../contexts/AuthContext";
```

and change:

```jsx
function NavigationItems({ isAuthenticated, close }) {
  const { user } = useAuth();
  return (
    <NavigationItemsUl>
      {!isAuthenticated && (
        <NavigationItem
          clicked={close}
          link="/"
          icon={logo}
          altText="Čo nakúpiť - Domov"
          caption="Domov"
        />
      )}
      {isAuthenticated && user ? (
        <UserMenu user={user} close={close} />
      ) : (
        <NavigationItem
          clicked={close}
          link="/login"
          icon={loginIcon}
          altText="Čo nakúpiť - Prihlásiť"
          caption="Prihlásiť"
        />
      )}
    </NavigationItemsUl>
  );
}
```

to:

```jsx
function NavigationItems({ isAuthenticated, close }) {
  const { user } = useAuth();
  const { t } = useTranslation();
  return (
    <NavigationItemsUl>
      {!isAuthenticated && (
        <NavigationItem
          clicked={close}
          link="/"
          icon={logo}
          altText="Čo nakúpiť - Domov"
          caption={t("nav.home")}
        />
      )}
      {isAuthenticated && user ? (
        <UserMenu user={user} close={close} />
      ) : (
        <NavigationItem
          clicked={close}
          link="/login"
          icon={loginIcon}
          altText="Čo nakúpiť - Prihlásiť"
          caption={t("nav.login")}
        />
      )}
    </NavigationItemsUl>
  );
}
```

(`altText` stays hardcoded — it embeds the app's own name, "Čo nakúpiť", not a translatable UI phrase; only `caption` changes.)

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run src/components/navigation/NavigationItems.test.jsx`
Expected: PASS (2 tests).

- [ ] **Step 5: Run the full test suite, lint, and build**

Run: `npm run test && npm run lint && npm run build`
Expected: all tests PASS, lint reports no new errors, build succeeds.

- [ ] **Step 6: Commit**

```bash
git add src/components/navigation/NavigationItems.jsx src/components/navigation/NavigationItems.test.jsx
git commit -m "Translate nav bar captions via react-i18next"
```

---

### Task 3: `LanguageSwitcher` component

**Files:**

- Create: `src/components/navigation/LanguageSwitcher.jsx`
- Test: `src/components/navigation/LanguageSwitcher.test.jsx`
- Modify: `src/components/navigation/NavigationItems.jsx`

**Interfaces:**

- Consumes: `useTranslation()` from `react-i18next` (Task 1) — both its `t` function and its `i18n` instance (`const { t, i18n } = useTranslation();`).
- Produces: a component `NavigationItems.jsx` renders unconditionally (regardless of `isAuthenticated`).
- No image icon asset exists for a globe/language icon in `src/assets/` today, and creating a new binary image is out of scope for this plan — the toggle uses a plain text label (a globe emoji plus the current language code, e.g. "🌐 SK") instead of an `<img>`, unlike every other nav icon in this app. This is a deliberate, asset-availability-driven exception, not a new general convention.

- [ ] **Step 1: Write the failing tests**

Create `src/components/navigation/LanguageSwitcher.test.jsx`:

```jsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { afterEach, describe, expect, it, vi } from "vitest";
import i18n from "../../i18n";
import theme from "../../theme";
import LanguageSwitcher from "./LanguageSwitcher";

function renderSwitcher() {
  return render(
    <ThemeProvider theme={theme}>
      <ul>
        <LanguageSwitcher />
      </ul>
    </ThemeProvider>,
  );
}

afterEach(() => {
  i18n.changeLanguage("sk");
  localStorage.clear();
});

describe("LanguageSwitcher", () => {
  it("shows both language options when opened", async () => {
    renderSwitcher();
    await userEvent.click(screen.getByText(/SK/));

    expect(screen.getByText("Slovenčina")).toBeInTheDocument();
    expect(screen.getByText("English")).toBeInTheDocument();
  });

  it("switches to English and persists the choice", async () => {
    renderSwitcher();
    await userEvent.click(screen.getByText(/SK/));
    await userEvent.click(screen.getByText("English"));

    expect(i18n.language).toBe("en");
    expect(localStorage.getItem("language")).toBe("en");
  });
});

describe("LanguageSwitcher stored-language read-back", () => {
  it("initializes in English when localStorage already has it stored", async () => {
    localStorage.setItem("language", "en");
    vi.resetModules();
    const { default: freshI18n } = await import("../../i18n");

    expect(freshI18n.language).toBe("en");
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/components/navigation/LanguageSwitcher.test.jsx`
Expected: FAIL — `./LanguageSwitcher` doesn't exist yet.

- [ ] **Step 3: Create `src/components/navigation/LanguageSwitcher.jsx`**

```jsx
import React, { useEffect, useRef, useState } from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";

const LanguageSwitcherLi = styled.li`
  position: relative;

  figure {
    display: grid;
    margin: 0;
    cursor: pointer;
    padding-top: 10px;
  }

  figcaption {
    align-self: center;
    justify-self: center;
    color: ${(props) => props.theme.mainGray};
  }
`;

const Dropdown = styled.div`
  position: absolute;
  right: 0;
  top: 100%;
  background: white;
  border: 1px solid ${(props) => props.theme.thinGray};
  white-space: nowrap;
  z-index: 100;

  button {
    display: block;
    width: 100%;
    text-align: left;
    padding: 8px 12px;
    background: none;
    border: none;
    cursor: pointer;
    font: inherit;
    color: ${(props) => props.theme.mainGray};

    &:hover {
      color: ${(props) => props.theme.mainDark};
    }
  }
`;

const STORAGE_KEY = "language";

function LanguageSwitcher() {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () =>
      document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const changeLanguage = (lang) => {
    i18n.changeLanguage(lang);
    localStorage.setItem(STORAGE_KEY, lang);
    setOpen(false);
  };

  return (
    <LanguageSwitcherLi ref={ref}>
      <figure onClick={() => setOpen((prev) => !prev)}>
        <figcaption>🌐 {i18n.language.toUpperCase()}</figcaption>
      </figure>
      {open && (
        <Dropdown>
          <button type="button" onClick={() => changeLanguage("sk")}>
            {t("languageSwitcher.slovak")}
          </button>
          <button type="button" onClick={() => changeLanguage("en")}>
            {t("languageSwitcher.english")}
          </button>
        </Dropdown>
      )}
    </LanguageSwitcherLi>
  );
}

export default LanguageSwitcher;
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/components/navigation/LanguageSwitcher.test.jsx`
Expected: PASS (3 tests).

- [ ] **Step 5: Render it unconditionally in `NavigationItems.jsx`**

Add the import:

```jsx
import LanguageSwitcher from "./LanguageSwitcher";
```

and render it as an always-present sibling inside `NavigationItemsUl`, outside both conditional branches:

```jsx
    <NavigationItemsUl>
      {!isAuthenticated && (
        <NavigationItem
          clicked={close}
          link="/"
          icon={logo}
          altText="Čo nakúpiť - Domov"
          caption={t("nav.home")}
        />
      )}
      <LanguageSwitcher />
      {isAuthenticated && user ? (
        <UserMenu user={user} close={close} />
      ) : (
        <NavigationItem
          clicked={close}
          link="/login"
          icon={loginIcon}
          altText="Čo nakúpiť - Prihlásiť"
          caption={t("nav.login")}
        />
      )}
    </NavigationItemsUl>
```

- [ ] **Step 6: Run the full test suite, lint, and build**

Run: `npm run test && npm run lint && npm run build`
Expected: all tests PASS, lint reports no new errors, build succeeds. (`NavigationItems.test.jsx` from Task 2 will now also render `LanguageSwitcher` as part of `NavigationItems` — confirm its existing assertions still pass unaffected, since they only ever asserted the `Domov`/`Prihlásiť` text existed, not that nothing else was on the page.)

- [ ] **Step 7: Commit**

```bash
git add src/components/navigation/LanguageSwitcher.jsx src/components/navigation/LanguageSwitcher.test.jsx src/components/navigation/NavigationItems.jsx
git commit -m "Add LanguageSwitcher to the nav bar"
```

---

### Task 4: Manual smoke test and version bump

**Files:**

- Modify: `package.json`

**Interfaces:**

- None — this task closes out the feature.

- [ ] **Step 1: Manual smoke test in mock mode**

Run `npm run dev:mock` (no `.env` needed). In the browser:

1. Confirm the nav bar shows "🌐 SK" and the existing "Domov"/"Prihlásiť" captions, exactly as before this feature.
2. Click "🌐 SK" — confirm a dropdown opens showing "Slovenčina" and "English".
3. Click "English" — confirm the toggle now reads "🌐 EN" and the captions change to "Home"/"Log in".
4. Reload the page — confirm it's still in English (persisted via `localStorage`).
5. Switch back to Slovak via the same dropdown — confirm captions return to "Domov"/"Prihlásiť" and the toggle reads "🌐 SK".
6. Log in as `alice@example.com` / `Alice1234` — confirm the language choice and the rest of the app (still entirely Slovak elsewhere, since only the nav bar was migrated) both behave correctly with no console errors.

- [ ] **Step 2: Bump the version**

Check the current value in `package.json` and increment the minor version (this is a new feature) — e.g. if it's currently `"0.3.1"`, change it to `"0.4.0"`.

- [ ] **Step 3: Run the full test suite, lint, and build one final time**

Run: `npm run test && npm run lint && npm run build`
Expected: all tests PASS, lint reports no new errors, build succeeds.

- [ ] **Step 4: Commit**

```bash
git add package.json
git commit -m "Bump version"
```
