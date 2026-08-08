import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "./i18n";
import { useAuth } from "./contexts/AuthContext";
import { ColorSchemeProvider } from "./contexts/ColorSchemeContext";
import theme from "./theme";
import App from "./App";

vi.mock("./configuration/configuration", () => ({ maintenanceMode: true }));
vi.mock("./contexts/AuthContext", () => ({ useAuth: vi.fn() }));
vi.mock("./contexts/ListsContext", () => ({
  useLists: () => ({
    lists: {},
    loadingLists: false,
    items: null,
    loadingItems: false,
    listsError: null,
    unreadNoteItems: [],
    selectList: vi.fn(),
    findListBySlug: () => null,
    createList: vi.fn(),
    updateList: vi.fn(),
    deleteList: vi.fn(),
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

describe("App maintenance mode", () => {
  it("renders MaintenancePage instead of any route when logged out", () => {
    useAuth.mockReturnValue({ user: null, loading: false });

    renderAt("/list-editor");

    expect(screen.getByText("Prebieha údržba")).toBeInTheDocument();
    expect(screen.queryByText("Čo nakúpiť")).not.toBeInTheDocument();
  });

  it("renders MaintenancePage even for a route that would otherwise require auth", () => {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
      loading: false,
    });

    renderAt("/list-editor/user-1/nakup");

    expect(screen.getByText("Prebieha údržba")).toBeInTheDocument();
    expect(screen.queryByText("Zoznam nebol nájdený")).not.toBeInTheDocument();
  });
});
