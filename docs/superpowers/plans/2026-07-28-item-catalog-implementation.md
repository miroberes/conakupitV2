# Item Catalog Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a persistent, categorized catalog of item names (`catalogItems` Firestore collection) that grows from what users type, with a prompt to save items after they're marked done/deleted, and two ways to re-add a catalogued item to a list without retyping it (a browse-by-category modal, and inline autocomplete on the add-item textarea).

**Architecture:** A new `CatalogContext` (mirroring the existing `ListsContext`/`AuthContext` pattern) subscribes to the whole `catalogItems` collection client-side and exposes derived helpers (`isInCatalog`, `categories`) plus two writes (`saveToCatalog`). Two new presentational modals (`SaveToCatalogModal`, `CatalogPickerModal`) are wired up from `ListEditorPage`, which owns all the new UI-only state, exactly like it already does for the existing list/item modals. `ListEditorForm` and `ListOfItems` get small additions (autocomplete suggestions, a browse-catalog icon button) that call back into `ListEditorPage`.

**Tech Stack:** React 18(→19) functional components + Context, `firebase/firestore` (`onSnapshot`, `addDoc`), `styled-components` sourcing all colors from `src/theme.js`, Vitest + `@testing-library/react` + `@testing-library/user-event`.

## Global Constraints

- All new user-facing strings are in Slovak, matching the rest of the app (e.g. "Uložiť", "Preskočiť", "Vybrať z katalógu").
- All styled-component colors/spacing tokens must come from `src/theme.js` — never hardcode a hex value or px value that already has a theme token.
- Follow the existing Context pattern exactly: `createContext(null)`, a `use<X>()` hook that throws if used outside its provider, an `<X>Error`/`clear<X>Error()` pair, `onSnapshot` subscribed in a `useEffect` keyed on `user`, unsubscribed on cleanup.
- Firestore rules: `catalogItems` allows `read, create` for any authenticated user; `update`/`delete` are hard-denied (`if false`) — no UI in this version needs them.
- New components follow the codebase's existing convention of **not** using `prop-types` (only `ErrorBoundary.jsx` uses it) and **not** importing React in test files (JSX works without it via the configured JSX runtime), while source files do `import React from "react"` at the top like every existing component.
- Tests use Vitest + RTL, run via `npm run test`; new tests follow the existing file-colocation pattern (`Foo.jsx` next to `Foo.test.jsx`) seen in `Button.test.jsx`, `ErrorBoundary.test.jsx`, `ListOfLists.test.jsx`.
- `npm run lint`, `npm run build`, and `npm run test` must all pass before the feature is considered done (per the design spec's Verification section).

---

### Task 1: Firestore security rule for `catalogItems`

**Files:**
- Modify: `firestore.rules`

**Interfaces:**
- Produces: a `catalogItems/{itemId}` rule allowing `read`/`create` for any authenticated user and denying `update`/`delete`, which every later task's Firestore calls rely on being permitted.

- [ ] **Step 1: Add the `catalogItems` match block**

In `firestore.rules`, add a new sibling block to `match /lists/{listId}` and `match /users/{uid}`, inside `match /databases/{database}/documents`:

```
    match /catalogItems/{itemId} {
      allow read, create: if request.auth != null;
      allow update, delete: if false;
    }
```

The full file should read:

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {

    match /lists/{listId} {
      allow read: if request.auth != null && request.auth.uid in resource.data.members;
      allow create: if request.auth != null
                    && request.resource.data.ownerId == request.auth.uid
                    && request.auth.uid in request.resource.data.members;
      allow update: if request.auth != null && request.auth.uid in resource.data.members
                    && (
                      !request.resource.data.diff(resource.data).affectedKeys().hasAny(['sharedWith', 'members'])
                      || resource.data.ownerId == request.auth.uid
                    );
      allow delete: if request.auth != null && resource.data.ownerId == request.auth.uid;

      match /items/{itemId} {
        allow read, write: if request.auth != null
          && request.auth.uid in get(/databases/$(database)/documents/lists/$(listId)).data.members;
      }
    }

    match /users/{uid} {
      allow read: if request.auth != null;
      allow write: if request.auth != null && request.auth.uid == uid;
    }

    match /catalogItems/{itemId} {
      allow read, create: if request.auth != null;
      allow update, delete: if false;
    }
  }
}
```

- [ ] **Step 2: Commit**

There's no automated rules test harness in this repo (rules deploy via `firebase deploy --only firestore`, not exercised by `npm run test`). Verify by reading the diff once more, then commit.

```bash
git add firestore.rules
git commit -m "Add catalogItems Firestore security rules"
```

---

### Task 2: `CatalogContext`

**Files:**
- Create: `src/contexts/CatalogContext.jsx`
- Test: `src/contexts/CatalogContext.test.jsx`
- Modify: `src/main.jsx`

**Interfaces:**
- Consumes: `useAuth()` from `src/contexts/AuthContext.jsx` (`{ user }`); `db` from `src/firebase.js`.
- Produces (used by every later task): `useCatalog()` returning
  - `catalogItems: Array<{ id: string, text: string, category: string, createdAt: unknown }>`
  - `loadingCatalog: boolean`
  - `categories: string[]` (unique, alphabetically sorted)
  - `isInCatalog(text: string): boolean`
  - `saveToCatalog(text: string, category: string): Promise<boolean>` (returns `true` on success, `false` on failure — callers use the return value, not a thrown exception, to decide what to do next)
  - `catalogError: string | null`
  - `clearCatalogError(): void`
  - `CatalogProvider({ children })` component.

- [ ] **Step 1: Write the failing tests**

Create `src/contexts/CatalogContext.test.jsx`:

```jsx
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { addDoc, onSnapshot } from "firebase/firestore";
import { CatalogProvider, useCatalog } from "./CatalogContext";

vi.mock("../firebase", () => ({ db: {} }));
vi.mock("./AuthContext", () => ({
  useAuth: () => ({ user: { uid: "test-uid" } }),
}));
vi.mock("firebase/firestore", () => ({
  collection: vi.fn(() => "catalogItems-ref"),
  onSnapshot: vi.fn(),
  addDoc: vi.fn(),
  serverTimestamp: vi.fn(() => "mock-timestamp"),
}));

let latestOnNext;

beforeEach(() => {
  latestOnNext = null;
  onSnapshot.mockReset();
  onSnapshot.mockImplementation((ref, onNext) => {
    latestOnNext = onNext;
    return () => {};
  });
  addDoc.mockReset();
});

function emitSnapshot(docs) {
  act(() => {
    latestOnNext({ docs });
  });
}

function makeDoc(id, data) {
  return { id, data: () => data };
}

function IsInCatalogProbe({ text }) {
  const { isInCatalog } = useCatalog();
  return <span data-testid="result">{String(isInCatalog(text))}</span>;
}

function renderIsInCatalog(text) {
  render(
    <CatalogProvider>
      <IsInCatalogProbe text={text} />
    </CatalogProvider>,
  );
  emitSnapshot([
    makeDoc("1", { text: "Mlieko", category: "Mliečne" }),
    makeDoc("2", { text: "Chlieb", category: "Pekáreň" }),
  ]);
}

describe("CatalogContext isInCatalog", () => {
  it("returns true for an exact match", () => {
    renderIsInCatalog("Mlieko");
    expect(screen.getByTestId("result")).toHaveTextContent("true");
  });

  it("returns true for a case-insensitive match", () => {
    renderIsInCatalog("mlieko");
    expect(screen.getByTestId("result")).toHaveTextContent("true");
  });

  it("returns true for a whitespace-trimmed match", () => {
    renderIsInCatalog("  Mlieko  ");
    expect(screen.getByTestId("result")).toHaveTextContent("true");
  });

  it("returns false when there is no match", () => {
    renderIsInCatalog("Maslo");
    expect(screen.getByTestId("result")).toHaveTextContent("false");
  });
});

function SaveProbe() {
  const { saveToCatalog, catalogError } = useCatalog();
  const [result, setResult] = useState(null);
  return (
    <div>
      <button
        type="button"
        onClick={async () => {
          const success = await saveToCatalog("Maslo", "Mliečne");
          setResult(success);
        }}
      >
        save
      </button>
      <span data-testid="result">{String(result)}</span>
      <span data-testid="error">{catalogError ?? ""}</span>
    </div>
  );
}

describe("CatalogContext saveToCatalog", () => {
  it("adds the item and returns true on success", async () => {
    addDoc.mockResolvedValueOnce();
    render(
      <CatalogProvider>
        <SaveProbe />
      </CatalogProvider>,
    );

    await userEvent.click(screen.getByText("save"));

    expect(screen.getByTestId("result")).toHaveTextContent("true");
    expect(screen.getByTestId("error")).toHaveTextContent("");
  });

  it("returns false and surfaces the error message on failure", async () => {
    addDoc.mockRejectedValueOnce(new Error("network down"));
    render(
      <CatalogProvider>
        <SaveProbe />
      </CatalogProvider>,
    );

    await userEvent.click(screen.getByText("save"));

    expect(screen.getByTestId("result")).toHaveTextContent("false");
    expect(screen.getByTestId("error")).toHaveTextContent("network down");
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/contexts/CatalogContext.test.jsx`
Expected: FAIL — `Failed to resolve import "./CatalogContext"` (the file doesn't exist yet).

- [ ] **Step 3: Create `src/contexts/CatalogContext.jsx`**

```jsx
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  addDoc,
  collection,
  onSnapshot,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "../firebase";
import { useAuth } from "./AuthContext";

const CatalogContext = createContext(null);

export function CatalogProvider({ children }) {
  const { user } = useAuth();
  const [catalogItems, setCatalogItems] = useState([]);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [catalogError, setCatalogError] = useState(null);

  useEffect(() => {
    if (!user) {
      setCatalogItems([]);
      setLoadingCatalog(false);
      return undefined;
    }

    setLoadingCatalog(true);
    const unsubscribe = onSnapshot(
      collection(db, "catalogItems"),
      (snapshot) => {
        setCatalogItems(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })));
        setLoadingCatalog(false);
      },
      (err) => {
        setCatalogError(err.message);
        setLoadingCatalog(false);
      },
    );

    return () => unsubscribe();
  }, [user]);

  const categories = useMemo(() => {
    const unique = new Set(catalogItems.map((item) => item.category));
    return [...unique].sort((a, b) => a.localeCompare(b));
  }, [catalogItems]);

  const isInCatalog = useCallback(
    (text) => {
      const normalized = text.trim().toLowerCase();
      return catalogItems.some(
        (item) => item.text.trim().toLowerCase() === normalized,
      );
    },
    [catalogItems],
  );

  const saveToCatalog = async (text, category) => {
    try {
      await addDoc(collection(db, "catalogItems"), {
        text: text.trim(),
        category: category.trim(),
        createdAt: serverTimestamp(),
      });
      setCatalogError(null);
      return true;
    } catch (err) {
      setCatalogError(err.message);
      return false;
    }
  };

  const clearCatalogError = () => setCatalogError(null);

  const value = {
    catalogItems,
    loadingCatalog,
    categories,
    isInCatalog,
    saveToCatalog,
    catalogError,
    clearCatalogError,
  };

  return (
    <CatalogContext.Provider value={value}>{children}</CatalogContext.Provider>
  );
}

export function useCatalog() {
  const context = useContext(CatalogContext);
  if (!context) {
    throw new Error("useCatalog must be used within CatalogProvider");
  }
  return context;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/contexts/CatalogContext.test.jsx`
Expected: PASS (8 tests).

- [ ] **Step 5: Wire `CatalogProvider` into `src/main.jsx`**

Modify `src/main.jsx` to nest `CatalogProvider` inside `AuthProvider` and outside/alongside `ListsProvider` (neither depends on the other):

```jsx
import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { AuthProvider } from "./contexts/AuthContext";
import { CatalogProvider } from "./contexts/CatalogContext";
import { ListsProvider } from "./contexts/ListsContext";
import ErrorBoundary from "./components/ErrorBoundary";
import App from "./App";

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <ErrorBoundary>
      <AuthProvider>
        <CatalogProvider>
          <ListsProvider>
            <BrowserRouter>
              <App />
            </BrowserRouter>
          </ListsProvider>
        </CatalogProvider>
      </AuthProvider>
    </ErrorBoundary>
  </React.StrictMode>,
);
```

- [ ] **Step 6: Run the full test suite and lint**

Run: `npm run test && npm run lint`
Expected: all tests PASS, lint reports no new errors.

- [ ] **Step 7: Commit**

```bash
git add src/contexts/CatalogContext.jsx src/contexts/CatalogContext.test.jsx src/main.jsx
git commit -m "Add CatalogContext for the catalogItems collection"
```

---

### Task 3: `SaveToCatalogModal`

**Files:**
- Create: `src/components/modals/SaveToCatalogModal.jsx`
- Test: `src/components/modals/SaveToCatalogModal.test.jsx`

**Interfaces:**
- Consumes: none from earlier tasks directly (receives everything as props — follows the `DeleteModal`/`ListModal` convention of being purely presentational, not calling `useCatalog()` itself).
- Props: `visible: boolean`, `itemText: string`, `categories: string[]`, `catalogError: string | null`, `onSave: (text: string, category: string) => Promise<boolean>`, `onSkip: () => void`.
- Produces: a component `ListEditorPage` (Task 6) renders with `categories`/`catalogError` from `useCatalog()` and `onSave`/`onSkip` wired to its own handlers.

- [ ] **Step 1: Write the failing tests**

Create `src/components/modals/SaveToCatalogModal.test.jsx`:

```jsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import theme from "../../theme";
import SaveToCatalogModal from "./SaveToCatalogModal";

function renderModal(props = {}) {
  const onSave = vi.fn().mockResolvedValue(true);
  const onSkip = vi.fn();
  render(
    <ThemeProvider theme={theme}>
      <SaveToCatalogModal
        visible
        itemText="Mlieko"
        categories={["Mliečne", "Pekáreň"]}
        catalogError={null}
        onSave={onSave}
        onSkip={onSkip}
        {...props}
      />
    </ThemeProvider>,
  );
  return { onSave, onSkip };
}

describe("SaveToCatalogModal", () => {
  it("renders nothing when not visible", () => {
    renderModal({ visible: false });
    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
  });

  it("renders the given item text", () => {
    renderModal();
    expect(screen.getByText("Mlieko")).toBeInTheDocument();
  });

  it("calls onSave with the picked existing category", async () => {
    const { onSave } = renderModal();

    await userEvent.click(screen.getByText("Mliečne"));
    await userEvent.click(screen.getByText("Uložiť"));

    expect(onSave).toHaveBeenCalledWith("Mlieko", "Mliečne");
  });

  it("calls onSave with a newly typed category", async () => {
    const { onSave } = renderModal();

    await userEvent.type(screen.getByPlaceholderText("Kategória"), "Ovocie");
    await userEvent.click(screen.getByText("Uložiť"));

    expect(onSave).toHaveBeenCalledWith("Mlieko", "Ovocie");
  });

  it("closes without calling onSave when Skip is clicked", async () => {
    const { onSave, onSkip } = renderModal();

    await userEvent.click(screen.getByText("Preskočiť"));

    expect(onSave).not.toHaveBeenCalled();
    expect(onSkip).toHaveBeenCalledTimes(1);
  });

  it("shows catalogError inline when present", () => {
    renderModal({ catalogError: "network down" });
    expect(screen.getByText(/network down/)).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/components/modals/SaveToCatalogModal.test.jsx`
Expected: FAIL — module not found.

- [ ] **Step 3: Create `src/components/modals/SaveToCatalogModal.jsx`**

```jsx
import React, { useState } from "react";
import styled from "styled-components";
import Button from "../ui/Button";
import Input from "../ui/Input";

const StyledSaveToCatalogModal = styled.div`
  color: ${(props) => props.theme.mainDark};
  margin: 10px auto;
  padding: 15px;
  text-align: center;
  border: 1px solid darkgray;
  box-sizing: border-box;

  @media (max-width: 700px) {
    margin: 10px;
  }
`;

const SuggestionList = styled.div`
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 6px;
  margin: 0 0 10px;
`;

const SuggestionChip = styled.button`
  background: ${(props) => props.theme.lightGray};
  border: none;
  border-radius: 4px;
  padding: 4px 8px;
  cursor: pointer;
  font: inherit;
  color: ${(props) => props.theme.mainDark};
`;

const ErrorText = styled.p`
  color: ${(props) => props.theme.error};
  font-size: 13px;
  margin: 5px 0;
`;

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

  if (!visible) return null;

  const trimmedCategory = category.trim();
  const suggestions = trimmedCategory
    ? categories.filter((c) =>
        c.toLowerCase().includes(trimmedCategory.toLowerCase()),
      )
    : categories;

  const handleSave = async () => {
    if (!trimmedCategory) return;
    setSubmitting(true);
    const success = await onSave(itemText, category);
    setSubmitting(false);
    if (success) {
      setCategory("");
    }
  };

  const handleSkip = () => {
    setCategory("");
    onSkip();
  };

  return (
    <StyledSaveToCatalogModal>
      <div>
        Uložiť <strong>{itemText}</strong> do katalógu?
      </div>
      <Input
        placeholder="Kategória"
        value={category}
        inputChanged={(e) => setCategory(e.target.value)}
      />
      {suggestions.length > 0 && (
        <SuggestionList>
          {suggestions.map((c) => (
            <SuggestionChip
              key={c}
              type="button"
              onClick={() => setCategory(c)}
            >
              {c}
            </SuggestionChip>
          ))}
        </SuggestionList>
      )}
      {catalogError && <ErrorText>Chyba: {catalogError}</ErrorText>}
      <Button visible clicked={handleSave} disabled={submitting || !trimmedCategory}>
        Uložiť
      </Button>
      <Button visible clicked={handleSkip}>
        Preskočiť
      </Button>
    </StyledSaveToCatalogModal>
  );
}

export default SaveToCatalogModal;
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/components/modals/SaveToCatalogModal.test.jsx`
Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```bash
git add src/components/modals/SaveToCatalogModal.jsx src/components/modals/SaveToCatalogModal.test.jsx
git commit -m "Add SaveToCatalogModal"
```

---

### Task 4: `CatalogPickerModal`

**Files:**
- Create: `src/components/modals/CatalogPickerModal.jsx`
- Test: `src/components/modals/CatalogPickerModal.test.jsx`

**Interfaces:**
- Props: `visible: boolean`, `catalogItems: Array<{ id: string, text: string, category: string }>`, `onPick: (text: string) => void`, `onClose: () => void`.
- Produces: a component `ListEditorPage` (Task 6) renders with `catalogItems` from `useCatalog()`.

- [ ] **Step 1: Write the failing tests**

Create `src/components/modals/CatalogPickerModal.test.jsx`:

```jsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import theme from "../../theme";
import CatalogPickerModal from "./CatalogPickerModal";

const CATALOG_ITEMS = [
  { id: "1", text: "Mlieko", category: "Mliečne" },
  { id: "2", text: "Chlieb", category: "Pekáreň" },
  { id: "3", text: "Jogurt", category: "Mliečne" },
];

function renderModal(onPick = vi.fn(), props = {}) {
  render(
    <ThemeProvider theme={theme}>
      <CatalogPickerModal
        visible
        catalogItems={CATALOG_ITEMS}
        onPick={onPick}
        onClose={() => {}}
        {...props}
      />
    </ThemeProvider>,
  );
  return onPick;
}

describe("CatalogPickerModal", () => {
  it("renders nothing when not visible", () => {
    renderModal(vi.fn(), { visible: false });
    expect(screen.queryByText("Mliečne")).not.toBeInTheDocument();
  });

  it("groups items under their category headings", () => {
    renderModal();

    expect(screen.getByText("Mliečne")).toBeInTheDocument();
    expect(screen.getByText("Pekáreň")).toBeInTheDocument();
    expect(screen.getByText("Mlieko")).toBeInTheDocument();
    expect(screen.getByText("Jogurt")).toBeInTheDocument();
    expect(screen.getByText("Chlieb")).toBeInTheDocument();
  });

  it("calls onPick with the tapped item's text", async () => {
    const onPick = renderModal();

    await userEvent.click(screen.getByText("Jogurt"));

    expect(onPick).toHaveBeenCalledWith("Jogurt");
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/components/modals/CatalogPickerModal.test.jsx`
Expected: FAIL — module not found.

- [ ] **Step 3: Create `src/components/modals/CatalogPickerModal.jsx`**

```jsx
import React from "react";
import styled from "styled-components";
import Button from "../ui/Button";

const Overlay = styled.div`
  top: 0;
  left: 0;
  width: 100vw;
  height: 100vh;
  z-index: 2000;
  position: fixed;
  background-color: rgba(0, 0, 0, 0.7);
  padding-top: 2%;
`;

const ModalInner = styled.div`
  width: 95vw;
  max-width: 600px;
  max-height: 700px;
  position: relative;
  overflow: hidden;
  border-radius: 4px;
  margin: 0 auto;
  background-color: #ffffff;
  display: flex;
  flex-direction: column;
`;

const Title = styled.h3`
  margin: 15px 15px 0;
  color: ${(props) => props.theme.mainDark};
`;

const ModalContent = styled.div`
  flex: 1;
  overflow: auto;
  padding: 12px;
`;

const CategoryHeading = styled.h4`
  color: ${(props) => props.theme.mainGray};
  margin: 12px 0 4px;
`;

const ItemButton = styled.button`
  display: block;
  width: 100%;
  text-align: left;
  background: none;
  border: none;
  border-bottom: 1px solid ${(props) => props.theme.thinGray};
  padding: 8px 4px;
  cursor: pointer;
  font: inherit;
  color: ${(props) => props.theme.mainDark};

  &:hover {
    font-weight: bold;
  }
`;

function groupByCategory(catalogItems) {
  const groups = {};
  catalogItems.forEach((item) => {
    if (!groups[item.category]) groups[item.category] = [];
    groups[item.category].push(item);
  });
  return Object.keys(groups)
    .sort((a, b) => a.localeCompare(b))
    .map((category) => ({
      category,
      items: [...groups[category]].sort((a, b) => a.text.localeCompare(b.text)),
    }));
}

function CatalogPickerModal({ visible, catalogItems, onPick, onClose }) {
  if (!visible) return null;

  const groups = groupByCategory(catalogItems);

  return (
    <Overlay onClick={onClose}>
      <ModalInner onClick={(e) => e.stopPropagation()}>
        <Title>Vybrať z katalógu</Title>
        <ModalContent>
          {groups.map(({ category, items }) => (
            <div key={category}>
              <CategoryHeading>{category}</CategoryHeading>
              {items.map((item) => (
                <ItemButton
                  key={item.id}
                  type="button"
                  onClick={() => onPick(item.text)}
                >
                  {item.text}
                </ItemButton>
              ))}
            </div>
          ))}
        </ModalContent>
        <Button visible clicked={onClose}>
          Zatvoriť
        </Button>
      </ModalInner>
    </Overlay>
  );
}

export default CatalogPickerModal;
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/components/modals/CatalogPickerModal.test.jsx`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add src/components/modals/CatalogPickerModal.jsx src/components/modals/CatalogPickerModal.test.jsx
git commit -m "Add CatalogPickerModal"
```

---

### Task 5: Autocomplete in `ListEditorForm` + browse button in `ListOfItems`

**Files:**
- Modify: `src/components/ListEditorForm/ListEditorForm.jsx`
- Test: `src/components/ListEditorForm/ListEditorForm.test.jsx` (new)
- Modify: `src/components/lists/ListOfItems.jsx`
- Test: `src/components/lists/ListOfItems.test.jsx` (new)

**Interfaces:**
- Consumes: none from earlier tasks directly — both are presentational, receiving `catalogItems` and callbacks as props from `ListEditorPage` (Task 6).
- Produces:
  - `filterCatalogItems(catalogItems, inputValue)` — exported pure function from `ListEditorForm.jsx`, case-insensitive substring match, returns `[]` for empty/whitespace input.
  - `ListEditorForm` new props: `catalogItems: Array<{id, text, category}> = []`, `onPickCatalogItem: (text: string) => void`.
  - `ListOfItems` new prop: `onOpenCatalogPicker: () => void`.

- [ ] **Step 1: Write the failing tests for `ListEditorForm`**

Create `src/components/ListEditorForm/ListEditorForm.test.jsx`:

```jsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import theme from "../../theme";
import ListEditorForm, { filterCatalogItems } from "./ListEditorForm";

const CATALOG_ITEMS = [
  { id: "1", text: "Mlieko", category: "Mliečne" },
  { id: "2", text: "Mlieko kondenzované", category: "Mliečne" },
  { id: "3", text: "Chlieb", category: "Pekáreň" },
];

describe("filterCatalogItems", () => {
  it("returns items whose text contains the substring, case-insensitively", () => {
    expect(filterCatalogItems(CATALOG_ITEMS, "MLI")).toEqual([
      CATALOG_ITEMS[0],
      CATALOG_ITEMS[1],
    ]);
  });

  it("returns an empty array for an empty input", () => {
    expect(filterCatalogItems(CATALOG_ITEMS, "")).toEqual([]);
  });

  it("returns an empty array for a whitespace-only input", () => {
    expect(filterCatalogItems(CATALOG_ITEMS, "   ")).toEqual([]);
  });

  it("returns an empty array when nothing matches", () => {
    expect(filterCatalogItems(CATALOG_ITEMS, "xyz")).toEqual([]);
  });
});

function renderForm(props = {}) {
  render(
    <ThemeProvider theme={theme}>
      <ListEditorForm
        listItemText=""
        listItemUpdating={null}
        updating={false}
        onSubmit={() => {}}
        onChange={() => {}}
        submitButtonCaption="Pridať"
        onCancel={() => {}}
        catalogItems={CATALOG_ITEMS}
        onPickCatalogItem={() => {}}
        {...props}
      />
    </ThemeProvider>,
  );
}

describe("ListEditorForm autocomplete", () => {
  it("shows no suggestions when the input is empty", () => {
    renderForm({ listItemText: "" });
    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
  });

  it("shows matching suggestions once text is typed", () => {
    renderForm({ listItemText: "mli" });

    expect(screen.getByText("Mlieko")).toBeInTheDocument();
    expect(screen.getByText("Mlieko kondenzované")).toBeInTheDocument();
    expect(screen.queryByText("Chlieb")).not.toBeInTheDocument();
  });

  it("calls onPickCatalogItem with the tapped suggestion's text", async () => {
    const onPickCatalogItem = vi.fn();
    renderForm({ listItemText: "mli", onPickCatalogItem });

    await userEvent.click(screen.getByText("Mlieko kondenzované"));

    expect(onPickCatalogItem).toHaveBeenCalledWith("Mlieko kondenzované");
  });

  it("hides suggestions while updating an existing item", () => {
    renderForm({
      updating: true,
      listItemUpdating: { listItemText: "mli", id: "x" },
    });

    expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/components/ListEditorForm/ListEditorForm.test.jsx`
Expected: FAIL — `filterCatalogItems` is not exported / suggestions don't render.

- [ ] **Step 3: Modify `src/components/ListEditorForm/ListEditorForm.jsx`**

```jsx
import React from "react";
import styled from "styled-components";
import Button from "../ui/Button";

const ListEditorFormTextarea = styled.textarea`
  width: 100%;
  box-sizing: border-box;
  min-height: 100px;
  outline: none;
  resize: none;
  border: 1px solid grey;
`;

const ButtonRow = styled.div`
  display: flex;
  justify-content: center;
  gap: 8px;
  margin-top: 8px;
`;

const SuggestionList = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 6px;
`;

const SuggestionChip = styled.button`
  background: ${(props) => props.theme.lightGray};
  border: none;
  border-radius: 4px;
  padding: 4px 8px;
  cursor: pointer;
  font: inherit;
  color: ${(props) => props.theme.mainDark};
`;

export function filterCatalogItems(catalogItems, inputValue) {
  const trimmed = inputValue.trim().toLowerCase();
  if (!trimmed) return [];
  return catalogItems.filter((item) => item.text.toLowerCase().includes(trimmed));
}

function ListEditorForm({
  listItemText,
  listItemUpdating,
  onSubmit,
  updating,
  onChange,
  submitButtonCaption,
  onCancel,
  catalogItems = [],
  onPickCatalogItem,
}) {
  const currentValue = updating ? listItemUpdating.listItemText : listItemText;
  const suggestions = updating ? [] : filterCatalogItems(catalogItems, currentValue);

  return (
    <form onSubmit={onSubmit}>
      <ListEditorFormTextarea value={currentValue} onChange={onChange} />
      {suggestions.length > 0 && (
        <SuggestionList>
          {suggestions.map((item) => (
            <SuggestionChip
              key={item.id}
              type="button"
              onClick={() => onPickCatalogItem(item.text)}
            >
              {item.text}
            </SuggestionChip>
          ))}
        </SuggestionList>
      )}
      <ButtonRow>
        <Button visible>{submitButtonCaption}</Button>
        <Button visible clicked={onCancel}>
          Zrušiť
        </Button>
      </ButtonRow>
    </form>
  );
}

export default ListEditorForm;
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/components/ListEditorForm/ListEditorForm.test.jsx`
Expected: PASS (8 tests).

- [ ] **Step 5: Write the failing tests for `ListOfItems`**

Create `src/components/lists/ListOfItems.test.jsx`:

```jsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import theme from "../../theme";
import ListOfItems from "./ListOfItems";

const LIST_ITEMS = {
  item1: { listItemText: "Mlieko", listItemDone: false },
};

function renderListOfItems(props = {}) {
  const onOpenCatalogPicker = vi.fn();
  render(
    <ThemeProvider theme={theme}>
      <ListOfItems
        loadingListItems={false}
        currentListName="Zoznam"
        listItems={LIST_ITEMS}
        clicked={() => {}}
        markdone={() => {}}
        onDelete={() => {}}
        isDeleteModalVisible={false}
        listItemDeletingKey={null}
        confirmDelete={() => {}}
        cancelDelete={() => {}}
        isCreateListItemButtonHidden={false}
        onCreateButtonClick={() => {}}
        isListModalVisible={false}
        onOpenCatalogPicker={onOpenCatalogPicker}
        {...props}
      />
    </ThemeProvider>,
  );
  return { onOpenCatalogPicker };
}

describe("ListOfItems catalog picker button", () => {
  it("renders the catalog picker button when the add-item button is visible", () => {
    renderListOfItems();
    expect(screen.getByAltText("Vybrať z katalógu")).toBeInTheDocument();
  });

  it("hides the catalog picker button when the add-item button is hidden", () => {
    renderListOfItems({ isCreateListItemButtonHidden: true });
    expect(screen.queryByAltText("Vybrať z katalógu")).not.toBeInTheDocument();
  });

  it("calls onOpenCatalogPicker when clicked", async () => {
    const { onOpenCatalogPicker } = renderListOfItems();

    await userEvent.click(screen.getByAltText("Vybrať z katalógu"));

    expect(onOpenCatalogPicker).toHaveBeenCalledTimes(1);
  });
});
```

- [ ] **Step 6: Run tests to verify they fail**

Run: `npx vitest run src/components/lists/ListOfItems.test.jsx`
Expected: FAIL — no element with alt text "Vybrať z katalógu".

- [ ] **Step 7: Modify `src/components/lists/ListOfItems.jsx`**

Add the import and the new button, keeping every existing prop/behavior:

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

const StyledListOfItems = styled.div`
  margin: 0 auto;
  box-sizing: border-box;
  text-align: left;
`;

const EmptyMessage = styled.div`
  padding: 0 0 0 10px;
`;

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

  const getContent = () => {
    if (loadingListItems) return <Spinner />;
    if (currentListName && !isListModalVisible) return getContentComponents();
    return null;
  };

  const getContentComponents = () => {
    if (listItems && Object.keys(listItems).length !== 0) {
      return (
        <div>
          <DeleteModal
            visible={isDeleteModalVisible}
            confirm={confirmDelete}
            cancel={cancelDelete}
            listItemDeleting={listItems[listItemDeletingKey]}
          />
          {createListItemButton}
          {catalogPickerButton}
          {Object.entries(listItems).map(([id, item]) => (
            <div key={id}>
              <ListRow
                itemKey={id}
                clicked={() => clicked(id)}
                content={item.listItemText}
                done={item.listItemDone}
                onDelete={onDelete}
                markdone={markdone}
              />
            </div>
          ))}
        </div>
      );
    }

    if (loadingListItems) return null;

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
  };

  return <StyledListOfItems>{getContent()}</StyledListOfItems>;
}

export default ListOfItems;
```

- [ ] **Step 8: Run tests to verify they pass**

Run: `npx vitest run src/components/lists/ListOfItems.test.jsx`
Expected: PASS (3 tests).

- [ ] **Step 9: Run the full test suite and lint**

Run: `npm run test && npm run lint`
Expected: all tests PASS, lint reports no new errors.

- [ ] **Step 10: Commit**

```bash
git add src/components/ListEditorForm/ListEditorForm.jsx src/components/ListEditorForm/ListEditorForm.test.jsx src/components/lists/ListOfItems.jsx src/components/lists/ListOfItems.test.jsx
git commit -m "Add catalog autocomplete to ListEditorForm and browse button to ListOfItems"
```

---

### Task 6: Wire everything up in `ListEditorPage`

**Files:**
- Modify: `src/pages/ListEditorPage.jsx`

**Interfaces:**
- Consumes:
  - `useCatalog()` → `{ catalogItems, categories, isInCatalog, saveToCatalog, catalogError, clearCatalogError }` (Task 2).
  - `SaveToCatalogModal` (Task 3): `visible, itemText, categories, catalogError, onSave, onSkip`.
  - `CatalogPickerModal` (Task 4): `visible, catalogItems, onPick, onClose`.
  - `ListEditorForm` (Task 5): new props `catalogItems`, `onPickCatalogItem`.
  - `ListOfItems` (Task 5): new prop `onOpenCatalogPicker`.
- Produces: the finished, end-to-end feature — no further tasks depend on this one.

- [ ] **Step 1: Add the `useCatalog` import and new UI-only state**

In `src/pages/ListEditorPage.jsx`, add the import next to the other context import:

```jsx
import { useCatalog } from "../contexts/CatalogContext";
```

and inside `ListEditorPage`, add alongside the existing `useLists()` destructure:

```jsx
  const {
    catalogItems,
    categories,
    isInCatalog,
    saveToCatalog,
    catalogError,
    clearCatalogError,
  } = useCatalog();
```

Add two new pieces of UI-only state next to the existing ones (after `const [localError, setLocalError] = useState(null);`):

```jsx
  const [savingCatalogItemText, setSavingCatalogItemText] = useState(null);
  const [isCatalogPickerVisible, setIsCatalogPickerVisible] = useState(false);
```

- [ ] **Step 2: Trigger the save prompt after marking an item done**

Replace `listItemMarkDoneClickHandler`:

```jsx
  const listItemMarkDoneClickHandler = async (id) => {
    const item = items[id];
    const markingDone = !item.listItemDone;
    await updateItem(id, { listItemDone: markingDone });
    setListModalMode(null);
    setDeletingItemId(null);
    setIsCreatingListItem(false);
    setLocalError(null);
    if (markingDone && !isInCatalog(item.listItemText)) {
      setSavingCatalogItemText(item.listItemText);
    }
  };
```

- [ ] **Step 3: Trigger the save prompt after deleting an item**

Replace `listItemDeleteConfirmedHandler` (the item's text must be captured before `deleteItem` removes it from `items` state):

```jsx
  const listItemDeleteConfirmedHandler = async () => {
    const deletedText = items[deletingItemId]?.listItemText;
    await deleteItem(deletingItemId);
    setDeletingItemId(null);
    if (deletedText && !isInCatalog(deletedText)) {
      setSavingCatalogItemText(deletedText);
    }
  };
```

- [ ] **Step 4: Add the new handlers**

Add near the other list/item handlers (e.g. after `listItemDeleteCanceledHandler`):

```jsx
  const handleSaveToCatalog = async (text, category) => {
    const success = await saveToCatalog(text, category);
    if (success) {
      setSavingCatalogItemText(null);
    }
    return success;
  };

  const handleSkipCatalogSave = () => {
    setSavingCatalogItemText(null);
    clearCatalogError();
  };

  const handleOpenCatalogPicker = () => setIsCatalogPickerVisible(true);

  const handleCloseCatalogPicker = () => setIsCatalogPickerVisible(false);

  const handlePickCatalogItemFromPicker = async (text) => {
    await createItem(text);
    setIsCatalogPickerVisible(false);
  };

  const handlePickCatalogItemFromAutocomplete = async (text) => {
    await createItem(text);
    setListItemText("");
  };
```

- [ ] **Step 5: Pass the new props down and render the two new modals**

In the `ListEditorForm` usage, add `catalogItems` and `onPickCatalogItem`:

```jsx
                <ListEditorForm
                  onSubmit={listItemFormSubmitHandler}
                  updating={isUpdating}
                  listItemUpdating={editingItem}
                  listItemText={listItemText}
                  onChange={(e) => {
                    if (isUpdating) {
                      setEditingItem((prev) => ({
                        ...prev,
                        listItemText: e.target.value,
                      }));
                    } else {
                      setListItemText(e.target.value);
                    }
                  }}
                  submitButtonCaption={submitButtonCaption}
                  onCancel={cancelListItemEditingHandler}
                  catalogItems={catalogItems}
                  onPickCatalogItem={handlePickCatalogItemFromAutocomplete}
                />
```

In the `ListOfItems` usage, add `onOpenCatalogPicker`:

```jsx
            <ListOfItems
              currentListName={currentListName}
              listItems={items}
              loadingListItems={loadingItems}
              clicked={listItemClickHandler}
              markdone={listItemMarkDoneClickHandler}
              onDelete={listItemDeleteClickHandler}
              isDeleteModalVisible={!!deletingItemId}
              listItemDeletingKey={deletingItemId}
              confirmDelete={listItemDeleteConfirmedHandler}
              cancelDelete={listItemDeleteCanceledHandler}
              onCreateButtonClick={() => {
                setIsCreatingListItem(true);
                setListModalMode(null);
                setDeletingListId(null);
                setDeletingItemId(null);
              }}
              isCreateListItemButtonHidden={
                isCreatingListItem || isUpdating || !!deletingItemId
              }
              isListModalVisible={isListModalVisible}
              onOpenCatalogPicker={handleOpenCatalogPicker}
            />
```

At the top of the rendered `<div>` (next to `<ListModal .../>`, before `<ListOfLists .../>`), add:

```jsx
      <SaveToCatalogModal
        visible={!!savingCatalogItemText}
        itemText={savingCatalogItemText}
        categories={categories}
        catalogError={catalogError}
        onSave={handleSaveToCatalog}
        onSkip={handleSkipCatalogSave}
      />
```

After the existing `{sharingListId && (...)}` block, add:

```jsx
      {isCatalogPickerVisible && (
        <CatalogPickerModal
          visible
          catalogItems={catalogItems}
          onPick={handlePickCatalogItemFromPicker}
          onClose={handleCloseCatalogPicker}
        />
      )}
```

Add the two new imports at the top with the other modal imports:

```jsx
import SaveToCatalogModal from "../components/modals/SaveToCatalogModal";
import CatalogPickerModal from "../components/modals/CatalogPickerModal";
```

- [ ] **Step 6: Run the full test suite, lint, and build**

Run: `npm run test && npm run lint && npm run build`
Expected: all tests PASS, lint reports no new errors, build succeeds.

- [ ] **Step 7: Manual smoke test**

Run: `npm run dev`, log in against the real `conakupit-v2` project, and:
1. Add an item, mark it done — confirm the save prompt appears with a working category picker (typing filters suggestions, tapping a suggestion fills the input, saving with a brand-new category also works).
2. Delete an item not yet in the catalog — confirm the same prompt appears.
3. Add an item whose text is already in the catalog and mark it done (or delete it) — confirm no prompt appears.
4. Use the "Vybrať z katalógu" button to open the browse modal, confirm items are grouped by category alphabetically, and tap one — confirm it's added to the current list and the modal closes.
5. Start typing an existing catalogued item's name in the add-item textarea — confirm matching suggestions appear below it, and confirm tapping one adds it directly to the list without a further submit.

- [ ] **Step 8: Commit**

```bash
git add src/pages/ListEditorPage.jsx
git commit -m "Wire the item catalog into ListEditorPage"
```
