import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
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
  canDeleteList: vi.fn(() => true),
  createItem: vi.fn(),
  updateItem: vi.fn(),
  deleteItem: vi.fn(),
  shareList: vi.fn(),
  removeShare: vi.fn(),
  clearListsError: vi.fn(),
};
const MLIECNE_CATEGORY = {
  id: "cat-1",
  name: "Mliečne",
  createdBy: "user-1",
  isSystem: false,
};

const baseCatalog = {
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
      canEditCatalog: true,
    });
    useLists.mockReturnValue({ ...baseLists, lists: {} });
    useCatalog.mockReturnValue(baseCatalog);

    renderPage();

    expect(screen.getByText("Nemáte žiadne zoznamy")).toBeInTheDocument();
  });
});

describe("ListEditorPage catalogue manage flow", () => {
  it("opens the manage modal from the picker's manage link and can close it", async () => {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
      canEditCatalog: true,
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: { listName: "Nákup", ownerId: "user-1" } },
      currentListId: "list1",
      currentListName: "Nákup",
      items: {},
    });
    useCatalog.mockReturnValue({
      ...baseCatalog,
      categories: [MLIECNE_CATEGORY],
      catalogItems: [
        { id: "1", text: "Mlieko", categoryId: "cat-1", createdBy: "user-1" },
      ],
    });

    renderPage();

    await userEvent.click(screen.getByLabelText("Vybrať z katalógu"));
    await userEvent.click(screen.getByText("Spravovať katalóg"));

    expect(screen.getByText("Spravovať katalóg", { selector: "h3" })).toBeInTheDocument();

    await userEvent.click(screen.getByText("Zatvoriť"));

    expect(
      screen.queryByText("Spravovať katalóg", { selector: "h3" }),
    ).not.toBeInTheDocument();
  });
});

describe("ListEditorPage add-item catalogue access", () => {
  it("keeps the catalogue picker reachable while the add-item form is open, and adds the picked item without closing the form", async () => {
    const createItem = vi.fn();
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
      canEditCatalog: true,
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: { listName: "Nákup", ownerId: "user-1" } },
      currentListId: "list1",
      currentListName: "Nákup",
      items: {},
      createItem,
    });
    useCatalog.mockReturnValue({
      ...baseCatalog,
      categories: [MLIECNE_CATEGORY],
      catalogItems: [
        { id: "1", text: "Mlieko", categoryId: "cat-1", createdBy: "user-1" },
      ],
    });

    renderPage();

    await userEvent.click(screen.getByText("Pridať novú položku do zoznamu"));

    const catalogButton = screen.getByLabelText("Vybrať z katalógu");
    expect(catalogButton).toBeInTheDocument();

    await userEvent.click(catalogButton);
    await userEvent.click(screen.getByText("Môj katalóg"));
    await userEvent.click(screen.getByText("Mliečne", { exact: true }));
    await userEvent.click(screen.getByText("Mlieko"));

    expect(createItem).toHaveBeenCalledWith("Mlieko");
    expect(screen.getByText("Pridať")).toBeInTheDocument();
    expect(screen.getByRole("textbox")).toBeInTheDocument();
  });

  it("renders the catalogue picker button inside the add-item dialog, not in a separate row", async () => {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
      canEditCatalog: true,
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: { listName: "Nákup", ownerId: "user-1" } },
      currentListId: "list1",
      currentListName: "Nákup",
      items: {},
    });
    useCatalog.mockReturnValue(baseCatalog);

    renderPage();

    await userEvent.click(screen.getByText("Pridať novú položku do zoznamu"));

    const form = screen.getByRole("textbox").closest("form");
    expect(
      screen.getAllByRole("button", { name: "Vybrať z katalógu" }),
    ).toHaveLength(1);
    expect(
      screen.getByRole("button", { name: "Vybrať z katalógu" }),
    ).toEqual(form.querySelector('button[aria-label="Vybrať z katalógu"]'));
  });

  it("shows the duplicate-item error only once when picking an item already on the list", async () => {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
      canEditCatalog: true,
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: { listName: "Nákup", ownerId: "user-1" } },
      currentListId: "list1",
      currentListName: "Nákup",
      items: { item1: { listItemText: "Mlieko", listItemDone: false } },
    });
    useCatalog.mockReturnValue({
      ...baseCatalog,
      categories: [MLIECNE_CATEGORY],
      catalogItems: [
        { id: "1", text: "Mlieko", categoryId: "cat-1", createdBy: "user-1" },
      ],
    });

    renderPage();

    await userEvent.click(screen.getByText("Pridať novú položku do zoznamu"));
    await userEvent.click(screen.getByLabelText("Vybrať z katalógu"));
    await userEvent.click(screen.getByText("Môj katalóg"));
    await userEvent.click(screen.getByRole("button", { name: "Mliečne" }));
    await userEvent.click(screen.getByRole("button", { name: "Mlieko" }));

    expect(
      screen.getAllByText("Chyba: Táto položka sa už v zozname nachádza"),
    ).toHaveLength(1);
  });

  it("clears the duplicate-item error when the catalogue picker is dismissed", async () => {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
      canEditCatalog: true,
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: { listName: "Nákup", ownerId: "user-1" } },
      currentListId: "list1",
      currentListName: "Nákup",
      items: { item1: { listItemText: "Mlieko", listItemDone: false } },
    });
    useCatalog.mockReturnValue({
      ...baseCatalog,
      categories: [MLIECNE_CATEGORY],
      catalogItems: [
        { id: "1", text: "Mlieko", categoryId: "cat-1", createdBy: "user-1" },
      ],
    });

    renderPage();

    await userEvent.click(screen.getByText("Pridať novú položku do zoznamu"));
    await userEvent.click(screen.getByLabelText("Vybrať z katalógu"));
    await userEvent.click(screen.getByText("Môj katalóg"));
    await userEvent.click(screen.getByRole("button", { name: "Mliečne" }));
    await userEvent.click(screen.getByRole("button", { name: "Mlieko" }));

    await userEvent.click(screen.getByText("Zatvoriť"));

    expect(
      screen.queryByText("Chyba: Táto položka sa už v zozname nachádza"),
    ).not.toBeInTheDocument();
  });
});

describe("ListEditorPage catalogue write-gate", () => {
  it("does not prompt to save to the catalogue when canEditCatalog is false", async () => {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
      canEditCatalog: false,
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: { listName: "Nákup", ownerId: "user-1" } },
      currentListId: "list1",
      currentListName: "Nákup",
      items: {
        item1: { listItemText: "Mlieko", listItemDone: false },
      },
    });
    useCatalog.mockReturnValue(baseCatalog);

    renderPage();

    await userEvent.click(
      screen.getByRole("checkbox", { name: "mark list item as done" }),
    );

    expect(screen.queryByText(/do katalógu/)).not.toBeInTheDocument();
  });
});

describe("ListEditorPage list-view category reassignment", () => {
  it("only offers the reassign-category control to the list's owner", async () => {
    useAuth.mockReturnValue({
      user: { uid: "user-2", email: "bob@example.com" },
      canEditCatalog: true,
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: {
        list1: { listName: "Nákup", ownerId: "user-1", members: ["user-1", "user-2"] },
      },
      currentListId: "list1",
      currentListName: "Nákup",
      items: { item1: { listItemText: "Mlieko", listItemDone: false } },
    });
    useCatalog.mockReturnValue({
      ...baseCatalog,
      categories: [MLIECNE_CATEGORY],
      catalogItems: [
        { id: "1", text: "Mlieko", categoryId: "cat-1", createdBy: "user-2" },
      ],
      canManageCatalogItem: () => true,
    });

    renderPage();

    expect(
      screen.queryByRole("button", { name: "presunúť položku do inej kategórie" }),
    ).not.toBeInTheDocument();
  });

  it("offers the reassign-category control to the list's owner", async () => {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
      canEditCatalog: true,
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: {
        list1: { listName: "Nákup", ownerId: "user-1", members: ["user-1"] },
      },
      currentListId: "list1",
      currentListName: "Nákup",
      items: { item1: { listItemText: "Mlieko", listItemDone: false } },
    });
    useCatalog.mockReturnValue({
      ...baseCatalog,
      categories: [MLIECNE_CATEGORY],
      catalogItems: [
        { id: "1", text: "Mlieko", categoryId: "cat-1", createdBy: "user-1" },
      ],
      canManageCatalogItem: () => true,
    });

    renderPage();

    expect(
      screen.getByRole("button", { name: "presunúť položku do inej kategórie" }),
    ).toBeInTheDocument();
  });
});

describe("ListEditorPage list deletion", () => {
  it("shows the not-empty error immediately without opening the confirm modal", async () => {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
      canEditCatalog: true,
    });
    const canDeleteList = vi.fn(() => false);
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: { listName: "Nákup", ownerId: "user-1" } },
      currentListId: "list1",
      currentListName: "Nákup",
      items: { item1: { listItemText: "Mlieko", listItemDone: false } },
      canDeleteList,
    });
    useCatalog.mockReturnValue(baseCatalog);

    renderPage();

    await userEvent.click(screen.getByLabelText("Zmazať zoznam"));

    expect(canDeleteList).toHaveBeenCalledWith("list1");
    expect(
      screen.queryByRole("button", { name: "Zmazať", exact: true }),
    ).not.toBeInTheDocument();
  });

  it("opens the confirm modal when the list is empty", async () => {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
      canEditCatalog: true,
    });
    const canDeleteList = vi.fn(() => true);
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: { listName: "Nákup", ownerId: "user-1" } },
      currentListId: "list1",
      currentListName: "Nákup",
      items: {},
      canDeleteList,
    });
    useCatalog.mockReturnValue(baseCatalog);

    renderPage();

    await userEvent.click(screen.getByLabelText("Zmazať zoznam"));

    expect(canDeleteList).toHaveBeenCalledWith("list1");
    expect(
      screen.getByRole("button", { name: "Zmazať", exact: true }),
    ).toBeInTheDocument();
  });
});
