import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../i18n";
import { useAuth } from "../contexts/AuthContext";
import { useLists } from "../contexts/ListsContext";
import { useCatalog } from "../contexts/CatalogContext";
import theme from "../theme";
import ListEditorPage, {
  isDuplicateListItem,
  isNameTooShort,
} from "./ListEditorPage";

vi.mock("../contexts/AuthContext", () => ({ useAuth: vi.fn() }));
vi.mock("../contexts/ListsContext", () => ({ useLists: vi.fn() }));
vi.mock("../contexts/CatalogContext", () => ({ useCatalog: vi.fn() }));

const ITEMS = {
  item1: { listItemText: "Mlieko", listItemDone: false },
  item2: { listItemText: "Chlieb", listItemDone: true },
};

describe("isDuplicateListItem", () => {
  it("returns true for an exact match", () => {
    expect(isDuplicateListItem(ITEMS, "Mlieko")).toBe(true);
  });

  it("returns true for a case-insensitive match", () => {
    expect(isDuplicateListItem(ITEMS, "mlieko")).toBe(true);
  });

  it("returns true for a whitespace-trimmed match", () => {
    expect(isDuplicateListItem(ITEMS, "  Mlieko  ")).toBe(true);
  });

  it("returns false when there is no match", () => {
    expect(isDuplicateListItem(ITEMS, "Maslo")).toBe(false);
  });

  it("returns false when there are no items yet", () => {
    expect(isDuplicateListItem(null, "Mlieko")).toBe(false);
  });
});

describe("isNameTooShort", () => {
  it("returns true for a 1-character string", () => {
    expect(isNameTooShort("a")).toBe(true);
  });

  it("returns true for a 2-character string", () => {
    expect(isNameTooShort("ab")).toBe(true);
  });

  it("returns false for a 3-character string", () => {
    expect(isNameTooShort("abc")).toBe(false);
  });

  it("returns true when trimming brings it under 3 characters", () => {
    expect(isNameTooShort("  ab  ")).toBe(true);
  });
});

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
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue({ ...baseLists, lists: {} });
    useCatalog.mockReturnValue(baseCatalog);

    renderPage();

    expect(screen.getByText("Nemáte žiadne zoznamy")).toBeInTheDocument();
  });
});
