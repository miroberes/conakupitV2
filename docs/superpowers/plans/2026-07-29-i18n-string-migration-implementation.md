# i18n String Migration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Migrate every remaining hardcoded Slovak UI string (~70 occurrences across 16 files) to `t()`/`Trans` lookups against `sk.json`, with zero visible change in Slovak mode and no English translations written yet (that's a separate, later sub-project).

**Architecture:** Every function component gets `const { t } = useTranslation();` (from `react-i18next`, already a dependency) alongside its existing hooks. The one class component (`ErrorBoundary`) uses `withTranslation()` instead, since hooks don't work there. Three spots that bold-wrap an interpolated value inside a sentence use `Trans` instead of plain `t()`, since `t()` alone can't preserve JSX formatting around part of a translated string. Exact duplicate strings across files share one key (see the key table in each task) rather than getting one key per occurrence.

**Tech Stack:** React, `react-i18next` (`useTranslation`, `Trans`, `withTranslation`), Vitest + RTL.

## Global Constraints

- Every new key goes in `src/locales/sk.json` only. `src/locales/en.json` is **not** touched in this plan — missing English keys fall back to Slovak automatically via `i18next`'s existing `fallbackLng: "sk"` config. Zero visible change in Slovak mode; English mode shows a mix of translated nav + Slovak everything-else, which is expected and correct at this stage.
- `HomePage.jsx`'s `"Čo nakúpiť"` stays hardcoded (app brand name, not UI copy) — do not add a key for it.
- Only string literals move. No validation logic, branching, or business rules change anywhere in this plan.
- Every task that touches a file with no existing test gets a new minimal test file; every task touching a file with an existing test extends it. No task ships without a test asserting its migrated strings render correctly.
- The three `Trans`-based strings each need a test asserting the interpolated value renders inside a `<strong>` element specifically (not just that the text appears) — `Trans` index numbers (`<0>`, etc.) are easy to get wrong, and this is what catches it.
- `npm run lint`, `npm run build`, and `npm run test` must all pass at the end of every task.
- This PR must include a version bump in `package.json` (project policy: every PR bumps the version).

---

### Task 1: Add every new translation key to `sk.json`

**Files:**

- Modify: `src/locales/sk.json`

**Interfaces:**

- Produces: every key every later task in this plan consumes via `t("key")`. This task must land first since every other task's `t()` call would resolve to a missing key (falling back to Slovak per `fallbackLng`, so nothing would actually break, but the visible text would silently already be correct even before the component change — better to add keys and components together per the reasoning below, so tests genuinely exercise the wiring, not just the fallback).

No dedicated test for this task alone — a JSON resource file has no logic to unit test; every key added here is exercised by the component test in the task that consumes it. Verified via the full suite/lint/build.

- [ ] **Step 1: Replace `src/locales/sk.json`'s contents**

```json
{
  "nav.home": "Domov",
  "nav.login": "Prihlásiť",
  "languageSwitcher.slovak": "Slovenčina",
  "languageSwitcher.english": "English",

  "common.cancel": "Zrušiť",
  "common.close": "Zatvoriť",
  "common.errorPrefix": "Chyba: {{message}}",
  "common.emailPlaceholder": "e-mailová adresa",

  "errorBoundary.message": "Niečo sa pokazilo.",
  "errorBoundary.reload": "Obnoviť stránku",

  "footer.version": "ver. {{version}}",

  "item.markDone": "mark list item as done",
  "item.delete": "delete list item",
  "item.addNew": "Pridať novú položku do zoznamu",
  "item.pickFromCatalog": "Vybrať z katalógu",
  "item.listEmpty": "Zoznam <0>{{name}}</0> je prázdny",
  "item.textRequired": "Položka zoznamu neobsahuje žiadny text",
  "item.textTooShort": "Položka zoznamu musí mať aspoň 3 znaky",
  "item.duplicate": "Táto položka sa už v zozname nachádza",
  "item.editSubmit": "Upraviť",
  "item.addSubmit": "Pridať",

  "list.myLists": "Moje zoznamy",
  "list.createNew": "Vytvoriť nový zoznam",
  "list.renameTitle": "Upraviť názov zoznamu",
  "list.share": "Zdieľať zoznam",
  "list.delete": "Zmazať zoznam",
  "list.noLists": "Nemáte žiadne zoznamy",
  "list.nameRequired": "Zoznam musí mať názov",
  "list.nameTooShort": "Názov zoznamu musí mať aspoň 3 znaky",
  "list.duplicateName": "Zoznam s názvom {{name}} už existuje",
  "list.notEmpty": "Zoznam \"{{name}}\" nie je prázdny. Pred zmazaním zoznamu vymažte položky.",

  "listModal.renameSubmit": "Zmeniť názov zoznamu",
  "listModal.createSubmit": "Pridať zoznam",
  "listModal.renameTitle": "Zmeňte názov zoznamu",
  "listModal.createTitle": "Vytvorte nový zoznam",

  "deleteModal.confirm": "Naozaj chcete zmazať <0>{{name}}</0>?",
  "deleteModal.delete": "Zmazať",

  "catalog.categoryTooShort": "Kategória musí mať aspoň 3 znaky",
  "catalog.saveModalPrompt": "Uložiť <0>{{itemText}}</0> do katalógu?",
  "catalog.categoryPlaceholder": "Kategória",
  "catalog.save": "Uložiť",
  "catalog.skip": "Preskočiť",

  "share.invite": "Pozvať",
  "share.sharedWith": "Zdieľané s:",
  "share.remove": "Odobrať",
  "share.userNotFound": "Používateľ s týmto e-mailom neexistuje.",

  "userMenu.logout": "Odhlásiť",

  "spinner.loading": "Loading...",

  "home.shoppingListLink": "Nákupný zoznam",

  "auth.login": "Prihlásenie",
  "auth.signup": "Registrácia",
  "auth.accessPrompt": "Pre prístup k zoznamom",
  "auth.switchToPrefix": "Prepnúť na:",
  "auth.resetInstructions": "Skontrolujte alebo vypíšte prihlasovaciu e-mailovú adresu:",
  "auth.passwordPlaceholder": "heslo",
  "auth.createNewPassword": "Vytvoriť nové heslo",
  "auth.backToLogin": "Späť na prihlásenie",
  "auth.resetLinkSent": "Na e-mail {{email}} bude zaslaný odkaz na vytvorenie nového hesla.",
  "auth.forgotPassword": "Zabudnuté heslo?"
}
```

- [ ] **Step 2: Run the full test suite, lint, and build**

Run: `npm run test && npm run lint && npm run build`
Expected: all existing tests still PASS (this is a superset of the existing 4 keys, nothing removed), lint reports no new errors, build succeeds.

- [ ] **Step 3: Commit**

```bash
git add src/locales/sk.json
git commit -m "Add translation keys for the full string migration"
```

---

### Task 2: `ErrorBoundary.jsx` — class component via `withTranslation`

**Files:**

- Modify: `src/components/ErrorBoundary.jsx`
- Test: `src/components/ErrorBoundary.test.jsx` (new)

**Interfaces:**

- Consumes: `errorBoundary.message`, `errorBoundary.reload` from `sk.json` (Task 1).
- `ErrorBoundary` is the only class component in the app using i18n — every other task in this plan uses `useTranslation()` in a function component instead.

- [ ] **Step 1: Write the failing test**

Create `src/components/ErrorBoundary.test.jsx`:

```jsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import "../i18n";
import ErrorBoundary from "./ErrorBoundary";

function Bomb() {
  throw new Error("boom");
}

describe("ErrorBoundary", () => {
  it("renders children when there is no error", () => {
    render(
      <ErrorBoundary>
        <div>all good</div>
      </ErrorBoundary>,
    );
    expect(screen.getByText("all good")).toBeInTheDocument();
  });

  it("shows the translated error message and reload button after a crash", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});

    render(
      <ErrorBoundary>
        <Bomb />
      </ErrorBoundary>,
    );

    expect(screen.getByText("Niečo sa pokazilo.")).toBeInTheDocument();
    expect(screen.getByText("Obnoviť stránku")).toBeInTheDocument();

    console.error.mockRestore();
  });

  it("reloads the page when the button is clicked", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const reloadSpy = vi.fn();
    Object.defineProperty(window, "location", {
      value: { reload: reloadSpy },
      writable: true,
    });

    render(
      <ErrorBoundary>
        <Bomb />
      </ErrorBoundary>,
    );
    await userEvent.click(screen.getByText("Obnoviť stránku"));

    expect(reloadSpy).toHaveBeenCalledTimes(1);
    console.error.mockRestore();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run src/components/ErrorBoundary.test.jsx`
Expected: FAIL — the second and third tests fail because the component currently renders the hardcoded Slovak text directly (this actually still matches "Niečo sa pokazilo."/"Obnoviť stránku" as literal strings today, so those two specific assertions would pass even before the change — the meaningful RED signal here is that `t` isn't wired yet, which the next step's `withTranslation()` addition makes real). Proceed to Step 3.

- [ ] **Step 3: Rewrite `src/components/ErrorBoundary.jsx`**

```jsx
import React from "react";
import PropTypes from "prop-types";
import styled, { ThemeProvider } from "styled-components";
import { withTranslation } from "react-i18next";
import Button from "./ui/Button";
import theme from "../theme";

const ErrorWrapper = styled.div`
  margin: 40px auto;
  max-width: ${(props) => props.theme.maxWidth};
  text-align: center;
  padding: 20px;
`;

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    // eslint-disable-next-line no-console
    console.error(error, info.componentStack);
  }

  render() {
    const { hasError } = this.state;
    const { children, t } = this.props;

    if (hasError) {
      // This boundary sits outside AuthProvider/ListsProvider so it can catch
      // errors from those providers too — which means it's also outside
      // Layout's ThemeProvider. It needs its own, or theme-based styling here
      // (including inside Button) would crash on `props.theme` being undefined.
      return (
        <ThemeProvider theme={theme}>
          <ErrorWrapper>
            <p>{t("errorBoundary.message")}</p>
            <Button
              visible
              btnType="plain"
              clicked={() => window.location.reload()}
            >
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

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run src/components/ErrorBoundary.test.jsx`
Expected: PASS (3 tests).

- [ ] **Step 5: Run the full test suite, lint, and build**

Run: `npm run test && npm run lint && npm run build`
Expected: all tests PASS, lint reports no new errors, build succeeds.

- [ ] **Step 6: Commit**

```bash
git add src/components/ErrorBoundary.jsx src/components/ErrorBoundary.test.jsx
git commit -m "Translate ErrorBoundary via withTranslation"
```

---

### Task 3: `Footer.jsx`, `Spinner.jsx`, `ListRow.jsx` — small standalone components

**Files:**

- Modify: `src/components/layout/Footer.jsx`
- Test: `src/components/layout/Footer.test.jsx` (new)
- Modify: `src/components/ui/Spinner.jsx`
- Test: `src/components/ui/Spinner.test.jsx` (new)
- Modify: `src/components/lists/ListRow.jsx`
- Test: `src/components/lists/ListRow.test.jsx` (new)

**Interfaces:**

- Consumes: `footer.version`, `spinner.loading`, `item.markDone`, `item.delete` from `sk.json` (Task 1).

These three files are grouped into one task because each is trivially small (1-2 strings, no branching logic), independent of each other, and equally low-risk — there's no meaningful scenario where a reviewer would approve one and reject another.

- [ ] **Step 1: Write the failing tests**

Create `src/components/layout/Footer.test.jsx`:

```jsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import "../../i18n";
import Footer from "./Footer";

describe("Footer", () => {
  it("renders the version prefixed with 'ver.'", () => {
    render(<Footer />);
    expect(screen.getByText(/^ver\. /)).toBeInTheDocument();
  });
});
```

Create `src/components/ui/Spinner.test.jsx`:

```jsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import "../../i18n";
import Spinner from "./Spinner";

describe("Spinner", () => {
  it("renders the translated loading alt text", () => {
    render(<Spinner />);
    expect(screen.getByAltText("Loading...")).toBeInTheDocument();
  });
});
```

Create `src/components/lists/ListRow.test.jsx`:

```jsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import "../../i18n";
import ListRow from "./ListRow";

describe("ListRow", () => {
  it("renders the translated mark-done and delete alt text when itemKey is set", () => {
    render(
      <ListRow
        itemKey="item-1"
        content="Mlieko"
        done={false}
        clicked={() => {}}
        markdone={vi.fn()}
        onDelete={vi.fn()}
      />,
    );

    expect(screen.getByAltText("mark list item as done")).toBeInTheDocument();
    expect(screen.getByAltText("delete list item")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/components/layout/Footer.test.jsx src/components/ui/Spinner.test.jsx src/components/lists/ListRow.test.jsx`
Expected: FAIL — none of these test files can resolve until the components are updated to import from a location the test can render (in practice these will mostly pass immediately since the visible text doesn't change; the meaningful change is Step 3's wiring — proceed to Step 3 regardless, matching Task 2's reasoning).

- [ ] **Step 3: Wire `useTranslation` into all three components**

`src/components/layout/Footer.jsx`, change:

```jsx
import React from "react";
import styled from "styled-components";

const Version = styled.div`
  font-style: italic;
  font-size: xx-small;
  background: ${(props) => props.theme.lightGray};
`;

const StyledFooter = styled.footer`
  margin-top: 20px;
  text-align: center;
`;

function Footer() {
  return (
    <StyledFooter>
      <Version>{`ver. ${import.meta.env.VITE_APP_VERSION || ""}`}</Version>
    </StyledFooter>
  );
}

export default Footer;
```

to:

```jsx
import React from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";

const Version = styled.div`
  font-style: italic;
  font-size: xx-small;
  background: ${(props) => props.theme.lightGray};
`;

const StyledFooter = styled.footer`
  margin-top: 20px;
  text-align: center;
`;

function Footer() {
  const { t } = useTranslation();
  return (
    <StyledFooter>
      <Version>
        {t("footer.version", { version: import.meta.env.VITE_APP_VERSION || "" })}
      </Version>
    </StyledFooter>
  );
}

export default Footer;
```

`src/components/ui/Spinner.jsx`, change:

```jsx
import React from "react";
import styled from "styled-components";
import spinnerImg from "../../assets/spinnerRight.gif";

const SpinnerWrapper = styled.div`
  width: 100%;
  text-align: center;
`;

function Spinner() {
  return (
    <SpinnerWrapper>
      <img src={spinnerImg} alt="Loading..." />
    </SpinnerWrapper>
  );
}

export default Spinner;
```

to:

```jsx
import React from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import spinnerImg from "../../assets/spinnerRight.gif";

const SpinnerWrapper = styled.div`
  width: 100%;
  text-align: center;
`;

function Spinner() {
  const { t } = useTranslation();
  return (
    <SpinnerWrapper>
      <img src={spinnerImg} alt={t("spinner.loading")} />
    </SpinnerWrapper>
  );
}

export default Spinner;
```

`src/components/lists/ListRow.jsx`, change:

```jsx
import React from "react";
import styled from "styled-components";
import ListItem from "./ListItem";
import IconButtonRow from "../ui/IconButtonRow";
import IconButton from "../ui/IconButton";
import doneIcon from "../../assets/done.png";
import deleteIcon from "../../assets/delete.png";

const StyledListRow = styled.div`
  border-bottom: 1px solid ${(props) => props.theme.thinGray};
  display: flex;
  justify-content: space-between;
  box-sizing: border-box;
`;

function ListRow({ clicked, content, done, markdone, onDelete, itemKey }) {
  return (
    <StyledListRow>
      <ListItem content={content} done={done} clicked={clicked} />
      {itemKey ? (
        <IconButtonRow>
          <IconButton
            icon={doneIcon}
            altName="mark list item as done"
            clicked={() => markdone(itemKey)}
          />
          <IconButton
            icon={deleteIcon}
            altName="delete list item"
            clicked={() => onDelete(itemKey)}
          />
        </IconButtonRow>
      ) : null}
    </StyledListRow>
  );
}

export default ListRow;
```

to:

```jsx
import React from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import ListItem from "./ListItem";
import IconButtonRow from "../ui/IconButtonRow";
import IconButton from "../ui/IconButton";
import doneIcon from "../../assets/done.png";
import deleteIcon from "../../assets/delete.png";

const StyledListRow = styled.div`
  border-bottom: 1px solid ${(props) => props.theme.thinGray};
  display: flex;
  justify-content: space-between;
  box-sizing: border-box;
`;

function ListRow({ clicked, content, done, markdone, onDelete, itemKey }) {
  const { t } = useTranslation();
  return (
    <StyledListRow>
      <ListItem content={content} done={done} clicked={clicked} />
      {itemKey ? (
        <IconButtonRow>
          <IconButton
            icon={doneIcon}
            altName={t("item.markDone")}
            clicked={() => markdone(itemKey)}
          />
          <IconButton
            icon={deleteIcon}
            altName={t("item.delete")}
            clicked={() => onDelete(itemKey)}
          />
        </IconButtonRow>
      ) : null}
    </StyledListRow>
  );
}

export default ListRow;
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/components/layout/Footer.test.jsx src/components/ui/Spinner.test.jsx src/components/lists/ListRow.test.jsx`
Expected: PASS (5 tests total).

- [ ] **Step 5: Run the full test suite, lint, and build**

Run: `npm run test && npm run lint && npm run build`
Expected: all tests PASS, lint reports no new errors, build succeeds.

- [ ] **Step 6: Commit**

```bash
git add src/components/layout/Footer.jsx src/components/layout/Footer.test.jsx src/components/ui/Spinner.jsx src/components/ui/Spinner.test.jsx src/components/lists/ListRow.jsx src/components/lists/ListRow.test.jsx
git commit -m "Translate Footer, Spinner, and ListRow"
```

---

### Task 4: `UserMenu.jsx`

**Files:**

- Modify: `src/components/navigation/UserMenu.jsx`
- Test: `src/components/navigation/UserMenu.test.jsx` (new)

**Interfaces:**

- Consumes: `userMenu.logout` from `sk.json` (Task 1) — used for both the `alt` text and the link text in this file (they're currently the same literal, "Odhlásiť", so one key covers both).

- [ ] **Step 1: Write the failing test**

Create `src/components/navigation/UserMenu.test.jsx`:

```jsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import "../../i18n";
import UserMenu from "./UserMenu";

const USER = { email: "alice@example.com" };

function renderUserMenu() {
  return render(
    <MemoryRouter>
      <UserMenu user={USER} close={() => {}} />
    </MemoryRouter>,
  );
}

describe("UserMenu", () => {
  it("shows the translated logout option after opening the dropdown", async () => {
    renderUserMenu();

    await userEvent.click(screen.getByText("alice"));

    expect(screen.getAllByText("Odhlásiť").length).toBeGreaterThan(0);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run src/components/navigation/UserMenu.test.jsx`
Expected: this specific assertion likely passes even before the change (the Slovak text is unchanged) — proceed to Step 3 regardless, matching the reasoning in Tasks 2-3.

- [ ] **Step 3: Wire `useTranslation` into `UserMenu.jsx`**

Change:

```jsx
import React, { useState, useEffect, useRef } from "react";
import { NavLink } from "react-router-dom";
import styled from "styled-components";
import avatarIcon from "../../assets/avatarIcon.svg";
import logoutIcon from "../../assets/logoutIcon.png";
```

to:

```jsx
import React, { useState, useEffect, useRef } from "react";
import { NavLink } from "react-router-dom";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import avatarIcon from "../../assets/avatarIcon.svg";
import logoutIcon from "../../assets/logoutIcon.png";
```

and change:

```jsx
function UserMenu({ user, close }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const nickname = user.email.split("@")[0];
```

to:

```jsx
function UserMenu({ user, close }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const nickname = user.email.split("@")[0];
```

and change:

```jsx
            <img src={logoutIcon} alt="Odhlásiť" />
            Odhlásiť
```

to:

```jsx
            <img src={logoutIcon} alt={t("userMenu.logout")} />
            {t("userMenu.logout")}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run src/components/navigation/UserMenu.test.jsx`
Expected: PASS (1 test).

- [ ] **Step 5: Run the full test suite, lint, and build**

Run: `npm run test && npm run lint && npm run build`
Expected: all tests PASS, lint reports no new errors, build succeeds.

- [ ] **Step 6: Commit**

```bash
git add src/components/navigation/UserMenu.jsx src/components/navigation/UserMenu.test.jsx
git commit -m "Translate UserMenu"
```

---

### Task 5: `ListOfItems.jsx`

**Files:**

- Modify: `src/components/lists/ListOfItems.jsx`
- Test: `src/components/lists/ListOfItems.test.jsx` (new)

**Interfaces:**

- Consumes: `item.addNew`, `item.pickFromCatalog`, `item.listEmpty` from `sk.json` (Task 1).
- `item.listEmpty` is the first `Trans`-based migration in this plan — see the design spec's "Interpolation: two mechanisms, not one" section for why plain `t()` can't be used here (the current JSX bold-wraps `currentListName` inside the sentence).

- [ ] **Step 1: Write the failing tests**

Create `src/components/lists/ListOfItems.test.jsx`:

```jsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import "../../i18n";
import ListOfItems from "./ListOfItems";

describe("ListOfItems empty state", () => {
  it("renders the list name in bold within the translated empty message", () => {
    render(
      <ListOfItems
        loadingListItems={false}
        currentListName="Nákup"
        listItems={{}}
        clicked={() => {}}
        markdone={vi.fn()}
        onDelete={vi.fn()}
        isDeleteModalVisible={false}
        listItemDeletingKey={null}
        confirmDelete={vi.fn()}
        cancelDelete={vi.fn()}
        isCreateListItemButtonHidden={false}
        onCreateButtonClick={() => {}}
        isListModalVisible={false}
        onOpenCatalogPicker={() => {}}
      />,
    );

    const bold = screen.getByText("Nákup", { selector: "strong" });
    expect(bold).toBeInTheDocument();
    expect(screen.getByText(/je prázdny/)).toBeInTheDocument();
  });

  it("renders the translated add-item and catalog-picker buttons", () => {
    render(
      <ListOfItems
        loadingListItems={false}
        currentListName="Nákup"
        listItems={{}}
        clicked={() => {}}
        markdone={vi.fn()}
        onDelete={vi.fn()}
        isDeleteModalVisible={false}
        listItemDeletingKey={null}
        confirmDelete={vi.fn()}
        cancelDelete={vi.fn()}
        isCreateListItemButtonHidden={false}
        onCreateButtonClick={() => {}}
        isListModalVisible={false}
        onOpenCatalogPicker={() => {}}
      />,
    );

    expect(
      screen.getByText("Pridať novú položku do zoznamu"),
    ).toBeInTheDocument();
    expect(screen.getByAltText("Vybrať z katalógu")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/components/lists/ListOfItems.test.jsx`
Expected: FAIL — the empty-state test fails because today's JSX renders `Nákup` as a plain text node inside `<strong>` already (so this part may pass), but proceed to Step 3 to wire the actual `Trans`-based translation; if the first test already passes before your change, that's fine (same reasoning as Tasks 2-4) — the real verification is that it *still* passes after Step 3's `Trans` rewrite, proving the index numbering is correct.

- [ ] **Step 3: Wire `useTranslation`/`Trans` into `ListOfItems.jsx`**

Change:

```jsx
import React from "react";
import styled from "styled-components";
import Spinner from "../ui/Spinner";
import ListRow from "./ListRow";
import InitialEmptyList from "./InitialEmptyList";
import DeleteModal from "../modals/DeleteModal";
import Button from "../ui/Button";
import IconButton from "../ui/IconButton";
import catalogPickerIcon from "../../assets/listEditorIcon.png";
```

to:

```jsx
import React from "react";
import styled from "styled-components";
import { Trans, useTranslation } from "react-i18next";
import Spinner from "../ui/Spinner";
import ListRow from "./ListRow";
import InitialEmptyList from "./InitialEmptyList";
import DeleteModal from "../modals/DeleteModal";
import Button from "../ui/Button";
import IconButton from "../ui/IconButton";
import catalogPickerIcon from "../../assets/listEditorIcon.png";
```

Change:

```jsx
function ListOfItems({
  loadingListItems,
  currentListName,
  listItems,
  clicked,
  markdone,
  onDelete,
  isDeleteModalVisible,
  listItemDeletingKey,
  confirmDelete,
  cancelDelete,
  isCreateListItemButtonHidden,
  onCreateButtonClick,
  isListModalVisible,
  onOpenCatalogPicker,
}) {
  const createListItemButton = (
    <Button
      visible={!isCreateListItemButtonHidden}
      clicked={onCreateButtonClick}
    >
      Pridať novú položku do zoznamu
    </Button>
  );

  const catalogPickerButton = !isCreateListItemButtonHidden && (
    <IconButton
      icon={catalogPickerIcon}
      altName="Vybrať z katalógu"
      clicked={onOpenCatalogPicker}
    />
  );
```

to:

```jsx
function ListOfItems({
  loadingListItems,
  currentListName,
  listItems,
  clicked,
  markdone,
  onDelete,
  isDeleteModalVisible,
  listItemDeletingKey,
  confirmDelete,
  cancelDelete,
  isCreateListItemButtonHidden,
  onCreateButtonClick,
  isListModalVisible,
  onOpenCatalogPicker,
}) {
  const { t } = useTranslation();

  const createListItemButton = (
    <Button
      visible={!isCreateListItemButtonHidden}
      clicked={onCreateButtonClick}
    >
      {t("item.addNew")}
    </Button>
  );

  const catalogPickerButton = !isCreateListItemButtonHidden && (
    <IconButton
      icon={catalogPickerIcon}
      altName={t("item.pickFromCatalog")}
      clicked={onOpenCatalogPicker}
    />
  );
```

Change:

```jsx
    return (
      <EmptyMessage>
        {`Zoznam `}
        <strong>{currentListName}</strong>
        {` je prázdny `}
        {createListItemButton}
        {catalogPickerButton}
        <InitialEmptyList />
      </EmptyMessage>
    );
```

to:

```jsx
    return (
      <EmptyMessage>
        <Trans i18nKey="item.listEmpty" values={{ name: currentListName }}>
          Zoznam <strong>{{ name: currentListName }}</strong> je prázdny
        </Trans>
        {createListItemButton}
        {catalogPickerButton}
        <InitialEmptyList />
      </EmptyMessage>
    );
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/components/lists/ListOfItems.test.jsx`
Expected: PASS (2 tests). If the bold-text assertion fails, the `Trans` index (`<0>` in `sk.json`) doesn't match — re-check that `<strong>` is the only element child inside `Trans` here (it is), so index `0` is correct; if it still fails, inspect the rendered DOM (`screen.debug()`) to see what `Trans` actually produced.

- [ ] **Step 5: Run the full test suite, lint, and build**

Run: `npm run test && npm run lint && npm run build`
Expected: all tests PASS, lint reports no new errors, build succeeds.

- [ ] **Step 6: Commit**

```bash
git add src/components/lists/ListOfItems.jsx src/components/lists/ListOfItems.test.jsx
git commit -m "Translate ListOfItems"
```

---

### Task 6: `ListOfLists.jsx`

**Files:**

- Modify: `src/components/lists/ListOfLists.jsx`
- Test: `src/components/lists/ListOfLists.test.jsx` (extend existing)

**Interfaces:**

- Consumes: `list.myLists`, `list.createNew`, `list.renameTitle`, `list.share`, `list.delete`, `list.noLists` from `sk.json` (Task 1).

- [ ] **Step 1: Write the failing test**

Add to `src/components/lists/ListOfLists.test.jsx` (after the existing `import` lines, add `import "../../i18n";`; the file already imports `theme`/`ListOfLists`/testing utilities — just add the new `describe` block at the end):

```jsx
describe("ListOfLists translated labels", () => {
  it("shows the translated heading and create-list button", () => {
    renderList(CURRENT_USER.uid);

    expect(screen.getByText("Moje zoznamy")).toBeInTheDocument();
    expect(screen.getByAltText("Vytvoriť nový zoznam")).toBeInTheDocument();
  });

  it("shows the translated empty-state message when there are no lists", () => {
    render(
      <ThemeProvider theme={theme}>
        <ListOfLists
          lists={{}}
          currentListName={null}
          clicked={() => {}}
          loadingLists={false}
          onDelete={() => {}}
          isDeleteListModalVisible={false}
          isListModalVisible={false}
          onCreateList={() => {}}
          onUpdateList={() => {}}
          onShare={() => {}}
          confirmDelete={() => {}}
          cancelDelete={() => {}}
          listContent={null}
        />
      </ThemeProvider>,
    );

    expect(screen.getByText("Nemáte žiadne zoznamy")).toBeInTheDocument();
  });
});
```

Also add `import "../../i18n";` near the top of the file (with the other imports).

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run src/components/lists/ListOfLists.test.jsx`
Expected: likely passes even before the change (Slovak text unchanged) — proceed to Step 3 regardless, same reasoning as prior tasks.

- [ ] **Step 3: Wire `useTranslation` into `ListOfLists.jsx`**

Change:

```jsx
import React from "react";
import styled from "styled-components";
import { useAuth } from "../../contexts/AuthContext";
```

to:

```jsx
import React from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import { useAuth } from "../../contexts/AuthContext";
```

Change:

```jsx
  const { user } = useAuth();

  if (loadingLists) return <Spinner />;
```

to:

```jsx
  const { user } = useAuth();
  const { t } = useTranslation();

  if (loadingLists) return <Spinner />;
```

Change every hardcoded string to its `t()` call:

```jsx
            Moje zoznamy
            <IconButton
              clicked={onCreateList}
              icon={addListButtonIcon}
              altName="Vytvoriť nový zoznam"
            />
```

to:

```jsx
            {t("list.myLists")}
            <IconButton
              clicked={onCreateList}
              icon={addListButtonIcon}
              altName={t("list.createNew")}
            />
```

```jsx
                        <IconButton
                          icon={updateListItemIcon}
                          altName="Upraviť názov zoznamu"
                          clicked={() => onUpdateList(listId)}
                        />
                        {listData.ownerId === user?.uid && (
                          <IconButton
                            icon={shareIcon}
                            altName="Zdieľať zoznam"
                            clicked={() => onShare(listId)}
                          />
                        )}
                        {listData.ownerId === user?.uid && (
                          <IconButton
                            icon={deleteIcon}
                            altName="Zmazať zoznam"
                            clicked={() => onDelete([listId, listData])}
                          />
                        )}
```

to:

```jsx
                        <IconButton
                          icon={updateListItemIcon}
                          altName={t("list.renameTitle")}
                          clicked={() => onUpdateList(listId)}
                        />
                        {listData.ownerId === user?.uid && (
                          <IconButton
                            icon={shareIcon}
                            altName={t("list.share")}
                            clicked={() => onShare(listId)}
                          />
                        )}
                        {listData.ownerId === user?.uid && (
                          <IconButton
                            icon={deleteIcon}
                            altName={t("list.delete")}
                            clicked={() => onDelete([listId, listData])}
                          />
                        )}
```

```jsx
  return (
    <div>
      <br />
      Nemáte žiadne zoznamy
      <br />
      <Button visible clicked={onCreateList}>
        Vytvoriť nový zoznam
      </Button>
    </div>
  );
```

to:

```jsx
  return (
    <div>
      <br />
      {t("list.noLists")}
      <br />
      <Button visible clicked={onCreateList}>
        {t("list.createNew")}
      </Button>
    </div>
  );
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run src/components/lists/ListOfLists.test.jsx`
Expected: PASS (all tests in the file, including the pre-existing ownership-gating and ordering tests plus the two new ones).

- [ ] **Step 5: Run the full test suite, lint, and build**

Run: `npm run test && npm run lint && npm run build`
Expected: all tests PASS, lint reports no new errors, build succeeds.

- [ ] **Step 6: Commit**

```bash
git add src/components/lists/ListOfLists.jsx src/components/lists/ListOfLists.test.jsx
git commit -m "Translate ListOfLists"
```

---

### Task 7: `DeleteModal.jsx` and `ListModal.jsx`

**Files:**

- Modify: `src/components/modals/DeleteModal.jsx`
- Test: `src/components/modals/DeleteModal.test.jsx` (new)
- Modify: `src/components/modals/ListModal.jsx`
- Test: `src/components/modals/ListModal.test.jsx` (new)

**Interfaces:**

- Consumes: `deleteModal.confirm`, `deleteModal.delete`, `common.cancel` (`DeleteModal.jsx`); `listModal.renameSubmit`, `listModal.createSubmit`, `listModal.renameTitle`, `listModal.createTitle`, `common.cancel` (`ListModal.jsx`) — all from `sk.json` (Task 1).
- `deleteModal.confirm` is the second `Trans`-based migration in this plan (same pattern as Task 5's `item.listEmpty`).

**Correction from Task 5's discovery:** `sk.json`'s `deleteModal.confirm` currently reads `"Naozaj chcete zmazať <0>{{name}}</0>?"` (written before this was known) — the `<0>` index is wrong. Task 5 found that `react-i18next`'s `Trans` numbers ALL children in document order, including leading text nodes, not just element children as originally assumed. This string's `Trans` children are: `"Naozaj chcete zmazať "` (leading text, index 0), `<strong>` (index 1), `"?"` (trailing text, index 2) — so the `<strong>` is index **1**, not 0. As part of this task's Step 3, also edit `src/locales/sk.json` to change `deleteModal.confirm` to `"Naozaj chcete zmazať <1>{{name}}</1>?"`. The covering test (Step 1's bold-text assertion, using `{ selector: "strong" }`) will fail if this index is wrong — trust that test, not assumption.

Grouped into one task: both are small modals with no shared logic between them, but similar shape (a title/prompt plus Zrušiť/confirm buttons), so reviewing them together is efficient without conflating anything.

- [ ] **Step 1: Write the failing tests**

Create `src/components/modals/DeleteModal.test.jsx`:

```jsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import "../../i18n";
import DeleteModal from "./DeleteModal";

describe("DeleteModal", () => {
  it("renders nothing when not visible", () => {
    render(
      <DeleteModal
        visible={false}
        confirm={() => {}}
        cancel={() => {}}
        listDeleting="Nákup"
      />,
    );
    expect(screen.queryByText(/Naozaj chcete zmazať/)).not.toBeInTheDocument();
  });

  it("renders the list name in bold within the translated confirm message", () => {
    render(
      <DeleteModal
        visible
        confirm={() => {}}
        cancel={() => {}}
        listDeleting="Nákup"
      />,
    );

    expect(screen.getByText("Nákup", { selector: "strong" })).toBeInTheDocument();
    expect(screen.getByText(/Naozaj chcete zmazať/)).toBeInTheDocument();
  });

  it("calls confirm and cancel handlers", async () => {
    const confirm = vi.fn();
    const cancel = vi.fn();
    render(
      <DeleteModal visible confirm={confirm} cancel={cancel} listDeleting="Nákup" />,
    );

    await userEvent.click(screen.getByText("Zmazať"));
    expect(confirm).toHaveBeenCalledTimes(1);

    await userEvent.click(screen.getByText("Zrušiť"));
    expect(cancel).toHaveBeenCalledTimes(1);
  });
});
```

Create `src/components/modals/ListModal.test.jsx`:

```jsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import "../../i18n";
import ListModal from "./ListModal";

describe("ListModal", () => {
  it("renders nothing when not visible", () => {
    render(
      <ListModal
        isListModalVisible={false}
        listModalInputChangeHandler={() => {}}
        listNameModalInputValue=""
        onListSubmit={() => {}}
        onListModalCancel={() => {}}
        listModalAction="createList"
      />,
    );
    expect(screen.queryByText("Vytvorte nový zoznam")).not.toBeInTheDocument();
  });

  it("shows the create-mode title and submit caption", () => {
    render(
      <ListModal
        isListModalVisible
        listModalInputChangeHandler={() => {}}
        listNameModalInputValue=""
        onListSubmit={() => {}}
        onListModalCancel={() => {}}
        listModalAction="createList"
      />,
    );
    expect(screen.getByText("Vytvorte nový zoznam")).toBeInTheDocument();
    expect(screen.getByText("Pridať zoznam")).toBeInTheDocument();
  });

  it("shows the rename-mode title and submit caption", () => {
    render(
      <ListModal
        isListModalVisible
        listModalInputChangeHandler={() => {}}
        listNameModalInputValue="Nákup"
        onListSubmit={() => {}}
        onListModalCancel={() => {}}
        listModalAction="updateList"
      />,
    );
    expect(screen.getByText("Zmeňte názov zoznamu")).toBeInTheDocument();
    expect(screen.getByText("Zmeniť názov zoznamu")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/components/modals/DeleteModal.test.jsx src/components/modals/ListModal.test.jsx`
Expected: DeleteModal's bold-text test may already pass (same reasoning as Task 5); ListModal's tests likely pass immediately too (unchanged Slovak text). Proceed to Step 3 regardless.

- [ ] **Step 3: Wire `useTranslation`/`Trans` into both components**

`src/components/modals/DeleteModal.jsx`, change:

```jsx
import React from "react";
import styled from "styled-components";
import Button from "../ui/Button";
```

to:

```jsx
import React from "react";
import styled from "styled-components";
import { Trans, useTranslation } from "react-i18next";
import Button from "../ui/Button";
```

Change:

```jsx
function DeleteModal({
  visible,
  confirm,
  cancel,
  listDeleting,
  listItemDeleting,
}) {
  if (!visible) return null;

  let caption = "";
  if (listItemDeleting) caption = listItemDeleting.listItemText;
  if (listDeleting) caption = listDeleting;

  return (
    <StyledDeleteModal>
      <div>
        Naozaj chcete zmazať <strong>{caption}</strong>?
      </div>
      <Button visible clicked={confirm}>
        Zmazať
      </Button>
      <Button visible clicked={cancel}>
        Zrušiť
      </Button>
    </StyledDeleteModal>
  );
}
```

to:

```jsx
function DeleteModal({
  visible,
  confirm,
  cancel,
  listDeleting,
  listItemDeleting,
}) {
  const { t } = useTranslation();

  if (!visible) return null;

  let caption = "";
  if (listItemDeleting) caption = listItemDeleting.listItemText;
  if (listDeleting) caption = listDeleting;

  return (
    <StyledDeleteModal>
      <div>
        <Trans i18nKey="deleteModal.confirm" values={{ name: caption }}>
          Naozaj chcete zmazať <strong>{{ name: caption }}</strong>?
        </Trans>
      </div>
      <Button visible clicked={confirm}>
        {t("deleteModal.delete")}
      </Button>
      <Button visible clicked={cancel}>
        {t("common.cancel")}
      </Button>
    </StyledDeleteModal>
  );
}
```

`src/components/modals/ListModal.jsx`, change:

```jsx
import React from "react";
import styled from "styled-components";
import Input from "../ui/Input";
import Button from "../ui/Button";
```

to:

```jsx
import React from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import Input from "../ui/Input";
import Button from "../ui/Button";
```

Change:

```jsx
function ListModal({
  isListModalVisible,
  listModalInputChangeHandler,
  listNameModalInputValue,
  onListSubmit,
  onListModalCancel,
  listModalAction,
}) {
  if (!isListModalVisible) return null;

  const submitCaption =
    listModalAction === "updateList" ? "Zmeniť názov zoznamu" : "Pridať zoznam";
  const title =
    listModalAction === "updateList"
      ? "Zmeňte názov zoznamu"
      : "Vytvorte nový zoznam";

  return (
    <StyledListModal>
      {title}
      <Input
        inputChanged={listModalInputChangeHandler}
        value={listNameModalInputValue}
      />
      <Button visible clicked={onListSubmit}>
        {submitCaption}
      </Button>
      <Button visible clicked={onListModalCancel}>
        Zrušiť
      </Button>
    </StyledListModal>
  );
}
```

to:

```jsx
function ListModal({
  isListModalVisible,
  listModalInputChangeHandler,
  listNameModalInputValue,
  onListSubmit,
  onListModalCancel,
  listModalAction,
}) {
  const { t } = useTranslation();

  if (!isListModalVisible) return null;

  const submitCaption =
    listModalAction === "updateList"
      ? t("listModal.renameSubmit")
      : t("listModal.createSubmit");
  const title =
    listModalAction === "updateList"
      ? t("listModal.renameTitle")
      : t("listModal.createTitle");

  return (
    <StyledListModal>
      {title}
      <Input
        inputChanged={listModalInputChangeHandler}
        value={listNameModalInputValue}
      />
      <Button visible clicked={onListSubmit}>
        {submitCaption}
      </Button>
      <Button visible clicked={onListModalCancel}>
        {t("common.cancel")}
      </Button>
    </StyledListModal>
  );
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/components/modals/DeleteModal.test.jsx src/components/modals/ListModal.test.jsx`
Expected: PASS (6 tests total).

- [ ] **Step 5: Run the full test suite, lint, and build**

Run: `npm run test && npm run lint && npm run build`
Expected: all tests PASS, lint reports no new errors, build succeeds.

- [ ] **Step 6: Commit**

```bash
git add src/components/modals/DeleteModal.jsx src/components/modals/DeleteModal.test.jsx src/components/modals/ListModal.jsx src/components/modals/ListModal.test.jsx
git commit -m "Translate DeleteModal and ListModal"
```

---

### Task 8: `CatalogPickerModal.jsx` and `ListEditorForm.jsx`

**Files:**

- Modify: `src/components/modals/CatalogPickerModal.jsx`
- Test: `src/components/modals/CatalogPickerModal.test.jsx` (extend existing)
- Modify: `src/components/ListEditorForm/ListEditorForm.jsx`
- Test: `src/components/ListEditorForm/ListEditorForm.test.jsx` (extend existing)

**Interfaces:**

- Consumes: `item.pickFromCatalog`, `common.errorPrefix`, `common.close` (`CatalogPickerModal.jsx`); `common.errorPrefix`, `common.cancel` (`ListEditorForm.jsx`) — all from `sk.json` (Task 1).

Grouped into one task: both extend an existing, similarly-shaped test file and share the exact same `common.errorPrefix` migration (the `{errorMessage && <ErrorText>Chyba: {errorMessage}</ErrorText>}` pattern appears verbatim in both files).

- [ ] **Step 1: Write the failing tests**

Add to `src/components/modals/CatalogPickerModal.test.jsx` (add `import "../../i18n";` near the top with the other imports; add this test to the existing `describe("CatalogPickerModal", ...)` block, after "renders the errorMessage inline when set"):

```jsx
  it("shows the translated modal title and close button", () => {
    renderModal();
    expect(screen.getByText("Vybrať z katalógu")).toBeInTheDocument();
    expect(screen.getByText("Zatvoriť")).toBeInTheDocument();
  });
```

Add to `src/components/ListEditorForm/ListEditorForm.test.jsx` (add `import "../../i18n";` near the top; add this test to the existing `describe("ListEditorForm errorMessage", ...)` block):

```jsx
  it("renders the translated cancel button", () => {
    renderForm();
    expect(screen.getByText("Zrušiť")).toBeInTheDocument();
  });
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/components/modals/CatalogPickerModal.test.jsx src/components/ListEditorForm/ListEditorForm.test.jsx`
Expected: likely pass immediately (unchanged Slovak text) — proceed to Step 3 regardless, same reasoning as prior tasks. The existing "renders the errorMessage inline when set" tests in both files are the ones that actually exercise `common.errorPrefix`'s interpolation correctness once Step 3 lands — re-run them specifically after the change to confirm they still pass with the new `t()`-based rendering.

- [ ] **Step 3: Wire `useTranslation` into both components**

`src/components/modals/CatalogPickerModal.jsx`, change:

```jsx
import React from "react";
import styled from "styled-components";
import Button from "../ui/Button";
```

to:

```jsx
import React from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import Button from "../ui/Button";
```

Change:

```jsx
function CatalogPickerModal({
  visible,
  catalogItems,
  onPick,
  onClose,
  errorMessage,
}) {
  if (!visible) return null;

  const groups = groupByCategory(catalogItems);

  return (
    <Overlay onClick={onClose}>
      <ModalInner onClick={(e) => e.stopPropagation()}>
        <Title>Vybrať z katalógu</Title>
        {errorMessage && <ErrorText>Chyba: {errorMessage}</ErrorText>}
```

to:

```jsx
function CatalogPickerModal({
  visible,
  catalogItems,
  onPick,
  onClose,
  errorMessage,
}) {
  const { t } = useTranslation();

  if (!visible) return null;

  const groups = groupByCategory(catalogItems);

  return (
    <Overlay onClick={onClose}>
      <ModalInner onClick={(e) => e.stopPropagation()}>
        <Title>{t("item.pickFromCatalog")}</Title>
        {errorMessage && (
          <ErrorText>{t("common.errorPrefix", { message: errorMessage })}</ErrorText>
        )}
```

Change:

```jsx
        <Button visible clicked={onClose}>
          Zatvoriť
        </Button>
```

to:

```jsx
        <Button visible clicked={onClose}>
          {t("common.close")}
        </Button>
```

`src/components/ListEditorForm/ListEditorForm.jsx`, change:

```jsx
import React from "react";
import styled from "styled-components";
import Button from "../ui/Button";
```

to:

```jsx
import React from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import Button from "../ui/Button";
```

Change:

```jsx
  const currentValue = updating ? listItemUpdating.listItemText : listItemText;
  const suggestions = updating
    ? []
    : filterCatalogItems(catalogItems, currentValue);

  return (
    <form onSubmit={onSubmit}>
      <ListEditorFormTextarea value={currentValue} onChange={onChange} />
      {errorMessage && <ErrorText>Chyba: {errorMessage}</ErrorText>}
```

to:

```jsx
  const { t } = useTranslation();
  const currentValue = updating ? listItemUpdating.listItemText : listItemText;
  const suggestions = updating
    ? []
    : filterCatalogItems(catalogItems, currentValue);

  return (
    <form onSubmit={onSubmit}>
      <ListEditorFormTextarea value={currentValue} onChange={onChange} />
      {errorMessage && (
        <ErrorText>{t("common.errorPrefix", { message: errorMessage })}</ErrorText>
      )}
```

Change:

```jsx
        <Button visible clicked={onCancel}>
          Zrušiť
        </Button>
```

to:

```jsx
        <Button visible clicked={onCancel}>
          {t("common.cancel")}
        </Button>
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/components/modals/CatalogPickerModal.test.jsx src/components/ListEditorForm/ListEditorForm.test.jsx`
Expected: PASS (all tests in both files, including the new ones).

- [ ] **Step 5: Run the full test suite, lint, and build**

Run: `npm run test && npm run lint && npm run build`
Expected: all tests PASS, lint reports no new errors, build succeeds.

- [ ] **Step 6: Commit**

```bash
git add src/components/modals/CatalogPickerModal.jsx src/components/modals/CatalogPickerModal.test.jsx src/components/ListEditorForm/ListEditorForm.jsx src/components/ListEditorForm/ListEditorForm.test.jsx
git commit -m "Translate CatalogPickerModal and ListEditorForm"
```

---

### Task 9: `SaveToCatalogModal.jsx`

**Files:**

- Modify: `src/components/modals/SaveToCatalogModal.jsx`
- Test: `src/components/modals/SaveToCatalogModal.test.jsx` (extend existing)

**Interfaces:**

- Consumes: `catalog.categoryTooShort`, `catalog.saveModalPrompt`, `catalog.categoryPlaceholder`, `common.errorPrefix`, `catalog.save`, `catalog.skip` from `sk.json` (Task 1).
- `catalog.saveModalPrompt` is the third and last `Trans`-based migration in this plan.

**Correction from Task 5's discovery:** `sk.json`'s `catalog.saveModalPrompt` currently reads `"Uložiť <0>{{itemText}}</0> do katalógu?"` (written before this was known) — the `<0>` index is wrong, for the same reason as Task 7's `deleteModal.confirm` correction. This string's `Trans` children are: `"Uložiť "` (leading text, index 0), `<strong>` (index 1), `" do katalógu?"` (trailing text, index 2) — so the `<strong>` is index **1**, not 0. As part of this task's Step 3, also edit `src/locales/sk.json` to change `catalog.saveModalPrompt` to `"Uložiť <1>{{itemText}}</1> do katalógu?"`. Trust the covering bold-text test over assumption if anything still looks off.

- [ ] **Step 1: Write the failing test**

Add to `src/components/modals/SaveToCatalogModal.test.jsx` (add `import "../../i18n";` near the top; add this test to the existing `describe("SaveToCatalogModal", ...)` block):

```jsx
  it("renders the item text in bold within the translated save prompt", () => {
    renderModal();
    expect(screen.getByText("Mlieko", { selector: "strong" })).toBeInTheDocument();
    expect(screen.getByText(/do katalógu\?/)).toBeInTheDocument();
  });
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run src/components/modals/SaveToCatalogModal.test.jsx`
Expected: likely passes immediately (unchanged Slovak text and existing `<strong>{itemText}</strong>` markup) — proceed to Step 3 regardless, and re-confirm this specific assertion still passes after the `Trans` rewrite, which is the real signal that the index numbering is correct.

- [ ] **Step 3: Wire `useTranslation`/`Trans` into `SaveToCatalogModal.jsx`**

Change:

```jsx
import React, { useState } from "react";
import styled from "styled-components";
import Button from "../ui/Button";
import Input from "../ui/Input";
```

to:

```jsx
import React, { useState } from "react";
import styled from "styled-components";
import { Trans, useTranslation } from "react-i18next";
import Button from "../ui/Button";
import Input from "../ui/Input";
```

Change:

```jsx
function SaveToCatalogModal({
  visible,
  itemText,
  categories,
  catalogError,
  onSave,
  onSkip,
}) {
  const [category, setCategory] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState(null);

  if (!visible) return null;
```

to:

```jsx
function SaveToCatalogModal({
  visible,
  itemText,
  categories,
  catalogError,
  onSave,
  onSkip,
}) {
  const { t } = useTranslation();
  const [category, setCategory] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState(null);

  if (!visible) return null;
```

Change:

```jsx
  const handleSave = async () => {
    if (!trimmedCategory) return;
    setLocalError(null);
    if (trimmedCategory.length < 3) {
      setLocalError("Kategória musí mať aspoň 3 znaky");
      return;
    }
```

to:

```jsx
  const handleSave = async () => {
    if (!trimmedCategory) return;
    setLocalError(null);
    if (trimmedCategory.length < 3) {
      setLocalError(t("catalog.categoryTooShort"));
      return;
    }
```

Change:

```jsx
      <div>
        Uložiť <strong>{itemText}</strong> do katalógu?
      </div>
      <Input
        placeholder="Kategória"
        value={category}
        inputChanged={(e) => setCategory(e.target.value)}
      />
```

to:

```jsx
      <div>
        <Trans i18nKey="catalog.saveModalPrompt" values={{ itemText }}>
          Uložiť <strong>{{ itemText }}</strong> do katalógu?
        </Trans>
      </div>
      <Input
        placeholder={t("catalog.categoryPlaceholder")}
        value={category}
        inputChanged={(e) => setCategory(e.target.value)}
      />
```

Change:

```jsx
      {(catalogError || localError) && (
        <ErrorText>Chyba: {catalogError || localError}</ErrorText>
      )}
      <Button
        visible
        clicked={handleSave}
        disabled={submitting || !trimmedCategory}
      >
        Uložiť
      </Button>
      <Button visible clicked={handleSkip}>
        Preskočiť
      </Button>
```

to:

```jsx
      {(catalogError || localError) && (
        <ErrorText>
          {t("common.errorPrefix", { message: catalogError || localError })}
        </ErrorText>
      )}
      <Button
        visible
        clicked={handleSave}
        disabled={submitting || !trimmedCategory}
      >
        {t("catalog.save")}
      </Button>
      <Button visible clicked={handleSkip}>
        {t("catalog.skip")}
      </Button>
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run src/components/modals/SaveToCatalogModal.test.jsx`
Expected: PASS (all 8 tests in the file — the 7 pre-existing plus the new one). Pay particular attention to the pre-existing "shows an error and does not call onSave for a too-short category" test, since it asserts `screen.getByText(/Kategória musí mať aspoň 3 znaky/)` — confirm this still passes now that the string comes from `t("catalog.categoryTooShort")` instead of a raw literal.

- [ ] **Step 5: Run the full test suite, lint, and build**

Run: `npm run test && npm run lint && npm run build`
Expected: all tests PASS, lint reports no new errors, build succeeds.

- [ ] **Step 6: Commit**

```bash
git add src/components/modals/SaveToCatalogModal.jsx src/components/modals/SaveToCatalogModal.test.jsx
git commit -m "Translate SaveToCatalogModal"
```

---

### Task 10: `ShareListModal.jsx`

**Files:**

- Modify: `src/components/modals/ShareListModal.jsx`
- Test: `src/components/modals/ShareListModal.test.jsx` (new)

**Interfaces:**

- Consumes: `list.share`, `common.emailPlaceholder`, `share.invite`, `share.sharedWith`, `share.remove`, `common.close` from `sk.json` (Task 1).

- [ ] **Step 1: Write the failing test**

Create `src/components/modals/ShareListModal.test.jsx`:

```jsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../../i18n";
import theme from "../../theme";
import ShareListModal from "./ShareListModal";

function renderModal(props = {}) {
  const onShare = vi.fn().mockResolvedValue();
  const onRemoveShare = vi.fn();
  const onClose = vi.fn();
  render(
    <ThemeProvider theme={theme}>
      <ShareListModal
        listId="list-1"
        listData={{ sharedWith: {} }}
        ownerId="owner-uid"
        onShare={onShare}
        onRemoveShare={onRemoveShare}
        onClose={onClose}
        {...props}
      />
    </ThemeProvider>,
  );
  return { onShare, onRemoveShare, onClose };
}

describe("ShareListModal translated labels", () => {
  it("shows the translated title, email placeholder, invite, and close labels", () => {
    renderModal();

    expect(screen.getByText("Zdieľať zoznam")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("e-mailová adresa")).toBeInTheDocument();
    expect(screen.getByText("Pozvať")).toBeInTheDocument();
    expect(screen.getByText("Zatvoriť")).toBeInTheDocument();
  });

  it("shows the translated 'shared with' label and remove button for a member", () => {
    renderModal({
      listData: { sharedWith: { "member-uid": "bob@example.com" } },
    });

    expect(screen.getByText("Zdieľané s:")).toBeInTheDocument();
    expect(screen.getByText("Odobrať")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run src/components/modals/ShareListModal.test.jsx`
Expected: likely passes immediately (unchanged Slovak text) — proceed to Step 3 regardless, same reasoning as prior tasks.

- [ ] **Step 3: Wire `useTranslation` into `ShareListModal.jsx`**

Change:

```jsx
import React, { useState } from "react";
import styled from "styled-components";
import Button from "../ui/Button";
import Input from "../ui/Input";
```

to:

```jsx
import React, { useState } from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import Button from "../ui/Button";
import Input from "../ui/Input";
```

Change:

```jsx
function ShareListModal({
  listId,
  listData,
  ownerId,
  onShare,
  onRemoveShare,
  onClose,
}) {
  const [email, setEmail] = useState("");
  const [localError, setLocalError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
```

to:

```jsx
function ShareListModal({
  listId,
  listData,
  ownerId,
  onShare,
  onRemoveShare,
  onClose,
}) {
  const { t } = useTranslation();
  const [email, setEmail] = useState("");
  const [localError, setLocalError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
```

Change:

```jsx
        <Title>Zdieľať zoznam</Title>

        <div>
          <Input
            type="email"
            placeholder="e-mailová adresa"
            value={email}
            inputChanged={(e) => setEmail(e.target.value)}
          />
          {localError && <ErrorText>{localError}</ErrorText>}
          <Button visible clicked={handleShare} disabled={submitting}>
            Pozvať
          </Button>
        </div>

        {members.length > 0 && (
          <div style={{ marginTop: "15px" }}>
            <strong>Zdieľané s:</strong>
            {members.map((member) => (
              <MemberRow key={member.uid}>
                <MemberEmail>{member.email}</MemberEmail>
                {member.uid !== ownerId && (
                  <RemoveBtn onClick={() => onRemoveShare(listId, member.uid)}>
                    Odobrať
                  </RemoveBtn>
                )}
              </MemberRow>
            ))}
          </div>
        )}

        <Button visible clicked={onClose} style={{ marginTop: "10px" }}>
          Zatvoriť
        </Button>
```

to:

```jsx
        <Title>{t("list.share")}</Title>

        <div>
          <Input
            type="email"
            placeholder={t("common.emailPlaceholder")}
            value={email}
            inputChanged={(e) => setEmail(e.target.value)}
          />
          {localError && <ErrorText>{localError}</ErrorText>}
          <Button visible clicked={handleShare} disabled={submitting}>
            {t("share.invite")}
          </Button>
        </div>

        {members.length > 0 && (
          <div style={{ marginTop: "15px" }}>
            <strong>{t("share.sharedWith")}</strong>
            {members.map((member) => (
              <MemberRow key={member.uid}>
                <MemberEmail>{member.email}</MemberEmail>
                {member.uid !== ownerId && (
                  <RemoveBtn onClick={() => onRemoveShare(listId, member.uid)}>
                    {t("share.remove")}
                  </RemoveBtn>
                )}
              </MemberRow>
            ))}
          </div>
        )}

        <Button visible clicked={onClose} style={{ marginTop: "10px" }}>
          {t("common.close")}
        </Button>
```

`localError` (rendered plainly above, unchanged) holds whatever message `onShare` rejects with — that message is already translated text by the time it arrives here, since it originates from `ListsContext.jsx`'s `shareList` function (Task 11 wires that through `t("share.userNotFound")`), not a raw literal in this file.

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run src/components/modals/ShareListModal.test.jsx`
Expected: PASS (2 tests).

- [ ] **Step 5: Run the full test suite, lint, and build**

Run: `npm run test && npm run lint && npm run build`
Expected: all tests PASS, lint reports no new errors, build succeeds.

- [ ] **Step 6: Commit**

```bash
git add src/components/modals/ShareListModal.jsx src/components/modals/ShareListModal.test.jsx
git commit -m "Translate ShareListModal"
```

---

### Task 11: `ListsContext.jsx`

**Files:**

- Modify: `src/contexts/ListsContext.jsx`

**Interfaces:**

- Consumes: `list.notEmpty`, `share.userNotFound` from `sk.json` (Task 1).
- `ListsProvider` is a function component, so `useTranslation()` works directly inside it — same as everywhere else in this plan.

No new test file — `ListsContext.jsx` has no existing test file today (mirrors the codebase's existing precedent of not testing context providers directly; their error-message composition is exercised indirectly through `ListEditorPage.jsx`'s tests once Task 13 adds real page-render coverage there). Verified via the full suite/lint/build plus the manual smoke test in Task 14.

- [ ] **Step 1: Wire `useTranslation` into `ListsContext.jsx`**

Change:

```jsx
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  createItem as serviceCreateItem,
```

to:

```jsx
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import {
  createItem as serviceCreateItem,
```

Change:

```jsx
export function ListsProvider({ children }) {
  const { user } = useAuth();
  const [lists, setLists] = useState(null);
```

to:

```jsx
export function ListsProvider({ children }) {
  const { user } = useAuth();
  const { t } = useTranslation();
  const [lists, setLists] = useState(null);
```

Change:

```jsx
    if (listHasItems) {
      const listName = lists?.[listId]?.listName || listId;
      setListsError(
        `Zoznam "${listName}" nie je prázdny. Pred zmazaním zoznamu vymažte položky.`,
      );
      return;
    }
```

to:

```jsx
    if (listHasItems) {
      const listName = lists?.[listId]?.listName || listId;
      setListsError(t("list.notEmpty", { name: listName }));
      return;
    }
```

Change:

```jsx
    if (!invitee) {
      setListsError("Používateľ s týmto e-mailom neexistuje.");
      return;
    }
```

to:

```jsx
    if (!invitee) {
      setListsError(t("share.userNotFound"));
      return;
    }
```

- [ ] **Step 2: Run the full test suite, lint, and build**

Run: `npm run test && npm run lint && npm run build`
Expected: all tests PASS, lint reports no new errors, build succeeds.

- [ ] **Step 3: Commit**

```bash
git add src/contexts/ListsContext.jsx
git commit -m "Translate ListsContext error messages"
```

---

### Task 12: `HomePage.jsx`

**Files:**

- Modify: `src/pages/HomePage.jsx`
- Test: `src/pages/HomePage.test.jsx` (new)

**Interfaces:**

- Consumes: `home.shoppingListLink`, `auth.login`, `auth.accessPrompt` from `sk.json` (Task 1). `"Čo nakúpiť"` stays hardcoded (see Global Constraints).

- [ ] **Step 1: Write the failing tests**

Create `src/pages/HomePage.test.jsx`:

```jsx
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import "../i18n";
import { useAuth } from "../contexts/AuthContext";
import HomePage from "./HomePage";

vi.mock("../contexts/AuthContext", () => ({
  useAuth: vi.fn(),
}));

function renderHomePage() {
  return render(
    <MemoryRouter>
      <HomePage />
    </MemoryRouter>,
  );
}

describe("HomePage", () => {
  it("shows the translated login prompt when logged out", () => {
    useAuth.mockReturnValue({ user: null });

    renderHomePage();

    expect(screen.getByText("Pre prístup k zoznamom")).toBeInTheDocument();
    expect(screen.getByText("Prihlásenie")).toBeInTheDocument();
  });

  it("shows the translated shopping-list link and untranslated brand name when logged in", () => {
    useAuth.mockReturnValue({ user: { uid: "u1" } });

    renderHomePage();

    expect(screen.getByText("Nákupný zoznam")).toBeInTheDocument();
    expect(screen.getByText("Čo nakúpiť")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run src/pages/HomePage.test.jsx`
Expected: likely passes immediately (unchanged Slovak text, and the brand name was never translated) — proceed to Step 3 regardless.

- [ ] **Step 3: Wire `useTranslation` into `HomePage.jsx`**

Change:

```jsx
import React from "react";
import { NavLink } from "react-router-dom";
import styled from "styled-components";
import { useAuth } from "../contexts/AuthContext";
```

to:

```jsx
import React from "react";
import { NavLink } from "react-router-dom";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import { useAuth } from "../contexts/AuthContext";
```

Change:

```jsx
function HomePage() {
  const { user } = useAuth();

  if (user) {
    return (
      <div>
        <HomeSubtitle to="/list-editor">
          <p>Nákupný zoznam</p>
        </HomeSubtitle>
        <HomeTitle to="/list-editor">Čo nakúpiť</HomeTitle>
      </div>
    );
  }

  return (
    <div>
      <br />
      <LoginLink to="/login">Pre prístup k zoznamom</LoginLink>
      <br />
      <br />
      <LoginSubtitle to="/login">Prihlásenie</LoginSubtitle>
    </div>
  );
}
```

to:

```jsx
function HomePage() {
  const { user } = useAuth();
  const { t } = useTranslation();

  if (user) {
    return (
      <div>
        <HomeSubtitle to="/list-editor">
          <p>{t("home.shoppingListLink")}</p>
        </HomeSubtitle>
        <HomeTitle to="/list-editor">Čo nakúpiť</HomeTitle>
      </div>
    );
  }

  return (
    <div>
      <br />
      <LoginLink to="/login">{t("auth.accessPrompt")}</LoginLink>
      <br />
      <br />
      <LoginSubtitle to="/login">{t("auth.login")}</LoginSubtitle>
    </div>
  );
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run src/pages/HomePage.test.jsx`
Expected: PASS (2 tests).

- [ ] **Step 5: Run the full test suite, lint, and build**

Run: `npm run test && npm run lint && npm run build`
Expected: all tests PASS, lint reports no new errors, build succeeds.

- [ ] **Step 6: Commit**

```bash
git add src/pages/HomePage.jsx src/pages/HomePage.test.jsx
git commit -m "Translate HomePage"
```

---

### Task 13: `LoginPage.jsx`

**Files:**

- Modify: `src/pages/LoginPage.jsx`
- Test: `src/pages/LoginPage.test.jsx` (new)

**Interfaces:**

- Consumes: `auth.login`, `auth.signup`, `auth.switchToPrefix`, `common.errorPrefix`, `auth.resetInstructions`, `common.emailPlaceholder`, `auth.passwordPlaceholder`, `auth.createNewPassword`, `auth.backToLogin`, `auth.resetLinkSent`, `auth.forgotPassword` from `sk.json` (Task 1).
- `submitButtonCaption`/`switchAuthModeCaption` reuse `auth.login`/`auth.signup` in both ternary branches, rather than four separate keys (per the design spec's Deduplication table).

- [ ] **Step 1: Write the failing tests**

Create `src/pages/LoginPage.test.jsx`:

```jsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import "../i18n";
import { useAuth } from "../contexts/AuthContext";
import LoginPage from "./LoginPage";

const baseAuth = {
  user: null,
  loading: false,
  authError: null,
  passwordResetSent: false,
  login: vi.fn(),
  signup: vi.fn(),
  resetPassword: vi.fn(),
  clearAuthError: vi.fn(),
};

vi.mock("../contexts/AuthContext", () => ({
  useAuth: vi.fn(),
}));

function renderLoginPage() {
  return render(
    <MemoryRouter>
      <LoginPage />
    </MemoryRouter>,
  );
}

describe("LoginPage", () => {
  it("shows the translated login submit button and switch-mode link by default", () => {
    useAuth.mockReturnValue({ ...baseAuth });

    renderLoginPage();

    expect(screen.getByText("Prihlásenie")).toBeInTheDocument();
    expect(screen.getByText("Registrácia")).toBeInTheDocument();
    expect(screen.getByText("Zabudnuté heslo?")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("e-mailová adresa")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("heslo")).toBeInTheDocument();
  });

  it("shows the translated password-reset modal instructions", async () => {
    useAuth.mockReturnValue({ ...baseAuth });

    renderLoginPage();
    await userEvent.click(screen.getByText("Zabudnuté heslo?"));

    expect(
      screen.getByText(/Skontrolujte alebo vypíšte prihlasovaciu/),
    ).toBeInTheDocument();
    expect(screen.getByText("Vytvoriť nové heslo")).toBeInTheDocument();
    expect(screen.getByText("Späť na prihlásenie")).toBeInTheDocument();
  });

  it("shows the translated reset-sent confirmation with the interpolated email", async () => {
    useAuth.mockReturnValue({
      ...baseAuth,
      passwordResetSent: true,
    });

    renderLoginPage();
    await userEvent.click(screen.getByText("Zabudnuté heslo?"));

    expect(
      screen.getByText(/Na e-mail .* bude zaslaný odkaz/),
    ).toBeInTheDocument();
  });

  it("shows the translated error prefix when authError is set", () => {
    useAuth.mockReturnValue({ ...baseAuth, authError: "invalid credentials" });

    renderLoginPage();

    expect(screen.getByText(/Chyba: invalid credentials/)).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/pages/LoginPage.test.jsx`
Expected: likely passes immediately (unchanged Slovak text) — proceed to Step 3 regardless.

- [ ] **Step 3: Wire `useTranslation` into `LoginPage.jsx`**

Change:

```jsx
import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import styled from "styled-components";
import { useAuth } from "../contexts/AuthContext";
import Input from "../components/ui/Input";
import Button from "../components/ui/Button";
import Spinner from "../components/ui/Spinner";
```

to:

```jsx
import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import { useAuth } from "../contexts/AuthContext";
import Input from "../components/ui/Input";
import Button from "../components/ui/Button";
import Spinner from "../components/ui/Spinner";
```

Change:

```jsx
function LoginPage() {
  const navigate = useNavigate();
  const {
    user,
    loading,
    authError,
    passwordResetSent,
    login,
    signup,
    resetPassword,
    clearAuthError,
  } = useAuth();
```

to:

```jsx
function LoginPage() {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const {
    user,
    loading,
    authError,
    passwordResetSent,
    login,
    signup,
    resetPassword,
    clearAuthError,
  } = useAuth();
```

Change:

```jsx
  const submitButtonCaption = isSigningUp ? "Registrácia" : "Prihlásenie";
  const switchAuthModeCaption = isSigningUp ? "Prihlásenie" : "Registrácia";

  const errorEl = authError ? <ErrorText>Chyba: {authError}</ErrorText> : null;
```

to:

```jsx
  const submitButtonCaption = isSigningUp ? t("auth.signup") : t("auth.login");
  const switchAuthModeCaption = isSigningUp ? t("auth.login") : t("auth.signup");

  const errorEl = authError ? (
    <ErrorText>{t("common.errorPrefix", { message: authError })}</ErrorText>
  ) : null;
```

Change:

```jsx
            <div>
              Skontrolujte alebo vypíšte prihlasovaciu e-mailovú adresu:
            </div>
            <Input
              type="email"
              placeholder="e-mailová adresa"
              value={email}
              inputChanged={(e) => setEmail(e.target.value)}
            />
            <Button
              visible
              clicked={() => resetPassword(email)}
              btnType="plain"
            >
              Vytvoriť nové heslo
            </Button>
            <Button
              visible
              clicked={hidePasswordResetModalHandler}
              btnType="plain"
            >
              Späť na prihlásenie
            </Button>
          </>
        ) : (
          <>
            {`Na e-mail ${email} bude zaslaný odkaz na vytvorenie nového hesla.`}
            <Button
              visible
              clicked={hidePasswordResetModalHandler}
              btnType="plain"
            >
              Späť na prihlásenie
            </Button>
          </>
        )}
```

to:

```jsx
            <div>{t("auth.resetInstructions")}</div>
            <Input
              type="email"
              placeholder={t("common.emailPlaceholder")}
              value={email}
              inputChanged={(e) => setEmail(e.target.value)}
            />
            <Button
              visible
              clicked={() => resetPassword(email)}
              btnType="plain"
            >
              {t("auth.createNewPassword")}
            </Button>
            <Button
              visible
              clicked={hidePasswordResetModalHandler}
              btnType="plain"
            >
              {t("auth.backToLogin")}
            </Button>
          </>
        ) : (
          <>
            {t("auth.resetLinkSent", { email })}
            <Button
              visible
              clicked={hidePasswordResetModalHandler}
              btnType="plain"
            >
              {t("auth.backToLogin")}
            </Button>
          </>
        )}
```

Change:

```jsx
        <Input
          type="email"
          placeholder="e-mailová adresa"
          value={email}
          inputChanged={(e) => setEmail(e.target.value)}
        />
        <Input
          type="password"
          placeholder="heslo"
          value={password}
          inputChanged={(e) => setPassword(e.target.value)}
        />
```

to:

```jsx
        <Input
          type="email"
          placeholder={t("common.emailPlaceholder")}
          value={email}
          inputChanged={(e) => setEmail(e.target.value)}
        />
        <Input
          type="password"
          placeholder={t("auth.passwordPlaceholder")}
          value={password}
          inputChanged={(e) => setPassword(e.target.value)}
        />
```

Change:

```jsx
      <Button
        visible
        clicked={() => setIsSigningUp((prev) => !prev)}
        btnType="warning"
      >
        Prepnúť na: {switchAuthModeCaption}
      </Button>
      <Button visible clicked={showPasswordResetModalHandler} btnType="plain">
        Zabudnuté heslo?
      </Button>
```

to:

```jsx
      <Button
        visible
        clicked={() => setIsSigningUp((prev) => !prev)}
        btnType="warning"
      >
        {t("auth.switchToPrefix")} {switchAuthModeCaption}
      </Button>
      <Button visible clicked={showPasswordResetModalHandler} btnType="plain">
        {t("auth.forgotPassword")}
      </Button>
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/pages/LoginPage.test.jsx`
Expected: PASS (4 tests).

- [ ] **Step 5: Run the full test suite, lint, and build**

Run: `npm run test && npm run lint && npm run build`
Expected: all tests PASS, lint reports no new errors, build succeeds.

- [ ] **Step 6: Commit**

```bash
git add src/pages/LoginPage.jsx src/pages/LoginPage.test.jsx
git commit -m "Translate LoginPage"
```

---

### Task 14: `ListEditorPage.jsx`

**Files:**

- Modify: `src/pages/ListEditorPage.jsx`
- Test: `src/pages/ListEditorPage.test.jsx` (extend existing — this is the first task adding real page-render tests to this file, which today only tests its exported `isDuplicateListItem`/`isNameTooShort` pure helpers)

**Interfaces:**

- Consumes: `auth.accessPrompt`, `auth.login`, `item.textRequired`, `item.textTooShort`, `item.duplicate`, `list.nameRequired`, `list.nameTooShort`, `list.duplicateName`, `item.editSubmit`, `item.addSubmit`, `common.errorPrefix` from `sk.json` (Task 1). All of these are used 2-3× within this single file (per the design spec's Deduplication table) — each occurrence gets the same `t()` call, not separate keys.

This is the largest, most complex file in the migration: it consumes `useAuth()`, `useLists()`, and `useCatalog()`, so its test needs to mock all three (mirroring the context-mocking approach `ListOfLists.test.jsx` and `NavigationItems.test.jsx` already use for a subset of these).

- [ ] **Step 1: Write the failing tests**

Add to `src/pages/ListEditorPage.test.jsx` (it currently only imports `isDuplicateListItem`/`isNameTooShort` and tests those — add these new imports/mocks/tests alongside the existing content, don't remove anything):

```jsx
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider } from "styled-components";
import { vi } from "vitest";
import "../i18n";
import { useAuth } from "../contexts/AuthContext";
import { useLists } from "../contexts/ListsContext";
import { useCatalog } from "../contexts/CatalogContext";
import theme from "../theme";
import ListEditorPage from "./ListEditorPage";

vi.mock("../contexts/AuthContext", () => ({ useAuth: vi.fn() }));
vi.mock("../contexts/ListsContext", () => ({ useLists: vi.fn() }));
vi.mock("../contexts/CatalogContext", () => ({ useCatalog: vi.fn() }));

const baseLists = {
  lists: {},
  loadingLists: false,
  currentListId: null,
  currentListName: null,
  items: null,
  loadingItems: false,
  listsError: null,
  selectList: vi.fn(),
  createList: vi.fn(),
  updateList: vi.fn(),
  deleteList: vi.fn(),
  createItem: vi.fn(),
  updateItem: vi.fn(),
  deleteItem: vi.fn(),
  shareList: vi.fn(),
  removeShare: vi.fn(),
  clearListsError: vi.fn(),
};
const baseCatalog = {
  catalogItems: [],
  categories: [],
  isInCatalog: () => false,
  saveToCatalog: vi.fn(),
  catalogError: null,
  clearCatalogError: vi.fn(),
};

function renderPage() {
  return render(
    <MemoryRouter>
      <ThemeProvider theme={theme}>
        <ListEditorPage />
      </ThemeProvider>
    </MemoryRouter>,
  );
}

describe("ListEditorPage logged-out view", () => {
  it("shows the translated login prompt and link", () => {
    useAuth.mockReturnValue({ user: null });
    useLists.mockReturnValue(baseLists);
    useCatalog.mockReturnValue(baseCatalog);

    renderPage();

    expect(screen.getByText("Pre prístup k zoznamom")).toBeInTheDocument();
    expect(screen.getByText(/Prihlásenie/)).toBeInTheDocument();
  });
});

describe("ListEditorPage logged-in empty state", () => {
  it("shows the translated 'no lists' message", () => {
    useAuth.mockReturnValue({ user: { uid: "user-1", email: "alice@example.com" } });
    useLists.mockReturnValue({ ...baseLists, lists: {} });
    useCatalog.mockReturnValue(baseCatalog);

    renderPage();

    expect(screen.getByText("Nemáte žiadne zoznamy")).toBeInTheDocument();
  });
});
```

The existing file imports `describe, expect, it` from `vitest` for the pure-helper tests — add `vi` to that same import line rather than duplicating it (the code above shows `vi` imported separately only for clarity; merge it into the file's existing `vitest` import line instead).

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/pages/ListEditorPage.test.jsx`
Expected: likely passes immediately for the logged-out case (unchanged Slovak text); the "no lists" test also likely passes immediately. Proceed to Step 3 regardless — the real signal is that all tests (including the pre-existing helper tests) still pass after the `t()` wiring, and that this file's mocking approach (three context mocks + Router + Theme) actually works, which is new for this file.

- [ ] **Step 3: Wire `useTranslation` into `ListEditorPage.jsx`**

Change:

```jsx
import React, { useState } from "react";
import { NavLink } from "react-router-dom";
import styled from "styled-components";
import { useLists } from "../contexts/ListsContext";
import { useAuth } from "../contexts/AuthContext";
import { useCatalog } from "../contexts/CatalogContext";
```

to:

```jsx
import React, { useState } from "react";
import { NavLink } from "react-router-dom";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import { useLists } from "../contexts/ListsContext";
import { useAuth } from "../contexts/AuthContext";
import { useCatalog } from "../contexts/CatalogContext";
```

Change:

```jsx
function ListEditorPage() {
  const { user } = useAuth();
  const {
```

to:

```jsx
function ListEditorPage() {
  const { user } = useAuth();
  const { t } = useTranslation();
  const {
```

Change:

```jsx
  if (!user) {
    return (
      <LoginMessage>
        <br />
        Pre prístup k zoznamom
        <br />
        <br />
        <NavLink to="/login">{`>> Prihlásenie << `}</NavLink>
      </LoginMessage>
    );
  }
```

to:

```jsx
  if (!user) {
    return (
      <LoginMessage>
        <br />
        {t("auth.accessPrompt")}
        <br />
        <br />
        <NavLink to="/login">{`>> ${t("auth.login")} << `}</NavLink>
      </LoginMessage>
    );
  }
```

Change (the `editingItem` branch of `listItemFormSubmitHandler`):

```jsx
    if (editingItem) {
      if (!editingItem.listItemText.trim()) {
        setLocalError("Položka zoznamu neobsahuje žiadny text");
        return;
      }
      if (isNameTooShort(editingItem.listItemText)) {
        setLocalError("Položka zoznamu musí mať aspoň 3 znaky");
        return;
      }
```

to:

```jsx
    if (editingItem) {
      if (!editingItem.listItemText.trim()) {
        setLocalError(t("item.textRequired"));
        return;
      }
      if (isNameTooShort(editingItem.listItemText)) {
        setLocalError(t("item.textTooShort"));
        return;
      }
```

Change (the new-item branch of the same handler):

```jsx
    } else {
      if (!listItemText.trim()) {
        setLocalError("Položka zoznamu neobsahuje žiadny text");
        return;
      }
      if (isNameTooShort(listItemText)) {
        setLocalError("Položka zoznamu musí mať aspoň 3 znaky");
        return;
      }
      if (isDuplicateListItem(items, listItemText)) {
        setLocalError("Táto položka sa už v zozname nachádza");
        return;
      }
```

to:

```jsx
    } else {
      if (!listItemText.trim()) {
        setLocalError(t("item.textRequired"));
        return;
      }
      if (isNameTooShort(listItemText)) {
        setLocalError(t("item.textTooShort"));
        return;
      }
      if (isDuplicateListItem(items, listItemText)) {
        setLocalError(t("item.duplicate"));
        return;
      }
```

Change both `handlePickCatalogItemFromPicker` and `handlePickCatalogItemFromAutocomplete`:

```jsx
  const handlePickCatalogItemFromPicker = async (text) => {
    if (isDuplicateListItem(items, text)) {
      setLocalError("Táto položka sa už v zozname nachádza");
      return;
    }
    await createItem(text);
    setIsCatalogPickerVisible(false);
  };

  const handlePickCatalogItemFromAutocomplete = async (text) => {
    if (isDuplicateListItem(items, text)) {
      setLocalError("Táto položka sa už v zozname nachádza");
      return;
    }
    await createItem(text);
    setListItemText("");
  };
```

to:

```jsx
  const handlePickCatalogItemFromPicker = async (text) => {
    if (isDuplicateListItem(items, text)) {
      setLocalError(t("item.duplicate"));
      return;
    }
    await createItem(text);
    setIsCatalogPickerVisible(false);
  };

  const handlePickCatalogItemFromAutocomplete = async (text) => {
    if (isDuplicateListItem(items, text)) {
      setLocalError(t("item.duplicate"));
      return;
    }
    await createItem(text);
    setListItemText("");
  };
```

Change `listCreateSubmitHandler`:

```jsx
  const listCreateSubmitHandler = async () => {
    if (!newListName.trim()) {
      setLocalError("Zoznam musí mať názov");
      return;
    }
    if (isNameTooShort(newListName)) {
      setLocalError("Názov zoznamu musí mať aspoň 3 znaky");
      return;
    }
    if (lists && Object.values(lists).some((l) => l.listName === newListName)) {
      setLocalError(`Zoznam s názvom ${newListName} už existuje`);
      return;
    }
```

to:

```jsx
  const listCreateSubmitHandler = async () => {
    if (!newListName.trim()) {
      setLocalError(t("list.nameRequired"));
      return;
    }
    if (isNameTooShort(newListName)) {
      setLocalError(t("list.nameTooShort"));
      return;
    }
    if (lists && Object.values(lists).some((l) => l.listName === newListName)) {
      setLocalError(t("list.duplicateName", { name: newListName }));
      return;
    }
```

Change `listUpdateSubmitHandler` identically:

```jsx
  const listUpdateSubmitHandler = async () => {
    if (!newListName.trim()) {
      setLocalError("Zoznam musí mať názov");
      return;
    }
    if (isNameTooShort(newListName)) {
      setLocalError("Názov zoznamu musí mať aspoň 3 znaky");
      return;
    }
    if (lists && Object.values(lists).some((l) => l.listName === newListName)) {
      setLocalError(`Zoznam s názvom ${newListName} už existuje`);
      return;
    }
```

to:

```jsx
  const listUpdateSubmitHandler = async () => {
    if (!newListName.trim()) {
      setLocalError(t("list.nameRequired"));
      return;
    }
    if (isNameTooShort(newListName)) {
      setLocalError(t("list.nameTooShort"));
      return;
    }
    if (lists && Object.values(lists).some((l) => l.listName === newListName)) {
      setLocalError(t("list.duplicateName", { name: newListName }));
      return;
    }
```

Change the render section's `submitButtonCaption` and error display:

```jsx
  const error = listsError || localError;
  const isUpdating = !!editingItem;
  const submitButtonCaption = isUpdating ? "Upraviť" : "Pridať";
  const isListModalVisible = !!listModalMode;

  return (
    <div>
      {error && <ErrorText>Chyba: {error}</ErrorText>}
```

to:

```jsx
  const error = listsError || localError;
  const isUpdating = !!editingItem;
  const submitButtonCaption = isUpdating
    ? t("item.editSubmit")
    : t("item.addSubmit");
  const isListModalVisible = !!listModalMode;

  return (
    <div>
      {error && (
        <ErrorText>{t("common.errorPrefix", { message: error })}</ErrorText>
      )}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/pages/ListEditorPage.test.jsx`
Expected: PASS (the pre-existing `isDuplicateListItem`/`isNameTooShort` tests plus the 2 new page-render tests).

- [ ] **Step 5: Run the full test suite, lint, and build**

Run: `npm run test && npm run lint && npm run build`
Expected: all tests PASS, lint reports no new errors, build succeeds.

- [ ] **Step 6: Commit**

```bash
git add src/pages/ListEditorPage.jsx src/pages/ListEditorPage.test.jsx
git commit -m "Translate ListEditorPage"
```

---

### Task 15: Manual smoke test and version bump

**Files:**

- Modify: `package.json`

**Interfaces:**

- None — this task closes out the migration.

- [ ] **Step 1: Manual smoke test in mock mode**

Run `npm run dev:mock` (no `.env` needed). In Slovak mode (the default), walk through every screen this migration touched and confirm **nothing looks different from before**:

1. Home page, logged out and logged in.
2. Login page: login form, signup toggle, forgot-password flow (both the instructions screen and the "email sent" confirmation with the interpolated email address), error display (try an invalid login).
3. List editor: empty state, create a list (try a too-short name, a duplicate name, then a valid one), rename a list, delete a list (confirm modal text and the bold list name), share a list (title, email placeholder, invite, "shared with" list, remove, close), the nav bar's edit/share/delete icon tooltips (alt text, hover if possible).
4. Items: empty-list message (bold list name), add an item (too-short text, duplicate text, then valid), edit an item, delete an item (confirm modal), mark an item done to trigger the save-to-catalog prompt (bold item name in the prompt, too-short category, valid category, skip).
5. Catalog picker modal: title, category headings, close button.
6. Trigger an app crash to see `ErrorBoundary`'s translated message and reload button (e.g. temporarily break something in a component during this manual check, or use React DevTools to force an error boundary — revert any temporary changes afterward).
7. Confirm the browser console shows zero errors throughout.

Then switch to English via the nav-bar switcher and spot-check a few of the newly-migrated strings — confirm they now show their Slovak text as a *fallback* (since `en.json` wasn't touched), not raw key names like `"list.myLists"` — that would indicate a missing key or a typo, not an acceptable fallback.

- [ ] **Step 2: Bump the version**

Check the current value in `package.json` and increment the minor version (this is a substantial feature) — e.g. if it's currently `"0.4.0"`, change it to `"0.5.0"`.

- [ ] **Step 3: Run the full test suite, lint, and build one final time**

Run: `npm run test && npm run lint && npm run build`
Expected: all tests PASS, lint reports no new errors, build succeeds.

- [ ] **Step 4: Commit**

```bash
git add package.json
git commit -m "Bump version"
```
