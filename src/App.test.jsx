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

describe("App routing for the list details route", () => {
  it("renders ListDetailsPage's not-found state for an unmatched slug", () => {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
      profile: { nickname: "alice" },
      profileLoaded: true,
    });

    renderAt("/list-editor/user-1/nonexistent");

    expect(screen.getByText("Zoznam nebol nájdený")).toBeInTheDocument();
  });

  it("does not render the details page under the plain /list-editor route", () => {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
      profile: { nickname: "alice" },
      profileLoaded: true,
    });

    renderAt("/list-editor");

    expect(screen.queryByText("Zoznam nebol nájdený")).not.toBeInTheDocument();
  });
});

describe("App auth-loading gate", () => {
  it("renders a loading state instead of resolving routes while auth is still loading", () => {
    useAuth.mockReturnValue({ user: null, loading: true });

    renderAt("/list-editor/user-1/nakup");

    expect(screen.getByRole("status")).toBeInTheDocument();
    // Neither the protected route's content nor the logged-out catch-all
    // redirect target (HomePage) should render while auth is unresolved.
    expect(screen.queryByText("Zoznam nebol nájdený")).not.toBeInTheDocument();
  });

  it("resumes normal routing once loading resolves, without losing a deep link to a protected route", () => {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
      loading: false,
      profile: { nickname: "alice" },
      profileLoaded: true,
    });

    renderAt("/list-editor/user-1/nonexistent");

    // Reaching ListDetailsPage's own not-found state (rather than being
    // bounced to HomePage by the catch-all route) confirms the protected
    // route matched, i.e. the loading gate didn't block it once resolved.
    expect(screen.getByText("Zoznam nebol nájdený")).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});

describe("App with maintenance mode off (the default)", () => {
  it("renders the normal app instead of MaintenancePage", () => {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
      loading: false,
      profile: { nickname: "alice" },
      profileLoaded: true,
    });

    renderAt("/list-editor");

    expect(screen.queryByText("Prebieha údržba")).not.toBeInTheDocument();
  });
});

describe("App nickname gate", () => {
  it("renders the gate instead of any route when the user has no nickname yet", () => {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
      loading: false,
      profile: { email: "alice@example.com" },
      profileLoaded: true,
    });

    renderAt("/list-editor");

    expect(screen.getByText("Zvoľte si prezývku")).toBeInTheDocument();
    expect(screen.queryByText("Moje zoznamy")).not.toBeInTheDocument();
  });

  it("renders a loading state, not the gate, while the profile hasn't loaded yet", () => {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
      loading: false,
      profile: null,
      profileLoaded: false,
    });

    renderAt("/list-editor");

    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(screen.queryByText("Zvoľte si prezývku")).not.toBeInTheDocument();
  });

  it("does not render the gate once a nickname is present", () => {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
      loading: false,
      profile: { nickname: "alice" },
      profileLoaded: true,
    });

    renderAt("/list-editor");

    expect(screen.queryByText("Zvoľte si prezývku")).not.toBeInTheDocument();
  });

  it("does not render the gate for an account with no nickname that's mid-deletion, so /profile stays reachable", () => {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
      loading: false,
      profile: { accountDeletionRequestedAt: 123 },
      profileLoaded: true,
    });

    renderAt("/list-editor");

    expect(screen.queryByText("Zvoľte si prezývku")).not.toBeInTheDocument();
  });
});
