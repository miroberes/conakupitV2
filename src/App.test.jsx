import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "./i18n";
import { useAuth } from "./contexts/AuthContext";
import { ColorSchemeProvider } from "./contexts/ColorSchemeContext";
import theme from "./theme";
import App from "./App";

vi.mock("./contexts/AuthContext", () => ({ useAuth: vi.fn() }));
vi.mock("./contexts/ListsContext", () => ({
  useLists: () => ({
    lists: {},
    loadingLists: false,
    items: null,
    loadingItems: false,
    listsError: null,
    selectList: vi.fn(),
    findListBySlug: () => null,
    createList: vi.fn(),
    updateList: vi.fn(),
    deleteList: vi.fn(),
    canDeleteList: vi.fn(),
    createItem: vi.fn(),
    updateItem: vi.fn(),
    deleteItem: vi.fn(),
    shareList: vi.fn(),
    removeShare: vi.fn(),
    clearListsError: vi.fn(),
  }),
}));
vi.mock("./contexts/CatalogContext", () => ({
  useCatalog: () => ({
    catalogItems: [],
    categories: [],
    isInCatalog: () => false,
    saveToCatalog: vi.fn(),
    updateCatalogItem: vi.fn(),
    deleteCatalogItem: vi.fn(),
    createCategory: vi.fn(),
    renameCategory: vi.fn(),
    deleteCategory: vi.fn(),
    canDeleteCategory: () => true,
    moveCatalogItemToCategory: vi.fn(),
    addItemToCategory: vi.fn(),
    canManageCatalogItem: () => false,
    canManageCategory: () => false,
    catalogError: null,
    clearCatalogError: vi.fn(),
  }),
}));

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ColorSchemeProvider>
        <ThemeProvider theme={theme}>
          <App />
        </ThemeProvider>
      </ColorSchemeProvider>
    </MemoryRouter>,
  );
}

describe("App routing for the list details route", () => {
  it("renders ListDetailsPage's not-found state for an unmatched slug", () => {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });

    renderAt("/list-editor/user-1/nonexistent");

    expect(screen.getByText("Zoznam nebol nájdený")).toBeInTheDocument();
  });

  it("does not render the details page under the plain /list-editor route", () => {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });

    renderAt("/list-editor");

    expect(screen.queryByText("Zoznam nebol nájdený")).not.toBeInTheDocument();
  });
});
