import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  MemoryRouter,
  Route,
  Routes,
  useNavigate,
  useSearchParams,
} from "react-router-dom";
import { ThemeProvider } from "styled-components";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { downloadTextFile } from "../utils/downloadTextFile";
import "../i18n";
import { useAuth } from "../contexts/AuthContext";
import { useLists } from "../contexts/ListsContext";
import { useCatalog } from "../contexts/CatalogContext";
import { fetchNicknames } from "../services/auth";
import theme from "../theme";
import ListDetailsPage from "./ListDetailsPage";

vi.mock("../utils/downloadTextFile", () => ({
  downloadTextFile: vi.fn(),
}));

vi.mock("../contexts/AuthContext", () => ({ useAuth: vi.fn() }));
vi.mock("../contexts/ListsContext", () => ({ useLists: vi.fn() }));
vi.mock("../contexts/CatalogContext", () => ({ useCatalog: vi.fn() }));
vi.mock("../services/auth", () => ({
  fetchNicknames: vi.fn().mockResolvedValue({}),
}));
vi.mock("react-router-dom", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, useNavigate: vi.fn() };
});

// Mirrors the real ListsContext.findListBySlug (Task 4) against whichever
// `lists` object a given test passes in, so the component's own lookup
// resolves the same way it would against the real context.
function findListBySlugFor(lists) {
  return (userId, listSlug) => {
    const entry = Object.entries(lists || {}).find(
      ([, l]) => l.ownerId === userId && l.listSlug === listSlug,
    );
    return entry ? { id: entry[0], ...entry[1] } : null;
  };
}

const baseLists = {
  lists: {},
  loadingLists: false,
  items: null,
  itemsListId: null,
  loadingItems: false,
  listsError: null,
  selectList: vi.fn(),
  findListBySlug: findListBySlugFor({}),
  updateList: vi.fn(),
  deleteList: vi.fn(),
  createItem: vi.fn(),
  updateItem: vi.fn(),
  deleteItem: vi.fn(),
  copyItemToList: vi.fn(),
  moveItemToList: vi.fn(),
  markItemDone: vi.fn(),
  markItemUndone: vi.fn(),
  shareList: vi.fn(),
  sendList: vi.fn(),
  removeShare: vi.fn(),
  clearListsError: vi.fn(),
  openNotesItemId: null,
  notes: null,
  loadingNotes: false,
  openNotes: vi.fn(),
  closeNotes: vi.fn(),
  addNote: vi.fn(),
  removeNote: vi.fn(),
  setItemNotesEnabled: vi.fn(),
  markNotesUnreadAndClose: vi.fn(),
};

const baseCatalog = {
  catalogItems: [],
  categories: [],
  categorySuggestionNames: [],
  isInCatalog: () => false,
  saveToCatalog: vi.fn(),
  resolveCategoryId: vi.fn(),
  resolveOwnCategoryId: vi.fn(),
  findOwnCatalogItemByText: () => null,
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

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ThemeProvider theme={theme}>
        <Routes>
          <Route
            path="/list-editor/:userId/:listSlug"
            element={<ListDetailsPage />}
          />
        </Routes>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

// Renders alongside a probe that exposes the current URL's search string, so
// tests can assert whether the `openNotes` param was (or wasn't) stripped.
function LocationSearchDisplay() {
  const [searchParams] = useSearchParams();
  return <div data-testid="url-search">{searchParams.toString()}</div>;
}

function renderAtWithSearchDisplay(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ThemeProvider theme={theme}>
        <Routes>
          <Route
            path="/list-editor/:userId/:listSlug"
            element={
              <>
                <ListDetailsPage />
                <LocationSearchDisplay />
              </>
            }
          />
        </Routes>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

describe("ListDetailsPage not-found handling", () => {
  it("shows the not-found message and redirects to /list-editor after a delay", () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const navigate = vi.fn();
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue(baseLists);
    useCatalog.mockReturnValue(baseCatalog);
    useNavigate.mockReturnValue(navigate);

    renderAt("/list-editor/user-1/nonexistent");

    expect(screen.getByText("Zoznam nebol nájdený")).toBeInTheDocument();

    vi.advanceTimersByTime(3000);
    expect(navigate).toHaveBeenCalledWith("/list-editor", { replace: true });

    vi.useRealTimers();
  });
});

describe("ListDetailsPage valid list", () => {
  const LIST = {
    listName: "Nákup",
    ownerId: "user-1",
    listSlug: "nakup",
    members: ["user-1"],
  };

  it("renders the list name, items, and selects the list on mount", () => {
    const selectList = vi.fn();
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: LIST },
      items: { item1: { listItemText: "Mlieko", listItemDone: false } },
      selectList,
      findListBySlug: findListBySlugFor({ list1: LIST }),
    });
    useCatalog.mockReturnValue(baseCatalog);
    useNavigate.mockReturnValue(vi.fn());

    renderAt("/list-editor/user-1/nakup");

    expect(screen.getByText("Nákup", { selector: "h1" })).toBeInTheDocument();
    expect(screen.getByText("Mlieko")).toBeInTheDocument();
    expect(selectList).toHaveBeenCalledWith("list1", "Nákup");
  });

  it("clears the current list and navigates back when the back button is clicked", async () => {
    const navigate = vi.fn();
    const selectList = vi.fn();
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: LIST },
      items: {},
      selectList,
      findListBySlug: findListBySlugFor({ list1: LIST }),
    });
    useCatalog.mockReturnValue(baseCatalog);
    useNavigate.mockReturnValue(navigate);

    const { unmount } = renderAt("/list-editor/user-1/nakup");
    await userEvent.click(screen.getByLabelText("Späť na všetky zoznamy"));

    expect(navigate).toHaveBeenCalledWith("/list-editor");

    unmount();
    expect(selectList).toHaveBeenLastCalledWith(null, null);
  });

  it("shows share, delete and edit icons for the owner, hides them for a non-owner member", () => {
    useAuth.mockReturnValue({
      user: { uid: "user-2", email: "bob@example.com" },
    });
    const lists = { list1: { ...LIST, members: ["user-1", "user-2"] } };
    useLists.mockReturnValue({
      ...baseLists,
      lists,
      items: {},
      findListBySlug: findListBySlugFor(lists),
    });
    useCatalog.mockReturnValue(baseCatalog);
    useNavigate.mockReturnValue(vi.fn());

    renderAt("/list-editor/user-1/nakup");

    expect(screen.queryByLabelText("Zdieľať zoznam")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Zmazať zoznam")).not.toBeInTheDocument();
    expect(
      screen.queryByLabelText("Upraviť názov zoznamu"),
    ).not.toBeInTheDocument();
    expect(screen.getByLabelText("Hľadať v zozname")).toBeInTheDocument();
  });

  it("shows share, delete and edit icons for the owner", () => {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    const lists = { list1: { ...LIST, members: ["user-1", "user-2"] } };
    useLists.mockReturnValue({
      ...baseLists,
      lists,
      items: {},
      findListBySlug: findListBySlugFor(lists),
    });
    useCatalog.mockReturnValue(baseCatalog);
    useNavigate.mockReturnValue(vi.fn());

    renderAt("/list-editor/user-1/nakup");

    expect(screen.getByLabelText("Zdieľať zoznam")).toBeInTheDocument();
    expect(screen.getByLabelText("Zmazať zoznam")).toBeInTheDocument();
    expect(screen.getByLabelText("Upraviť názov zoznamu")).toBeInTheDocument();
  });

  it("shows the send icon for the owner and opens SendListModal on click", async () => {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    const lists = { list1: { ...LIST, members: ["user-1", "user-2"] } };
    useLists.mockReturnValue({
      ...baseLists,
      lists,
      items: {},
      findListBySlug: findListBySlugFor(lists),
    });
    useCatalog.mockReturnValue(baseCatalog);
    useNavigate.mockReturnValue(vi.fn());

    renderAt("/list-editor/user-1/nakup");

    await userEvent.click(screen.getByLabelText("Poslať zoznam"));

    expect(
      screen.getByRole("heading", { name: "Poslať zoznam" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Zoznam: Nákup")).toBeInTheDocument();
  });

  it("builds the item snapshot (text + category name) and calls sendList with the list name and email", async () => {
    const sendList = vi.fn().mockResolvedValue();
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    const lists = { list1: { ...LIST, members: ["user-1"] } };
    useLists.mockReturnValue({
      ...baseLists,
      sendList,
      lists,
      items: {
        item1: {
          listItemText: "Mlieko",
          listItemDone: false,
          categoryId: "cat-1",
        },
        item2: { listItemText: "Baterka", listItemDone: false },
      },
      findListBySlug: findListBySlugFor(lists),
    });
    useCatalog.mockReturnValue({
      ...baseCatalog,
      categories: [{ id: "cat-1", name: "Mliečne", isSystem: false }],
    });
    useNavigate.mockReturnValue(vi.fn());

    renderAt("/list-editor/user-1/nakup");
    await userEvent.click(screen.getByLabelText("Poslať zoznam"));
    await userEvent.type(
      screen.getByPlaceholderText("e-mailová adresa"),
      "bob@example.com",
    );
    await userEvent.click(screen.getByRole("button", { name: "Poslať" }));
    await userEvent.click(screen.getByRole("button", { name: "Odoslať" }));

    expect(sendList).toHaveBeenCalledWith(
      "Nákup",
      [
        { text: "Mlieko", categoryName: "Mliečne" },
        { text: "Baterka", categoryName: null },
      ],
      "bob@example.com",
    );
  });

  it("shows the sendList rejection inline in SendListModal instead of swallowing it", async () => {
    const sendList = vi
      .fn()
      .mockRejectedValue(new Error("Používateľ neexistuje"));
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    const lists = { list1: { ...LIST, members: ["user-1"] } };
    useLists.mockReturnValue({
      ...baseLists,
      sendList,
      lists,
      items: {},
      findListBySlug: findListBySlugFor(lists),
    });
    useCatalog.mockReturnValue(baseCatalog);
    useNavigate.mockReturnValue(vi.fn());

    renderAt("/list-editor/user-1/nakup");
    await userEvent.click(screen.getByLabelText("Poslať zoznam"));
    await userEvent.type(
      screen.getByPlaceholderText("e-mailová adresa"),
      "ghost@example.com",
    );
    await userEvent.click(screen.getByRole("button", { name: "Poslať" }));
    await userEvent.click(screen.getByRole("button", { name: "Odoslať" }));

    expect(
      await screen.findByText("Používateľ neexistuje"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Poslať zoznam" }),
    ).toBeInTheDocument();
  });

  it("shows the shareList rejection inline in ShareListModal instead of swallowing it", async () => {
    const shareList = vi
      .fn()
      .mockRejectedValue(new Error("Používateľ neexistuje"));
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    const lists = { list1: { ...LIST, members: ["user-1"] } };
    useLists.mockReturnValue({
      ...baseLists,
      shareList,
      lists,
      items: {},
      findListBySlug: findListBySlugFor(lists),
    });
    useCatalog.mockReturnValue(baseCatalog);
    useNavigate.mockReturnValue(vi.fn());

    renderAt("/list-editor/user-1/nakup");
    await userEvent.click(screen.getByLabelText("Zdieľať zoznam"));
    await userEvent.type(
      screen.getByPlaceholderText("e-mailová adresa"),
      "ghost@example.com",
    );
    await userEvent.click(screen.getByText("Pozvať"));
    await userEvent.click(
      screen.getByRole("button", { name: "Poslať pozvánku" }),
    );

    expect(
      await screen.findByText("Používateľ neexistuje"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Zdieľať zoznam" }),
    ).toBeInTheDocument();
  });

  it("shows the removeShare rejection inline in ShareListModal instead of swallowing it", async () => {
    const removeShare = vi
      .fn()
      .mockRejectedValue(new Error("Zlyhalo odobratie"));
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    const lists = {
      list1: {
        ...LIST,
        members: ["user-1", "member-uid"],
        sharedWith: { "member-uid": true },
      },
    };
    useLists.mockReturnValue({
      ...baseLists,
      removeShare,
      lists,
      items: {},
      findListBySlug: findListBySlugFor(lists),
    });
    useCatalog.mockReturnValue(baseCatalog);
    useNavigate.mockReturnValue(vi.fn());
    fetchNicknames.mockResolvedValue({ "member-uid": "bob" });

    renderAt("/list-editor/user-1/nakup");
    await userEvent.click(screen.getByLabelText("Zdieľať zoznam"));
    await userEvent.click(await screen.findByText("Odobrať"));

    expect(await screen.findByText("Zlyhalo odobratie")).toBeInTheDocument();
    expect(removeShare).toHaveBeenCalledWith("list1", "member-uid");
  });

  describe("ListDetailsPage list search", () => {
    function setup(items) {
      useAuth.mockReturnValue({
        user: { uid: "user-1", email: "alice@example.com" },
      });
      useLists.mockReturnValue({
        ...baseLists,
        lists: { list1: LIST },
        items,
        findListBySlug: findListBySlugFor({ list1: LIST }),
      });
      useCatalog.mockReturnValue(baseCatalog);
      useNavigate.mockReturnValue(vi.fn());
      renderAt("/list-editor/user-1/nakup");
    }

    it("swaps the list name heading for a search input, and hides edit/share/delete, when the search icon is clicked", async () => {
      setup({ item1: { listItemText: "Mlieko", listItemDone: false } });

      expect(screen.getByText("Nákup", { selector: "h1" })).toBeInTheDocument();

      await userEvent.click(screen.getByLabelText("Hľadať v zozname"));

      expect(
        screen.queryByText("Nákup", { selector: "h1" }),
      ).not.toBeInTheDocument();
      expect(
        screen.getByPlaceholderText("Hľadať položku..."),
      ).toBeInTheDocument();
      expect(screen.queryByLabelText("Zdieľať zoznam")).not.toBeInTheDocument();
      expect(screen.queryByLabelText("Zmazať zoznam")).not.toBeInTheDocument();
      expect(
        screen.queryByLabelText("Upraviť názov zoznamu"),
      ).not.toBeInTheDocument();
    });

    it("filters the item list as the user types in the search input", async () => {
      setup({
        item1: { listItemText: "Mlieko", listItemDone: false },
        item2: { listItemText: "Chlieb", listItemDone: false },
      });

      await userEvent.click(screen.getByLabelText("Hľadať v zozname"));
      await userEvent.type(
        screen.getByPlaceholderText("Hľadať položku..."),
        "chl",
      );

      expect(screen.getByText("Chlieb")).toBeInTheDocument();
      expect(screen.queryByText("Mlieko")).not.toBeInTheDocument();
    });

    it("closes the search and restores the heading, clearing the query, when the search icon is clicked again", async () => {
      setup({
        item1: { listItemText: "Mlieko", listItemDone: false },
        item2: { listItemText: "Chlieb", listItemDone: false },
      });

      await userEvent.click(screen.getByLabelText("Hľadať v zozname"));
      await userEvent.type(
        screen.getByPlaceholderText("Hľadať položku..."),
        "chl",
      );
      await userEvent.click(screen.getByLabelText("Hľadať v zozname"));

      expect(screen.getByText("Nákup", { selector: "h1" })).toBeInTheDocument();
      expect(screen.getByText("Mlieko")).toBeInTheDocument();
      expect(screen.getByText("Chlieb")).toBeInTheDocument();
    });
  });

  describe("ListDetailsPage list deletion", () => {
    const ownerLists = { list1: LIST };

    it("opens the confirm-delete modal directly for an empty list", async () => {
      useAuth.mockReturnValue({
        user: { uid: "user-1", email: "alice@example.com" },
      });
      useLists.mockReturnValue({
        ...baseLists,
        lists: ownerLists,
        items: {},
        findListBySlug: findListBySlugFor(ownerLists),
      });
      useCatalog.mockReturnValue(baseCatalog);
      useNavigate.mockReturnValue(vi.fn());

      renderAt("/list-editor/user-1/nakup");

      await userEvent.click(screen.getByLabelText("Zmazať zoznam"));

      expect(screen.getByText("Potvrdiť zmazanie")).toBeInTheDocument();
      expect(
        screen.queryByText("Zoznam obsahuje položky"),
      ).not.toBeInTheDocument();
    });

    it("opens the warning modal first for a list with items, then the confirm modal on Continue", async () => {
      useAuth.mockReturnValue({
        user: { uid: "user-1", email: "alice@example.com" },
      });
      useLists.mockReturnValue({
        ...baseLists,
        lists: ownerLists,
        items: {
          "item-1": { listItemText: "Mlieko", listItemDone: true },
          "item-2": { listItemText: "Chlieb", listItemDone: false },
        },
        findListBySlug: findListBySlugFor(ownerLists),
      });
      useCatalog.mockReturnValue(baseCatalog);
      useNavigate.mockReturnValue(vi.fn());

      renderAt("/list-editor/user-1/nakup");

      await userEvent.click(screen.getByLabelText("Zmazať zoznam"));

      expect(screen.getByText("Zoznam obsahuje položky")).toBeInTheDocument();
      expect(screen.getByText(/Ukončené: 1/)).toBeInTheDocument();
      expect(screen.getByText(/Neukončené: 1/)).toBeInTheDocument();
      expect(screen.queryByText("Potvrdiť zmazanie")).not.toBeInTheDocument();

      await userEvent.click(screen.getByText("Pokračovať"));

      expect(screen.getByText("Potvrdiť zmazanie")).toBeInTheDocument();
      expect(
        screen.queryByText("Zoznam obsahuje položky"),
      ).not.toBeInTheDocument();
    });

    it("calls deleteList and navigates away after confirming, for a list with items", async () => {
      const deleteList = vi.fn().mockResolvedValue(undefined);
      const navigate = vi.fn();
      useAuth.mockReturnValue({
        user: { uid: "user-1", email: "alice@example.com" },
      });
      useLists.mockReturnValue({
        ...baseLists,
        lists: ownerLists,
        items: { "item-1": { listItemText: "Mlieko", listItemDone: false } },
        deleteList,
        findListBySlug: findListBySlugFor(ownerLists),
      });
      useCatalog.mockReturnValue(baseCatalog);
      useNavigate.mockReturnValue(navigate);

      renderAt("/list-editor/user-1/nakup");

      await userEvent.click(screen.getByLabelText("Zmazať zoznam"));
      await userEvent.click(screen.getByText("Pokračovať"));
      await userEvent.click(
        screen.getByRole("button", { name: "Zmazať", exact: true }),
      );

      expect(deleteList).toHaveBeenCalledWith("list1");
      expect(navigate).toHaveBeenCalledWith("/list-editor");
    });
  });

  it("creates a new item through the add-item form, after confirming its category", async () => {
    const createItem = vi.fn();
    const saveToCatalog = vi.fn().mockResolvedValue("cat-new");
    const resolveCategoryId = vi.fn().mockResolvedValue("cat-new");
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: LIST },
      items: {},
      createItem,
      findListBySlug: findListBySlugFor({ list1: LIST }),
    });
    useCatalog.mockReturnValue({
      ...baseCatalog,
      saveToCatalog,
      resolveCategoryId,
    });
    useNavigate.mockReturnValue(vi.fn());

    renderAt("/list-editor/user-1/nakup");

    await userEvent.click(screen.getByText("Pridať novú položku do zoznamu"));
    expect(screen.getByText("Nová položka")).toBeInTheDocument();
    await userEvent.type(screen.getByRole("textbox"), "Maslo");
    await userEvent.click(screen.getByText("Pridať"));
    await userEvent.type(screen.getByPlaceholderText("Kategória"), "Mliečne");
    await userEvent.click(screen.getByText("Uložiť"));
    await userEvent.click(screen.getByText("Uložiť"));

    expect(saveToCatalog).toHaveBeenCalledWith("Maslo", "Mliečne");
    expect(createItem).toHaveBeenCalledWith("Maslo", "cat-new");
  });

  it("disables the save button when nothing changed", async () => {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: LIST },
      items: {},
      findListBySlug: findListBySlugFor({ list1: LIST }),
    });
    useCatalog.mockReturnValue(baseCatalog);
    useNavigate.mockReturnValue(vi.fn());

    renderAt("/list-editor/user-1/nakup");

    await userEvent.click(screen.getByLabelText("Upraviť názov zoznamu"));
    expect(screen.getByRole("textbox")).toHaveValue("Nákup");
    expect(screen.getByText("Uložiť zmeny")).toBeDisabled();
  });

  it("submits a rename with an unchanged name without a duplicate-name error once something else changed, and navigates to the new URL", async () => {
    const updateList = vi.fn();
    const navigate = vi.fn();
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: LIST },
      items: {},
      updateList,
      findListBySlug: findListBySlugFor({ list1: LIST }),
    });
    useCatalog.mockReturnValue(baseCatalog);
    useNavigate.mockReturnValue(navigate);

    renderAt("/list-editor/user-1/nakup");

    await userEvent.click(screen.getByLabelText("Upraviť názov zoznamu"));
    expect(screen.getByRole("textbox")).toHaveValue("Nákup");
    await userEvent.click(
      screen.getByRole("checkbox", { name: "Povoliť poznámky k položkám" }),
    );
    await userEvent.click(screen.getByText("Uložiť zmeny"));

    expect(
      screen.queryByText("Chyba: Zoznam s názvom Nákup už existuje"),
    ).not.toBeInTheDocument();
    expect(updateList).toHaveBeenCalledWith("list1", "Nákup", "nakup", false);
    expect(navigate).toHaveBeenCalledWith("/list-editor/user-1/nakup", {
      replace: true,
    });
  });

  it("does not deselect/reselect the list (and so does not flash the empty-list state) when only the list name changes", () => {
    const selectList = vi.fn();
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    const lists = { list1: LIST };
    useLists.mockReturnValue({
      ...baseLists,
      lists,
      items: { item1: { listItemText: "Mlieko", listItemDone: false } },
      selectList,
      findListBySlug: findListBySlugFor(lists),
    });
    useCatalog.mockReturnValue(baseCatalog);
    useNavigate.mockReturnValue(vi.fn());

    const { rerender } = renderAt("/list-editor/user-1/nakup");

    expect(selectList).toHaveBeenCalledTimes(1);
    expect(selectList).toHaveBeenCalledWith("list1", "Nákup");

    // Simulate the moment right after a rename succeeds: the list's id and
    // listSlug are unchanged (still resolves at the same URL), only its
    // listName changed. This used to retrigger the selectList effect
    // (dep on list.listName), causing a spurious selectList(null, null)
    // deselect that, in the real ListsContext, unsubscribes/resubscribes
    // items and flashes the empty-list state.
    const renamedLists = { list1: { ...LIST, listName: "Nákup 2" } };
    useLists.mockReturnValue({
      ...baseLists,
      lists: renamedLists,
      items: { item1: { listItemText: "Mlieko", listItemDone: false } },
      selectList,
      findListBySlug: findListBySlugFor(renamedLists),
    });

    rerender(
      <MemoryRouter initialEntries={["/list-editor/user-1/nakup"]}>
        <ThemeProvider theme={theme}>
          <Routes>
            <Route
              path="/list-editor/:userId/:listSlug"
              element={<ListDetailsPage />}
            />
          </Routes>
        </ThemeProvider>
      </MemoryRouter>,
    );

    expect(screen.getByText("Mlieko")).toBeInTheDocument();
    expect(selectList).not.toHaveBeenCalledWith(null, null);
    // Still just the one call from mount: an id-stable listName change
    // must not re-run the select/deselect effect at all.
    expect(selectList).toHaveBeenCalledTimes(1);
  });

  it("shows the duplicate-name error when renaming to a name used by a different list", async () => {
    const updateList = vi.fn();
    const lists = {
      list1: LIST,
      list2: {
        listName: "Drogéria",
        ownerId: "user-1",
        listSlug: "drogeria",
        members: ["user-1"],
      },
    };
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists,
      items: {},
      updateList,
      findListBySlug: findListBySlugFor(lists),
    });
    useCatalog.mockReturnValue(baseCatalog);
    useNavigate.mockReturnValue(vi.fn());

    renderAt("/list-editor/user-1/nakup");

    await userEvent.click(screen.getByLabelText("Upraviť názov zoznamu"));
    const textbox = screen.getByRole("textbox");
    await userEvent.clear(textbox);
    await userEvent.type(textbox, "Drogéria");
    await userEvent.click(screen.getByText("Uložiť zmeny"));

    expect(
      screen.getByText("Chyba: Zoznam s názvom Drogéria už existuje"),
    ).toBeInTheDocument();
    expect(updateList).not.toHaveBeenCalled();
  });

  it("shows the owner's nickname tag for a non-owner member, and hides it for the owner", async () => {
    fetchNicknames.mockResolvedValue({ "user-1": "alice" });
    useAuth.mockReturnValue({
      user: { uid: "user-2", email: "bob@example.com" },
    });
    const lists = {
      list1: { ...LIST, members: ["user-1", "user-2"] },
    };
    useLists.mockReturnValue({
      ...baseLists,
      lists,
      items: {},
      findListBySlug: findListBySlugFor(lists),
    });
    useCatalog.mockReturnValue(baseCatalog);
    useNavigate.mockReturnValue(vi.fn());

    renderAt("/list-editor/user-1/nakup");

    expect(await screen.findByText("(alice)")).toBeInTheDocument();
  });

  it("marks an item done via markItemDone, and undone via markItemUndone", async () => {
    const markItemDone = vi.fn();
    const markItemUndone = vi.fn();
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: LIST },
      items: {
        item1: {
          listItemText: "Mlieko",
          listItemDone: false,
          createdBy: "user-1",
        },
      },
      markItemDone,
      markItemUndone,
      findListBySlug: findListBySlugFor({ list1: LIST }),
    });
    useCatalog.mockReturnValue(baseCatalog);
    useNavigate.mockReturnValue(vi.fn());

    renderAt("/list-editor/user-1/nakup");

    await userEvent.click(
      screen.getByRole("checkbox", { name: "mark list item as done" }),
    );

    expect(markItemDone).toHaveBeenCalledWith("item1");
    expect(markItemUndone).not.toHaveBeenCalled();
  });

  it("opens the item edit form as a modal dialog, and still saves the edited text via updateItem", async () => {
    const updateItem = vi.fn();
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: LIST },
      items: {
        item1: {
          listItemText: "Mlieko",
          listItemDone: false,
          createdBy: "user-1",
        },
      },
      updateItem,
      findListBySlug: findListBySlugFor({ list1: LIST }),
    });
    useCatalog.mockReturnValue(baseCatalog);
    useNavigate.mockReturnValue(vi.fn());

    renderAt("/list-editor/user-1/nakup");

    await userEvent.click(screen.getByText("Mlieko"));

    const dialog = screen.getByRole("dialog");
    const textbox = screen.getByRole("textbox");
    expect(dialog).toContainElement(textbox);
    expect(screen.getByText("Upraviť položku")).toBeInTheDocument();

    await userEvent.clear(textbox);
    await userEvent.type(textbox, "Chlieb");
    await userEvent.click(screen.getByText("Uložiť"));

    expect(updateItem).toHaveBeenCalledWith("item1", {
      listItemText: "Chlieb",
    });
  });

  it("excludes the item's current category from the move-to suggestion chips", async () => {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: LIST },
      items: {
        item1: {
          listItemText: "Mlieko",
          listItemDone: false,
          createdBy: "user-1",
          categoryId: "cat-1",
        },
      },
      findListBySlug: findListBySlugFor({ list1: LIST }),
    });
    useCatalog.mockReturnValue({
      ...baseCatalog,
      categories: [
        { id: "cat-1", name: "Mliečne", createdBy: "user-1", isSystem: false },
        { id: "cat-2", name: "Zelenina", createdBy: "user-1", isSystem: false },
      ],
      categorySuggestionNames: ["Mliečne", "Zelenina"],
    });
    useNavigate.mockReturnValue(vi.fn());

    renderAt("/list-editor/user-1/nakup");

    await userEvent.click(screen.getByText("Mlieko"));
    await userEvent.click(
      screen.getByRole("button", {
        name: "presunúť položku do inej kategórie",
      }),
    );

    expect(
      screen.queryByRole("button", { name: "Mliečne" }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("Zelenina")).toBeInTheDocument();
  });

  it("keeps the save button enabled when the item text is unchanged", async () => {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: LIST },
      items: {
        item1: {
          listItemText: "Mlieko",
          listItemDone: false,
          createdBy: "user-1",
        },
      },
      findListBySlug: findListBySlugFor({ list1: LIST }),
    });
    useCatalog.mockReturnValue(baseCatalog);
    useNavigate.mockReturnValue(vi.fn());

    renderAt("/list-editor/user-1/nakup");

    await userEvent.click(screen.getByText("Mlieko"));

    const saveButton = screen.getByText("Uložiť");
    const textbox = screen.getByRole("textbox");

    expect(saveButton).toBeEnabled();

    await userEvent.clear(textbox);
    await userEvent.type(textbox, "Chlieb");
    expect(saveButton).toBeEnabled();

    await userEvent.clear(textbox);
    await userEvent.type(textbox, "Mlieko");
    expect(saveButton).toBeEnabled();
  });

  it("closes the item edit form when clicking outside the dialog, without saving", async () => {
    const updateItem = vi.fn();
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: LIST },
      items: {
        item1: {
          listItemText: "Mlieko",
          listItemDone: false,
          createdBy: "user-1",
        },
      },
      updateItem,
      findListBySlug: findListBySlugFor({ list1: LIST }),
    });
    useCatalog.mockReturnValue(baseCatalog);
    useNavigate.mockReturnValue(vi.fn());

    renderAt("/list-editor/user-1/nakup");

    await userEvent.click(screen.getByText("Mlieko"));
    const dialog = screen.getByRole("dialog");

    await userEvent.click(dialog.parentElement);

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(updateItem).not.toHaveBeenCalled();
  });

  it("closes the add-item form's dialog before opening the catalog picker, so they never stack", async () => {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: LIST },
      items: {},
      findListBySlug: findListBySlugFor({ list1: LIST }),
    });
    useCatalog.mockReturnValue(baseCatalog);
    useNavigate.mockReturnValue(vi.fn());

    renderAt("/list-editor/user-1/nakup");

    await userEvent.click(screen.getByText("Pridať novú položku do zoznamu"));
    expect(screen.getAllByRole("dialog")).toHaveLength(1);

    await userEvent.click(
      screen.getByRole("button", { name: "Vybrať z katalógu" }),
    );

    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  });
});

describe("ListDetailsPage item creation flows", () => {
  const LIST = {
    listName: "Nákup",
    ownerId: "user-1",
    listSlug: "nakup",
    members: ["user-1"],
  };

  function setup(catalogOverrides = {}, listsOverrides = {}) {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: LIST },
      items: {},
      findListBySlug: findListBySlugFor({ list1: LIST }),
      ...listsOverrides,
    });
    useCatalog.mockReturnValue({ ...baseCatalog, ...catalogOverrides });
    renderAt("/list-editor/user-1/nakup");
  }

  it("Flow A: blocks item creation behind the category modal for genuinely new text, and dual-writes on confirm", async () => {
    const createItem = vi.fn();
    const saveToCatalog = vi.fn().mockResolvedValue("cat-new");
    const resolveCategoryId = vi.fn().mockResolvedValue("cat-new");
    setup(
      { isInCatalog: () => false, saveToCatalog, resolveCategoryId },
      { createItem },
    );

    await userEvent.click(screen.getByText("Pridať novú položku do zoznamu"));
    await userEvent.type(screen.getByRole("textbox"), "Jogurt");
    await userEvent.click(screen.getByText("Pridať"));

    expect(createItem).not.toHaveBeenCalled();
    await userEvent.type(screen.getByPlaceholderText("Kategória"), "Mliečne");
    await userEvent.click(screen.getByText("Uložiť"));
    await userEvent.click(screen.getByText("Uložiť"));

    expect(saveToCatalog).toHaveBeenCalledWith("Jogurt", "Mliečne");
    expect(createItem).toHaveBeenCalledWith("Jogurt", "cat-new");
  });

  it("Flow A skip: creates the item with no categoryId and does not touch the catalog", async () => {
    const createItem = vi.fn();
    const saveToCatalog = vi.fn();
    setup({ isInCatalog: () => false, saveToCatalog }, { createItem });

    await userEvent.click(screen.getByText("Pridať novú položku do zoznamu"));
    await userEvent.type(screen.getByRole("textbox"), "Jogurt");
    await userEvent.click(screen.getByText("Pridať"));
    await userEvent.click(screen.getByText("Preskočiť"));

    expect(saveToCatalog).not.toHaveBeenCalled();
    expect(createItem).toHaveBeenCalledWith("Jogurt", undefined);
  });

  it("Flow B: blocks behind the category modal for text already in the catalog, and only sets categoryId (no catalog write)", async () => {
    const createItem = vi.fn();
    const resolveCategoryId = vi.fn().mockResolvedValue("cat-1");
    const saveToCatalog = vi.fn();
    setup(
      { isInCatalog: () => true, resolveCategoryId, saveToCatalog },
      { createItem },
    );

    await userEvent.click(screen.getByText("Pridať novú položku do zoznamu"));
    await userEvent.type(screen.getByRole("textbox"), "Mlieko");
    await userEvent.click(screen.getByText("Pridať"));

    expect(createItem).not.toHaveBeenCalled();
    await userEvent.type(screen.getByPlaceholderText("Kategória"), "Mliečne");
    await userEvent.click(screen.getByText("Uložiť"));

    expect(saveToCatalog).not.toHaveBeenCalled();
    expect(resolveCategoryId).toHaveBeenCalledWith("Mliečne");
    expect(createItem).toHaveBeenCalledWith("Mlieko", "cat-1");
  });

  it("Flow C: picking from the catalog picker creates the item with the picked item's categoryId, no modal", async () => {
    const createItem = vi.fn();
    setup(
      {
        catalogItems: [
          {
            id: "ci-1",
            text: "Mlieko",
            categoryId: "cat-1",
            createdBy: "user-1",
          },
        ],
        categories: [
          {
            id: "cat-1",
            name: "Mliečne",
            createdBy: "user-1",
            isSystem: false,
          },
        ],
      },
      { createItem },
    );

    await userEvent.click(
      screen.getByRole("button", { name: "Vybrať z katalógu" }),
    );
    await userEvent.click(screen.getByText(/^Môj katalóg/));
    await userEvent.click(screen.getByText(/^Mliečne/));
    await userEvent.click(screen.getByText("Mlieko"));

    expect(createItem).toHaveBeenCalledWith("Mlieko", "cat-1");
    expect(screen.queryByPlaceholderText("Kategória")).not.toBeInTheDocument();
  });
});

describe("ListDetailsPage add item from category header", () => {
  const LIST = {
    listName: "Nákup",
    ownerId: "user-1",
    listSlug: "nakup",
    members: ["user-1"],
  };

  function setup(catalogOverrides = {}, listsOverrides = {}) {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: LIST },
      items: {},
      findListBySlug: findListBySlugFor({ list1: LIST }),
      ...listsOverrides,
    });
    useCatalog.mockReturnValue({ ...baseCatalog, ...catalogOverrides });
    renderAt("/list-editor/user-1/nakup");
  }

  it("creates the item directly with the clicked category's id, skipping the assign-category modal", async () => {
    const createItem = vi.fn();
    const categories = [
      { id: "cat-1", name: "Mliečne", createdBy: "user-1", isSystem: false },
    ];
    setup(
      { isInCatalog: () => true, categories },
      {
        createItem,
        items: {
          item1: {
            listItemText: "Jogurt",
            listItemDone: false,
            categoryId: "cat-1",
          },
        },
      },
    );

    await userEvent.click(
      screen.getByRole("button", {
        name: "Pridať položku do kategórie Mliečne",
      }),
    );
    expect(screen.getByText("Nová položka – Mliečne")).toBeInTheDocument();
    await userEvent.type(screen.getByRole("textbox"), "Maslo");
    await userEvent.click(screen.getByText("Pridať"));

    expect(screen.queryByPlaceholderText("Kategória")).not.toBeInTheDocument();
    expect(createItem).toHaveBeenCalledWith("Maslo", "cat-1");
  });

  it("submitting via Nezaradené creates the item with no categoryId and does not touch the catalog", async () => {
    const createItem = vi.fn();
    const saveToCatalog = vi.fn();
    setup(
      { isInCatalog: () => false, saveToCatalog },
      {
        createItem,
        items: { item1: { listItemText: "Banán", listItemDone: false } },
      },
    );

    await userEvent.click(
      screen.getByRole("button", {
        name: "Pridať položku do kategórie Nezaradené",
      }),
    );
    expect(screen.getByText("Nová položka – Nezaradené")).toBeInTheDocument();
    await userEvent.type(screen.getAllByRole("textbox")[0], "Hruška");
    await userEvent.click(screen.getByText("Pridať"));

    expect(saveToCatalog).not.toHaveBeenCalled();
    expect(createItem).toHaveBeenCalledWith("Hruška", undefined);
  });

  it("dual-writes to the catalog when the item text isn't already cataloged under a real category", async () => {
    const createItem = vi.fn();
    const saveToCatalog = vi.fn().mockResolvedValue("cat-1");
    const categories = [
      { id: "cat-1", name: "Mliečne", createdBy: "user-1", isSystem: false },
    ];
    setup(
      { isInCatalog: () => false, saveToCatalog, categories },
      {
        createItem,
        items: {
          item1: {
            listItemText: "Jogurt",
            listItemDone: false,
            categoryId: "cat-1",
          },
        },
      },
    );

    await userEvent.click(
      screen.getByRole("button", {
        name: "Pridať položku do kategórie Mliečne",
      }),
    );
    await userEvent.type(screen.getByRole("textbox"), "Maslo");
    await userEvent.click(screen.getByText("Pridať"));

    expect(saveToCatalog).toHaveBeenCalledWith("Maslo", "Mliečne");
    expect(createItem).toHaveBeenCalledWith("Maslo", "cat-1");
  });

  it("hides the catalog-picker icon and autocomplete while the preset-category form is open", async () => {
    const categories = [
      { id: "cat-1", name: "Mliečne", createdBy: "user-1", isSystem: false },
    ];
    setup(
      {
        isInCatalog: () => true,
        categories,
        catalogItems: [
          {
            id: "ci-1",
            text: "Maslo",
            categoryId: "cat-1",
            createdBy: "user-1",
          },
        ],
      },
      {
        items: {
          item1: {
            listItemText: "Jogurt",
            listItemDone: false,
            categoryId: "cat-1",
          },
        },
      },
    );

    await userEvent.click(
      screen.getByRole("button", {
        name: "Pridať položku do kategórie Mliečne",
      }),
    );

    expect(
      screen.queryByRole("button", { name: "Vybrať z katalógu" }),
    ).not.toBeInTheDocument();
    await userEvent.type(screen.getByRole("textbox"), "Maslo");
    expect(
      screen.queryByText("Maslo", { selector: "button" }),
    ).not.toBeInTheDocument();
  });

  it("leaves the form open and does not create the item if saveToCatalog fails", async () => {
    const createItem = vi.fn();
    const saveToCatalog = vi.fn().mockResolvedValue(null);
    const categories = [
      { id: "cat-1", name: "Mliečne", createdBy: "user-1", isSystem: false },
    ];
    setup(
      { isInCatalog: () => false, saveToCatalog, categories },
      {
        createItem,
        items: {
          item1: {
            listItemText: "Jogurt",
            listItemDone: false,
            categoryId: "cat-1",
          },
        },
      },
    );

    await userEvent.click(
      screen.getByRole("button", {
        name: "Pridať položku do kategórie Mliečne",
      }),
    );
    await userEvent.type(screen.getByRole("textbox"), "Maslo");
    await userEvent.click(screen.getByText("Pridať"));

    expect(createItem).not.toHaveBeenCalled();
    expect(screen.getByRole("textbox")).toBeInTheDocument();
  });

  it("canceling a preset-category form and using the top-of-list add button still routes through the normal assign-category flow", async () => {
    const createItem = vi.fn();
    const categories = [
      { id: "cat-1", name: "Mliečne", createdBy: "user-1", isSystem: false },
    ];
    setup(
      { isInCatalog: () => false, categories },
      {
        createItem,
        items: {
          item1: {
            listItemText: "Jogurt",
            listItemDone: false,
            categoryId: "cat-1",
          },
        },
      },
    );

    await userEvent.click(
      screen.getByRole("button", {
        name: "Pridať položku do kategórie Mliečne",
      }),
    );
    await userEvent.click(screen.getByText("Zrušiť"));

    await userEvent.click(screen.getByText("Pridať novú položku do zoznamu"));
    await userEvent.type(screen.getByRole("textbox"), "Maslo");
    await userEvent.click(screen.getByText("Pridať"));

    expect(createItem).not.toHaveBeenCalled();
    expect(screen.getByPlaceholderText("Kategória")).toBeInTheDocument();
  });

  it("still blocks duplicate item text on the preset-category path", async () => {
    const createItem = vi.fn();
    const categories = [
      { id: "cat-1", name: "Mliečne", createdBy: "user-1", isSystem: false },
    ];
    setup(
      { isInCatalog: () => true, categories },
      {
        createItem,
        items: {
          item1: {
            listItemText: "Maslo",
            listItemDone: false,
            categoryId: "cat-1",
          },
        },
      },
    );

    await userEvent.click(
      screen.getByRole("button", {
        name: "Pridať položku do kategórie Mliečne",
      }),
    );
    await userEvent.type(screen.getByRole("textbox"), "Maslo");
    await userEvent.click(screen.getByText("Pridať"));

    expect(createItem).not.toHaveBeenCalled();
    expect(
      screen.getByText("Chyba: Táto položka sa už v zozname nachádza"),
    ).toBeInTheDocument();
  });

  it("still blocks too-short item text on the preset-category path", async () => {
    const createItem = vi.fn();
    const categories = [
      { id: "cat-1", name: "Mliečne", createdBy: "user-1", isSystem: false },
    ];
    setup(
      { isInCatalog: () => false, categories },
      {
        createItem,
        items: {
          item1: {
            listItemText: "Jogurt",
            listItemDone: false,
            categoryId: "cat-1",
          },
        },
      },
    );

    await userEvent.click(
      screen.getByRole("button", {
        name: "Pridať položku do kategórie Mliečne",
      }),
    );
    await userEvent.type(screen.getByRole("textbox"), "ab");
    await userEvent.click(screen.getByText("Pridať"));

    expect(createItem).not.toHaveBeenCalled();
    expect(
      screen.getByText("Chyba: Položka zoznamu musí mať aspoň 3 znaky"),
    ).toBeInTheDocument();
  });

  it("named category, checkbox unchecked (default): creates the item and saves it to the catalog", async () => {
    const createItem = vi.fn();
    const saveToCatalog = vi.fn().mockResolvedValue("cat-1");
    const categories = [
      { id: "cat-1", name: "Mliečne", createdBy: "user-1", isSystem: false },
    ];
    setup(
      { isInCatalog: () => false, saveToCatalog, categories },
      {
        createItem,
        items: {
          item1: {
            listItemText: "Jogurt",
            listItemDone: false,
            categoryId: "cat-1",
          },
        },
      },
    );

    await userEvent.click(
      screen.getByRole("button", {
        name: "Pridať položku do kategórie Mliečne",
      }),
    );
    expect(
      screen.getByRole("checkbox", {
        name: "Neukladať položku aj do katalógu",
      }),
    ).toHaveAttribute("aria-checked", "false");
    await userEvent.type(screen.getByRole("textbox"), "Maslo");
    await userEvent.click(screen.getByText("Pridať"));

    expect(saveToCatalog).toHaveBeenCalledWith("Maslo", "Mliečne");
    expect(createItem).toHaveBeenCalledWith("Maslo", "cat-1");
  });

  it("named category, checkbox checked: creates the item in the category only, no catalog write", async () => {
    const createItem = vi.fn();
    const saveToCatalog = vi.fn();
    const categories = [
      { id: "cat-1", name: "Mliečne", createdBy: "user-1", isSystem: false },
    ];
    setup(
      { isInCatalog: () => false, saveToCatalog, categories },
      {
        createItem,
        items: {
          item1: {
            listItemText: "Jogurt",
            listItemDone: false,
            categoryId: "cat-1",
          },
        },
      },
    );

    await userEvent.click(
      screen.getByRole("button", {
        name: "Pridať položku do kategórie Mliečne",
      }),
    );
    await userEvent.type(screen.getByRole("textbox"), "Maslo");
    await userEvent.click(
      screen.getByRole("checkbox", {
        name: "Neukladať položku aj do katalógu",
      }),
    );
    await userEvent.click(screen.getByText("Pridať"));

    expect(saveToCatalog).not.toHaveBeenCalled();
    expect(createItem).toHaveBeenCalledWith("Maslo", "cat-1");
  });

  it("Nezaradené with a category name filled in: saves to the catalog under that category and categorizes the item", async () => {
    const createItem = vi.fn();
    const saveToCatalog = vi.fn().mockResolvedValue("cat-new");
    setup(
      { isInCatalog: () => false, saveToCatalog },
      {
        createItem,
        items: { item1: { listItemText: "Banán", listItemDone: false } },
      },
    );

    await userEvent.click(
      screen.getByRole("button", {
        name: "Pridať položku do kategórie Nezaradené",
      }),
    );
    await userEvent.type(screen.getAllByRole("textbox")[0], "Hruška");
    await userEvent.type(
      screen.getByPlaceholderText("Kategória pre katalóg (voliteľné)"),
      "Ovocie",
    );
    await userEvent.click(screen.getByText("Pridať"));

    expect(saveToCatalog).toHaveBeenCalledWith("Hruška", "Ovocie");
    expect(createItem).toHaveBeenCalledWith("Hruška", "cat-new");
  });

  it("Nezaradené left blank: creates the item with no category and does not touch the catalog", async () => {
    const createItem = vi.fn();
    const saveToCatalog = vi.fn();
    setup(
      { isInCatalog: () => false, saveToCatalog },
      {
        createItem,
        items: { item1: { listItemText: "Banán", listItemDone: false } },
      },
    );

    await userEvent.click(
      screen.getByRole("button", {
        name: "Pridať položku do kategórie Nezaradené",
      }),
    );
    expect(
      screen.getByPlaceholderText("Kategória pre katalóg (voliteľné)"),
    ).toHaveValue("");
    await userEvent.type(screen.getAllByRole("textbox")[0], "Hruška");
    await userEvent.click(screen.getByText("Pridať"));

    expect(saveToCatalog).not.toHaveBeenCalled();
    expect(createItem).toHaveBeenCalledWith("Hruška", undefined);
  });

  it("named category, item already in catalog: no checkbox is rendered", async () => {
    const categories = [
      { id: "cat-1", name: "Mliečne", createdBy: "user-1", isSystem: false },
    ];
    setup(
      { isInCatalog: () => true, categories },
      {
        items: {
          item1: {
            listItemText: "Jogurt",
            listItemDone: false,
            categoryId: "cat-1",
          },
        },
      },
    );

    await userEvent.click(
      screen.getByRole("button", {
        name: "Pridať položku do kategórie Mliečne",
      }),
    );
    await userEvent.type(screen.getByRole("textbox"), "Maslo");

    expect(
      screen.queryByRole("checkbox", {
        name: "Neukladať položku aj do katalógu",
      }),
    ).not.toBeInTheDocument();
  });

  it("leaves the form open and does not create the item if saveToCatalog fails for Nezaradené with a category filled in", async () => {
    const createItem = vi.fn();
    const saveToCatalog = vi.fn().mockResolvedValue(null);
    setup(
      { isInCatalog: () => false, saveToCatalog },
      {
        createItem,
        items: { item1: { listItemText: "Banán", listItemDone: false } },
      },
    );

    await userEvent.click(
      screen.getByRole("button", {
        name: "Pridať položku do kategórie Nezaradené",
      }),
    );
    await userEvent.type(screen.getAllByRole("textbox")[0], "Hruška");
    await userEvent.type(
      screen.getByPlaceholderText("Kategória pre katalóg (voliteľné)"),
      "Ovocie",
    );
    await userEvent.click(screen.getByText("Pridať"));

    expect(createItem).not.toHaveBeenCalled();
    expect(screen.getAllByRole("textbox")[0]).toBeInTheDocument();
  });
});

describe("ListDetailsPage add multiple items at once", () => {
  const LIST = {
    listName: "Nákup",
    ownerId: "user-1",
    listSlug: "nakup",
    members: ["user-1"],
  };

  function setup(catalogOverrides = {}, listsOverrides = {}) {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: LIST },
      items: {},
      findListBySlug: findListBySlugFor({ list1: LIST }),
      ...listsOverrides,
    });
    useCatalog.mockReturnValue({ ...baseCatalog, ...catalogOverrides });
    renderAt("/list-editor/user-1/nakup");
  }

  async function openAddForm() {
    await userEvent.click(screen.getByText("Pridať novú položku do zoznamu"));
  }

  it("does not create anything and opens the batch review modal for a 2+ line submission", async () => {
    const createItem = vi.fn();
    setup({}, { createItem });

    await openAddForm();
    await userEvent.type(screen.getByRole("textbox"), "Mlieko{enter}Chlieb");
    await userEvent.click(screen.getByText("Pridať"));

    expect(createItem).not.toHaveBeenCalled();
    expect(
      screen.getByText("Priradiť kategórie novým položkám"),
    ).toBeInTheDocument();
  });

  it("still routes a single-line submission through the existing single-item modal, not the batch one", async () => {
    setup();

    await openAddForm();
    await userEvent.type(screen.getByRole("textbox"), "Mlieko");
    await userEvent.click(screen.getByText("Pridať"));

    expect(screen.getByPlaceholderText("Kategória")).toBeInTheDocument();
    expect(
      screen.queryByText("Priradiť kategórie novým položkám"),
    ).not.toBeInTheDocument();
  });

  it("blocks the whole batch on a duplicate-of-existing-item line, naming it, and keeps the textarea intact", async () => {
    const createItem = vi.fn();
    setup(
      {},
      {
        createItem,
        items: { item1: { listItemText: "Chlieb", listItemDone: false } },
      },
    );

    await openAddForm();
    await userEvent.type(screen.getByRole("textbox"), "Mlieko{enter}Chlieb");
    await userEvent.click(screen.getByText("Pridať"));

    expect(createItem).not.toHaveBeenCalled();
    expect(
      screen.getByText('Chyba: Riadok "Chlieb" sa už v zozname nachádza.'),
    ).toBeInTheDocument();
    expect(screen.getByRole("textbox")).toHaveValue("Mlieko\nChlieb");
  });

  it("blocks the whole batch on a too-short line, naming it", async () => {
    const createItem = vi.fn();
    setup({}, { createItem });

    await openAddForm();
    await userEvent.type(screen.getByRole("textbox"), "Mlieko{enter}ab");
    await userEvent.click(screen.getByText("Pridať"));

    expect(createItem).not.toHaveBeenCalled();
    expect(
      screen.getByText('Chyba: Riadok "ab" je príliš krátky.'),
    ).toBeInTheDocument();
  });

  it("blocks the whole batch on a line duplicated within the pasted block itself", async () => {
    const createItem = vi.fn();
    setup({}, { createItem });

    await openAddForm();
    await userEvent.type(screen.getByRole("textbox"), "Mlieko{enter}Mlieko");
    await userEvent.click(screen.getByText("Pridať"));

    expect(createItem).not.toHaveBeenCalled();
    expect(
      screen.getByText(
        'Chyba: Riadok "Mlieko" je v zozname duplicitne viackrát.',
      ),
    ).toBeInTheDocument();
  });

  it("confirming the batch modal creates matched lines under their existing category and unmatched lines under the newly resolved one, saving the unmatched line to the catalog by id (not saveToCatalog)", async () => {
    const createItem = vi.fn();
    const saveToCatalog = vi.fn();
    const addItemToCategory = vi.fn().mockResolvedValue(true);
    const resolveCategoryId = vi.fn().mockResolvedValue("cat-new");
    const categories = [
      { id: "cat-1", name: "Mliečne", createdBy: "user-1", isSystem: false },
    ];
    setup(
      {
        categories,
        saveToCatalog,
        addItemToCategory,
        resolveCategoryId,
        findOwnCatalogItemByText: (text) =>
          text === "Mlieko"
            ? { id: "ci-1", text: "Mlieko", categoryId: "cat-1" }
            : null,
      },
      { createItem },
    );

    await openAddForm();
    await userEvent.type(screen.getByRole("textbox"), "Mlieko{enter}Jogurt");
    await userEvent.click(screen.getByText("Pridať"));
    await userEvent.type(screen.getByPlaceholderText("Kategória"), "Ovocie");
    await userEvent.click(screen.getByText("Pridať"));

    expect(resolveCategoryId).toHaveBeenCalledWith("Ovocie");
    expect(resolveCategoryId).toHaveBeenCalledTimes(1);
    expect(addItemToCategory).toHaveBeenCalledWith("cat-new", "Jogurt");
    expect(saveToCatalog).not.toHaveBeenCalled();
    expect(createItem).toHaveBeenCalledWith("Mlieko", "cat-1");
    expect(createItem).toHaveBeenCalledWith("Jogurt", "cat-new");
  });

  it("skipping the batch modal creates matched lines under their existing category and unmatched lines with no category, touching no catalog writes", async () => {
    const createItem = vi.fn();
    const saveToCatalog = vi.fn();
    const addItemToCategory = vi.fn();
    setup(
      {
        saveToCatalog,
        addItemToCategory,
        findOwnCatalogItemByText: (text) =>
          text === "Mlieko"
            ? { id: "ci-1", text: "Mlieko", categoryId: "cat-1" }
            : null,
      },
      { createItem },
    );

    await openAddForm();
    await userEvent.type(screen.getByRole("textbox"), "Mlieko{enter}Jogurt");
    await userEvent.click(screen.getByText("Pridať"));
    await userEvent.click(screen.getByText("Preskočiť"));

    expect(saveToCatalog).not.toHaveBeenCalled();
    expect(addItemToCategory).not.toHaveBeenCalled();
    expect(createItem).toHaveBeenCalledWith("Mlieko", "cat-1");
    expect(createItem).toHaveBeenCalledWith("Jogurt", undefined);
  });

  it("resolves the new category exactly once for a multi-line batch confirmed under a single new category name (not once per unmatched line)", async () => {
    const createItem = vi.fn();
    const addItemToCategory = vi.fn().mockResolvedValue(true);
    const resolveCategoryId = vi.fn().mockResolvedValue("cat-new");
    setup(
      {
        addItemToCategory,
        resolveCategoryId,
        findOwnCatalogItemByText: () => null,
      },
      { createItem },
    );

    await openAddForm();
    await userEvent.type(
      screen.getByRole("textbox"),
      "Jogurt{enter}Maslo{enter}Syr",
    );
    await userEvent.click(screen.getByText("Pridať"));
    await userEvent.type(screen.getByPlaceholderText("Kategória"), "Raňajky");
    await userEvent.click(screen.getByText("Pridať"));

    expect(resolveCategoryId).toHaveBeenCalledTimes(1);
    expect(resolveCategoryId).toHaveBeenCalledWith("Raňajky");
    expect(addItemToCategory).toHaveBeenCalledTimes(3);
    expect(addItemToCategory).toHaveBeenCalledWith("cat-new", "Jogurt");
    expect(addItemToCategory).toHaveBeenCalledWith("cat-new", "Maslo");
    expect(addItemToCategory).toHaveBeenCalledWith("cat-new", "Syr");
    expect(createItem).toHaveBeenCalledTimes(3);
  });

  it("does not resolve or create an orphan category when every line is matched and moveMatched is off, even if a new category name was typed", async () => {
    const createItem = vi.fn();
    const resolveCategoryId = vi.fn().mockResolvedValue("cat-new");
    const categories = [
      { id: "cat-1", name: "Mliečne", createdBy: "user-1", isSystem: false },
    ];
    setup(
      {
        categories,
        resolveCategoryId,
        findOwnCatalogItemByText: () => ({
          id: "ci-1",
          text: "Mlieko",
          categoryId: "cat-1",
        }),
      },
      { createItem },
    );

    await openAddForm();
    await userEvent.type(screen.getByRole("textbox"), "Mlieko{enter}Chlieb");
    await userEvent.click(screen.getByText("Pridať"));
    await userEvent.type(screen.getByPlaceholderText("Kategória"), "Raňajky");
    await userEvent.click(screen.getByText("Pridať"));

    expect(resolveCategoryId).not.toHaveBeenCalled();
    expect(createItem).toHaveBeenCalledWith("Mlieko", "cat-1");
    expect(createItem).toHaveBeenCalledWith("Chlieb", "cat-1");
  });

  it("moves a matched line's catalog entry and list item to the newly chosen category when the move toggle is checked", async () => {
    const createItem = vi.fn();
    const moveCatalogItemToCategory = vi.fn();
    const resolveCategoryId = vi.fn().mockResolvedValue("cat-new");
    const categories = [
      { id: "cat-1", name: "Mliečne", createdBy: "user-1", isSystem: false },
    ];
    setup(
      {
        categories,
        resolveCategoryId,
        moveCatalogItemToCategory,
        findOwnCatalogItemByText: () => ({
          id: "ci-1",
          text: "Mlieko",
          categoryId: "cat-1",
        }),
      },
      { createItem },
    );

    await openAddForm();
    await userEvent.type(screen.getByRole("textbox"), "Mlieko{enter}Chlieb");
    await userEvent.click(screen.getByText("Pridať"));
    await userEvent.type(screen.getByPlaceholderText("Kategória"), "Raňajky");
    await userEvent.click(
      screen.getByRole("checkbox", {
        name: "Presunúť už katalogizované položky do tejto kategórie",
      }),
    );
    await userEvent.click(screen.getByText("Pridať"));

    expect(moveCatalogItemToCategory).toHaveBeenCalledWith("ci-1", "cat-new");
    expect(createItem).toHaveBeenCalledWith("Mlieko", "cat-new");
    expect(createItem).toHaveBeenCalledWith("Chlieb", "cat-new");
  });

  it("loops createItem once per line, with the preset category's id, when adding a multi-line batch directly into a category", async () => {
    const createItem = vi.fn();
    const categories = [
      { id: "cat-1", name: "Mliečne", createdBy: "user-1", isSystem: false },
    ];
    setup(
      { isInCatalog: () => true, categories },
      {
        createItem,
        items: {
          item1: {
            listItemText: "Existujúca",
            listItemDone: false,
            categoryId: "cat-1",
          },
        },
      },
    );

    await userEvent.click(
      screen.getByRole("button", {
        name: "Pridať položku do kategórie Mliečne",
      }),
    );
    await userEvent.type(screen.getByRole("textbox"), "Maslo{enter}Jogurt");
    await userEvent.click(screen.getByText("Pridať"));

    expect(createItem).toHaveBeenCalledTimes(2);
    expect(createItem).toHaveBeenCalledWith("Maslo", "cat-1");
    expect(createItem).toHaveBeenCalledWith("Jogurt", "cat-1");
    expect(
      screen.queryByText("Priradiť kategórie novým položkám"),
    ).not.toBeInTheDocument();
  });

  it("saves only the not-yet-catalogued lines to the catalog on the preset-category batch path, resolving the category once via addItemToCategory (not saveToCatalog)", async () => {
    const createItem = vi.fn();
    const saveToCatalog = vi.fn();
    const addItemToCategory = vi.fn().mockResolvedValue(true);
    const resolveOwnCategoryId = vi.fn().mockResolvedValue("cat-1");
    const categories = [
      { id: "cat-1", name: "Mliečne", createdBy: "user-1", isSystem: false },
    ];
    setup(
      {
        isInCatalog: (text) => text === "Maslo",
        saveToCatalog,
        addItemToCategory,
        resolveOwnCategoryId,
        categories,
      },
      {
        createItem,
        items: {
          item1: {
            listItemText: "Existujúca",
            listItemDone: false,
            categoryId: "cat-1",
          },
        },
      },
    );

    await userEvent.click(
      screen.getByRole("button", {
        name: "Pridať položku do kategórie Mliečne",
      }),
    );
    await userEvent.type(screen.getByRole("textbox"), "Maslo{enter}Jogurt");
    await userEvent.click(screen.getByText("Pridať"));

    expect(saveToCatalog).not.toHaveBeenCalled();
    expect(resolveOwnCategoryId).toHaveBeenCalledTimes(1);
    expect(resolveOwnCategoryId).toHaveBeenCalledWith("Mliečne");
    expect(addItemToCategory).toHaveBeenCalledTimes(1);
    expect(addItemToCategory).toHaveBeenCalledWith("cat-1", "Jogurt");
    expect(createItem).toHaveBeenCalledWith("Maslo", "cat-1");
    expect(createItem).toHaveBeenCalledWith("Jogurt", "cat-1");
  });

  it("keeps an already-catalogued line under its preset system category, only moving not-yet-catalogued lines to the resolved personal category (regression: issue #192 review finding 1 fix-round breakage)", async () => {
    const createItem = vi.fn();
    const addItemToCategory = vi.fn().mockResolvedValue(true);
    const resolveOwnCategoryId = vi.fn().mockResolvedValue("cat-personal");
    const categories = [{ id: "sys-1", name: "Ovocie", isSystem: true }];
    setup(
      {
        isInCatalog: (text) => text === "Jablko",
        addItemToCategory,
        resolveOwnCategoryId,
        categories,
      },
      {
        createItem,
        items: {
          item1: {
            listItemText: "Existujúca",
            listItemDone: false,
            categoryId: "sys-1",
          },
        },
      },
    );

    await userEvent.click(
      screen.getByRole("button", {
        name: "Pridať položku do kategórie Ovocie",
      }),
    );
    await userEvent.type(screen.getByRole("textbox"), "Jablko{enter}Hruška");
    await userEvent.click(screen.getByText("Pridať"));

    expect(resolveOwnCategoryId).toHaveBeenCalledTimes(1);
    expect(resolveOwnCategoryId).toHaveBeenCalledWith("Ovocie");
    expect(addItemToCategory).toHaveBeenCalledTimes(1);
    expect(addItemToCategory).toHaveBeenCalledWith("cat-personal", "Hruška");
    // Already-catalogued "Jablko" keeps the preset system category id...
    expect(createItem).toHaveBeenCalledWith("Jablko", "sys-1");
    // ...while not-yet-catalogued "Hruška" moves to the resolved personal one.
    expect(createItem).toHaveBeenCalledWith("Hruška", "cat-personal");
  });
});

describe("ListDetailsPage catalog prompt on mark-done and delete", () => {
  const LIST = {
    listName: "Nákup",
    ownerId: "user-1",
    listSlug: "nakup",
    members: ["user-1"],
  };

  function setup(item, catalogOverrides = {}, listsOverrides = {}) {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: LIST },
      items: { item1: { createdBy: "user-1", ...item } },
      findListBySlug: findListBySlugFor({ list1: LIST }),
      ...listsOverrides,
    });
    useCatalog.mockReturnValue({ ...baseCatalog, ...catalogOverrides });
    renderAt("/list-editor/user-1/nakup");
  }

  async function clickMarkDone() {
    await userEvent.click(
      screen.getByRole("checkbox", { name: "mark list item as done" }),
    );
  }

  async function deleteItem() {
    await userEvent.click(
      screen.getByRole("button", { name: "delete list item" }),
    );
    await userEvent.click(screen.getByText("Zmazať", { exact: true }));
  }

  it("marking an uncategorized, not-catalogued item done opens the catalog prompt", async () => {
    setup(
      { listItemText: "Jogurt", listItemDone: false, categoryId: undefined },
      { isInCatalog: () => false },
    );

    await clickMarkDone();

    expect(screen.getByPlaceholderText("Kategória")).toBeInTheDocument();
  });

  it("confirming the mark-done prompt saves to the catalog and sets the item's categoryId (no createItem)", async () => {
    const createItem = vi.fn();
    const updateItem = vi.fn();
    const saveToCatalog = vi.fn().mockResolvedValue("cat-new");
    const resolveCategoryId = vi.fn().mockResolvedValue("cat-new");
    setup(
      { listItemText: "Jogurt", listItemDone: false, categoryId: undefined },
      { isInCatalog: () => false, saveToCatalog, resolveCategoryId },
      { createItem, updateItem },
    );

    await clickMarkDone();
    await userEvent.type(screen.getByPlaceholderText("Kategória"), "Mliečne");
    await userEvent.click(screen.getByText("Uložiť"));
    await userEvent.click(screen.getByText("Uložiť"));

    expect(saveToCatalog).toHaveBeenCalledWith("Jogurt", "Mliečne");
    expect(updateItem).toHaveBeenCalledWith("item1", { categoryId: "cat-new" });
    expect(createItem).not.toHaveBeenCalled();
  });

  it("confirming the mark-done prompt for a shared list member who neither owns the list nor created the item saves to the catalog without calling updateItem (issue #197: firestore.rules reject categoryId writes from non-owner, non-creator members)", async () => {
    const SHARED_LIST = {
      listName: "Nákup",
      ownerId: "user-1",
      listSlug: "nakup",
      members: ["user-1", "user-2"],
    };
    const updateItem = vi.fn();
    const saveToCatalog = vi.fn().mockResolvedValue("cat-new");
    const resolveCategoryId = vi.fn().mockResolvedValue("cat-new");
    useAuth.mockReturnValue({
      user: { uid: "user-2", email: "bob@example.com" },
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: SHARED_LIST },
      items: {
        item1: {
          createdBy: "user-1",
          listItemText: "Jogurt",
          listItemDone: false,
          categoryId: undefined,
        },
      },
      findListBySlug: findListBySlugFor({ list1: SHARED_LIST }),
      updateItem,
    });
    useCatalog.mockReturnValue({
      ...baseCatalog,
      isInCatalog: () => false,
      saveToCatalog,
      resolveCategoryId,
    });
    renderAt("/list-editor/user-1/nakup");

    await clickMarkDone();
    await userEvent.type(screen.getByPlaceholderText("Kategória"), "Mliečne");
    await userEvent.click(screen.getByText("Uložiť"));
    await userEvent.click(screen.getByText("Uložiť"));

    expect(saveToCatalog).toHaveBeenCalledWith("Jogurt", "Mliečne");
    expect(updateItem).not.toHaveBeenCalled();
    // The prompt must actually close, not get stuck re-showing itself.
    expect(screen.queryByPlaceholderText("Kategória")).not.toBeInTheDocument();
  });

  it("skipping the mark-done prompt does not touch the catalog or the item's categoryId", async () => {
    const updateItem = vi.fn();
    const saveToCatalog = vi.fn();
    setup(
      { listItemText: "Jogurt", listItemDone: false, categoryId: undefined },
      { isInCatalog: () => false, saveToCatalog },
      { updateItem },
    );

    await clickMarkDone();
    await userEvent.click(screen.getByText("Preskočiť"));

    expect(saveToCatalog).not.toHaveBeenCalled();
    expect(updateItem).not.toHaveBeenCalled();
  });

  it("marking an already-categorized item done does not open the catalog prompt", async () => {
    setup(
      { listItemText: "Jogurt", listItemDone: false, categoryId: "cat-1" },
      {
        isInCatalog: () => false,
        findOwnCatalogItemByText: () => ({
          id: "ci-1",
          text: "Jogurt",
          categoryId: "cat-1",
        }),
      },
    );

    await clickMarkDone();

    expect(screen.queryByPlaceholderText("Kategória")).not.toBeInTheDocument();
  });

  it("marking an uncategorized item done still opens the catalog prompt even if its text is already catalogued under some category, since there's no categoryId to match against", async () => {
    setup(
      { listItemText: "Jogurt", listItemDone: false, categoryId: undefined },
      {
        isInCatalog: () => true,
        findOwnCatalogItemByText: () => ({
          id: "ci-1",
          text: "Jogurt",
          categoryId: "cat-9",
        }),
      },
    );

    await clickMarkDone();

    expect(screen.getByPlaceholderText("Kategória")).toBeInTheDocument();
  });

  it("marking a done item undone never opens the catalog prompt", async () => {
    setup(
      { listItemText: "Jogurt", listItemDone: true, categoryId: undefined },
      { isInCatalog: () => false },
    );

    await clickMarkDone();

    expect(screen.queryByPlaceholderText("Kategória")).not.toBeInTheDocument();
  });

  it("deleting an uncategorized, not-catalogued item opens the catalog prompt", async () => {
    setup(
      { listItemText: "Jogurt", listItemDone: false, categoryId: undefined },
      { isInCatalog: () => false },
    );

    await deleteItem();

    expect(screen.getByPlaceholderText("Kategória")).toBeInTheDocument();
  });

  it("confirming the delete prompt only saves to the catalog (no createItem, no updateItem)", async () => {
    const createItem = vi.fn();
    const updateItem = vi.fn();
    const saveToCatalog = vi.fn().mockResolvedValue("cat-new");
    const resolveCategoryId = vi.fn().mockResolvedValue("cat-new");
    setup(
      { listItemText: "Jogurt", listItemDone: false, categoryId: undefined },
      { isInCatalog: () => false, saveToCatalog, resolveCategoryId },
      { createItem, updateItem },
    );

    await deleteItem();
    await userEvent.type(screen.getByPlaceholderText("Kategória"), "Mliečne");
    await userEvent.click(screen.getByText("Uložiť"));

    expect(saveToCatalog).toHaveBeenCalledWith("Jogurt", "Mliečne");
    expect(createItem).not.toHaveBeenCalled();
    expect(updateItem).not.toHaveBeenCalled();
  });

  it("deleting an already-categorized item does not open the catalog prompt", async () => {
    setup(
      { listItemText: "Jogurt", listItemDone: false, categoryId: "cat-1" },
      {
        isInCatalog: () => false,
        findOwnCatalogItemByText: () => ({
          id: "ci-1",
          text: "Jogurt",
          categoryId: "cat-1",
        }),
      },
    );

    await deleteItem();

    expect(screen.queryByPlaceholderText("Kategória")).not.toBeInTheDocument();
  });
});

describe("ListDetailsPage clear done items", () => {
  const LIST = {
    listName: "Nákup",
    ownerId: "user-1",
    listSlug: "nakup",
    members: ["user-1"],
  };

  function setup(items, deleteItemImpl, catalogOverrides = {}) {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: LIST },
      items,
      findListBySlug: findListBySlugFor({ list1: LIST }),
      deleteItem: deleteItemImpl,
    });
    useCatalog.mockReturnValue({ ...baseCatalog, ...catalogOverrides });
    renderAt("/list-editor/user-1/nakup");
  }

  async function clearDone() {
    await userEvent.click(
      screen.getByRole("button", { name: "Vymazať dokončené položky" }),
    );
    await userEvent.click(screen.getByText("Zmazať", { exact: true }));
  }

  it("calls deleteItem once per deletable done item via Promise.allSettled", async () => {
    const deleteItem = vi.fn().mockResolvedValue(undefined);
    setup(
      {
        item1: {
          listItemText: "Mlieko",
          listItemDone: true,
          createdBy: "user-1",
        },
        item2: {
          listItemText: "Chlieb",
          listItemDone: true,
          createdBy: "user-1",
        },
      },
      deleteItem,
    );

    await clearDone();

    expect(deleteItem).toHaveBeenCalledTimes(2);
    expect(deleteItem).toHaveBeenCalledWith("item1");
    expect(deleteItem).toHaveBeenCalledWith("item2");
  });

  it("sets the partial-failure error with the succeeded/total counts when some deletes fail", async () => {
    const deleteItem = vi.fn((id) =>
      id === "item2" ? Promise.reject(new Error("nope")) : Promise.resolve(),
    );
    setup(
      {
        item1: {
          listItemText: "Mlieko",
          listItemDone: true,
          createdBy: "user-1",
        },
        item2: {
          listItemText: "Chlieb",
          listItemDone: true,
          createdBy: "user-1",
        },
      },
      deleteItem,
    );

    await clearDone();

    expect(
      await screen.findByText(
        "Chyba: 1 z 2 položiek vymazaných, zvyšné zlyhali.",
      ),
    ).toBeInTheDocument();
  });

  it("does not open the catalog-save prompt for any deleted item, regardless of catalog status", async () => {
    const deleteItem = vi.fn().mockResolvedValue(undefined);
    setup(
      {
        item1: {
          listItemText: "Mlieko",
          listItemDone: true,
          createdBy: "user-1",
          categoryId: undefined,
        },
      },
      deleteItem,
      { isInCatalog: () => false },
    );

    await clearDone();

    expect(screen.queryByPlaceholderText("Kategória")).not.toBeInTheDocument();
    expect(screen.queryByText(/do katalógu\?/)).not.toBeInTheDocument();
  });

  it("shows the uncatalogued-items warning naming the item when a done item being cleared isn't catalogued yet", async () => {
    const deleteItem = vi.fn().mockResolvedValue(undefined);
    setup(
      {
        item1: {
          listItemText: "Mlieko",
          listItemDone: true,
          createdBy: "user-1",
          categoryId: "cat-1",
        },
      },
      deleteItem,
      { findOwnCatalogItemByText: () => null },
    );

    await userEvent.click(
      screen.getByRole("button", { name: "Vymazať dokončené položky" }),
    );

    expect(
      screen.getByText(
        /Položky, ktoré ešte nie sú vo vašom katalógu: Mlieko\./,
      ),
    ).toBeInTheDocument();
  });

  it("names only the uncatalogued items in the warning, not the already-catalogued ones", async () => {
    const deleteItem = vi.fn().mockResolvedValue(undefined);
    setup(
      {
        item1: {
          listItemText: "Mlieko",
          listItemDone: true,
          createdBy: "user-1",
          categoryId: "cat-1",
        },
        item2: {
          listItemText: "Chlieb",
          listItemDone: true,
          createdBy: "user-1",
          categoryId: "cat-1",
        },
      },
      deleteItem,
      {
        findOwnCatalogItemByText: (text) =>
          text === "Chlieb"
            ? { id: "ci-1", text: "Chlieb", categoryId: "cat-1" }
            : null,
      },
    );

    await userEvent.click(
      screen.getByRole("button", { name: "Vymazať dokončené položky" }),
    );

    expect(
      screen.getByText(
        /Položky, ktoré ešte nie sú vo vašom katalógu: Mlieko\./,
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Chlieb, Mlieko/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Mlieko, Chlieb/)).not.toBeInTheDocument();
  });

  it("hides the uncatalogued-items warning when every done item being cleared is already catalogued", async () => {
    const deleteItem = vi.fn().mockResolvedValue(undefined);
    setup(
      {
        item1: {
          listItemText: "Mlieko",
          listItemDone: true,
          createdBy: "user-1",
          categoryId: "cat-1",
        },
      },
      deleteItem,
      {
        findOwnCatalogItemByText: () => ({
          id: "ci-1",
          text: "Mlieko",
          categoryId: "cat-1",
        }),
      },
    );

    await userEvent.click(
      screen.getByRole("button", { name: "Vymazať dokončené položky" }),
    );

    expect(
      screen.queryByText(/nie sú vo vašom katalógu/),
    ).not.toBeInTheDocument();
  });

  it("clears a stale partial-failure banner once a later clear-done fully succeeds", async () => {
    let failItem2 = true;
    const deleteItem = vi.fn((id) => {
      if (id === "item2" && failItem2) {
        return Promise.reject(new Error("nope"));
      }
      return Promise.resolve();
    });
    setup(
      {
        item1: {
          listItemText: "Mlieko",
          listItemDone: true,
          createdBy: "user-1",
        },
        item2: {
          listItemText: "Chlieb",
          listItemDone: true,
          createdBy: "user-1",
        },
      },
      deleteItem,
    );

    await clearDone();

    expect(
      await screen.findByText(
        "Chyba: 1 z 2 položiek vymazaných, zvyšné zlyhali.",
      ),
    ).toBeInTheDocument();

    failItem2 = false;
    await clearDone();

    expect(
      screen.queryByText("Chyba: 1 z 2 položiek vymazaných, zvyšné zlyhali."),
    ).not.toBeInTheDocument();
  });
});

describe("ListDetailsPage item reassignment", () => {
  const LIST = {
    listName: "Nákup",
    ownerId: "user-1",
    listSlug: "nakup",
    members: ["user-1"],
  };

  function setup(catalogOverrides = {}, listsOverrides = {}) {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: LIST },
      items: {
        item1: {
          listItemText: "Mlieko",
          listItemDone: false,
          createdBy: "user-1",
        },
      },
      findListBySlug: findListBySlugFor({ list1: LIST }),
      ...listsOverrides,
    });
    useCatalog.mockReturnValue({ ...baseCatalog, ...catalogOverrides });
    renderAt("/list-editor/user-1/nakup");
  }

  async function triggerReassign(categoryName) {
    await userEvent.click(screen.getByText("Mlieko"));
    await userEvent.click(
      screen.getByRole("button", {
        name: "presunúť položku do inej kategórie",
      }),
    );
    const moveGroup = screen.getByRole("group", {
      name: "Presunúť do kategórie",
    });
    await userEvent.type(
      within(moveGroup).getByPlaceholderText("Kategória"),
      categoryName,
    );
    await userEvent.click(within(moveGroup).getByText("Uložiť"));
  }

  it("keeps the item edit dialog visible alongside the reassign-category form, in the same dialog", async () => {
    setup();

    await userEvent.click(screen.getByText("Mlieko"));
    await userEvent.click(
      screen.getByRole("button", {
        name: "presunúť položku do inej kategórie",
      }),
    );

    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(screen.getByText("Upraviť položku")).toBeInTheDocument();
    expect(screen.getByText("Presunúť do kategórie")).toBeInTheDocument();
  });

  it("does not call updateItem (or touch the catalog) when the category name cannot be resolved", async () => {
    const updateItem = vi.fn();
    const moveCatalogItemToCategory = vi.fn();
    const resolveOwnCategoryId = vi.fn().mockResolvedValue(null);
    setup({ resolveOwnCategoryId, moveCatalogItemToCategory }, { updateItem });

    await triggerReassign("Mliečne");

    expect(resolveOwnCategoryId).toHaveBeenCalledWith("Mliečne");
    expect(updateItem).not.toHaveBeenCalled();
    expect(moveCatalogItemToCategory).not.toHaveBeenCalled();
    // the reassign dialog stays open on failure - its category input is
    // still present, stacked on top of the item edit dialog.
    expect(screen.getByPlaceholderText("Kategória")).toBeInTheDocument();
  });

  it("calls updateItem with the resolved categoryId on success", async () => {
    const updateItem = vi.fn();
    const resolveOwnCategoryId = vi.fn().mockResolvedValue("cat-1");
    setup(
      {
        resolveOwnCategoryId,
        findOwnCatalogItemByText: () => null,
        categories: [{ id: "cat-1", name: "Mliečne" }],
        categorySuggestionNames: ["Mliečne"],
      },
      { updateItem },
    );

    await triggerReassign("Mliečne");

    expect(updateItem).toHaveBeenCalledWith("item1", { categoryId: "cat-1" });
    expect(
      screen.getByText("Mliečne", { selector: "span" }),
    ).toBeInTheDocument();
  });

  it("also moves the matching own catalog item to the resolved category, when one exists", async () => {
    const updateItem = vi.fn();
    const moveCatalogItemToCategory = vi.fn();
    const resolveOwnCategoryId = vi.fn().mockResolvedValue("cat-1");
    const findOwnCatalogItemByText = vi.fn(() => ({
      id: "ci-1",
      text: "Mlieko",
    }));
    setup(
      {
        resolveOwnCategoryId,
        findOwnCatalogItemByText,
        moveCatalogItemToCategory,
      },
      { updateItem },
    );

    await triggerReassign("Mliečne");

    expect(findOwnCatalogItemByText).toHaveBeenCalledWith("Mlieko");
    expect(moveCatalogItemToCategory).toHaveBeenCalledWith("ci-1", "cat-1");
  });

  it("skips the catalog sync (but still succeeds and closes the form) when there's no matching own catalog item", async () => {
    const updateItem = vi.fn();
    const moveCatalogItemToCategory = vi.fn();
    const resolveOwnCategoryId = vi.fn().mockResolvedValue("cat-1");
    const findOwnCatalogItemByText = vi.fn(() => null);
    setup(
      {
        resolveOwnCategoryId,
        findOwnCatalogItemByText,
        moveCatalogItemToCategory,
      },
      { updateItem },
    );

    await triggerReassign("Mliečne");

    expect(updateItem).toHaveBeenCalledWith("item1", { categoryId: "cat-1" });
    expect(moveCatalogItemToCategory).not.toHaveBeenCalled();
    // reassign dialog closed on success: back to just the item edit dialog,
    // whose reassign trigger button was there the whole time.
    expect(
      screen.getByRole("button", {
        name: "presunúť položku do inej kategórie",
      }),
    ).toBeInTheDocument();
    expect(screen.queryByPlaceholderText("Kategória")).not.toBeInTheDocument();
  });
});

describe("ListDetailsPage notes modal", () => {
  const LIST = {
    listName: "Nákup",
    ownerId: "user-1",
    listSlug: "nakup",
    members: ["user-1"],
  };

  it("opens notes for the clicked item's discussion icon", async () => {
    const openNotes = vi.fn();
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: LIST },
      items: { item1: { listItemText: "Mlieko", listItemDone: false } },
      findListBySlug: findListBySlugFor({ list1: LIST }),
      openNotes,
    });
    useCatalog.mockReturnValue(baseCatalog);
    useNavigate.mockReturnValue(vi.fn());

    renderAt("/list-editor/user-1/nakup");

    await userEvent.click(
      screen.getByRole("button", { name: "diskusia k položke" }),
    );

    expect(openNotes).toHaveBeenCalledWith("item1");
  });

  it("renders NotesModal with the open item's text when openNotesItemId is set, and closes it via closeNotes", async () => {
    const closeNotes = vi.fn();
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: LIST },
      items: { item1: { listItemText: "Mlieko", listItemDone: false } },
      findListBySlug: findListBySlugFor({ list1: LIST }),
      openNotesItemId: "item1",
      notes: {},
      closeNotes,
    });
    useCatalog.mockReturnValue(baseCatalog);
    useNavigate.mockReturnValue(vi.fn());

    renderAt("/list-editor/user-1/nakup");

    expect(screen.getByText("Diskusia: Mlieko")).toBeInTheDocument();

    await userEvent.click(screen.getByText("Zatvoriť"));

    expect(closeNotes).toHaveBeenCalled();
  });

  it("calls markNotesUnreadAndClose when the notes modal's mark-as-unread button is clicked", async () => {
    const markNotesUnreadAndClose = vi.fn();
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: LIST },
      items: { item1: { listItemText: "Mlieko", listItemDone: false } },
      findListBySlug: findListBySlugFor({ list1: LIST }),
      openNotesItemId: "item1",
      notes: {},
      markNotesUnreadAndClose,
    });
    useCatalog.mockReturnValue(baseCatalog);
    useNavigate.mockReturnValue(vi.fn());

    renderAt("/list-editor/user-1/nakup");

    await userEvent.click(screen.getByText("označiť ako neprečítané"));

    expect(markNotesUnreadAndClose).toHaveBeenCalledTimes(1);
  });

  it("does not render NotesModal when openNotesItemId is null", () => {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: LIST },
      items: { item1: { listItemText: "Mlieko", listItemDone: false } },
      findListBySlug: findListBySlugFor({ list1: LIST }),
    });
    useCatalog.mockReturnValue(baseCatalog);
    useNavigate.mockReturnValue(vi.fn());

    renderAt("/list-editor/user-1/nakup");

    expect(screen.queryByText(/^Diskusia:/)).not.toBeInTheDocument();
  });
});

describe("ListDetailsPage openNotes query param", () => {
  const LIST = {
    listName: "Nákup",
    ownerId: "user-1",
    listSlug: "nakup",
    members: ["user-1"],
  };

  it("opens the item's notes when items are loaded and openNotes is set, then strips the param from the URL", async () => {
    const openNotes = vi.fn();
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: LIST },
      items: { item1: { listItemText: "Mlieko", listItemDone: false } },
      itemsListId: "list1",
      findListBySlug: findListBySlugFor({ list1: LIST }),
      openNotes,
    });
    useCatalog.mockReturnValue(baseCatalog);
    useNavigate.mockReturnValue(vi.fn());

    renderAt("/list-editor/user-1/nakup?openNotes=item1");

    expect(openNotes).toHaveBeenCalledTimes(1);
    expect(openNotes).toHaveBeenCalledWith("item1");
  });

  it("does not call openNotes when the target item id is not in items", async () => {
    const openNotes = vi.fn();
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: LIST },
      items: { item1: { listItemText: "Mlieko", listItemDone: false } },
      itemsListId: "list1",
      findListBySlug: findListBySlugFor({ list1: LIST }),
      openNotes,
    });
    useCatalog.mockReturnValue(baseCatalog);
    useNavigate.mockReturnValue(vi.fn());

    renderAt("/list-editor/user-1/nakup?openNotes=nonexistent-item");

    expect(openNotes).not.toHaveBeenCalled();
  });

  it("does not call openNotes before items have loaded", () => {
    const openNotes = vi.fn();
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: LIST },
      items: null,
      findListBySlug: findListBySlugFor({ list1: LIST }),
      openNotes,
    });
    useCatalog.mockReturnValue(baseCatalog);
    useNavigate.mockReturnValue(vi.fn());

    renderAt("/list-editor/user-1/nakup?openNotes=item1");

    expect(openNotes).not.toHaveBeenCalled();
  });

  it("does not call openNotes and does not strip the param when items belong to a different (stale) list, then calls openNotes once the correct items arrive", async () => {
    const openNotes = vi.fn();
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    // Simulates the cross-list navigation race: ListsContext's `items` still
    // holds the previously-selected list's snapshot (`itemsListId: "otherList"`)
    // for one or more renders after the URL has already switched to `list1`.
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: LIST },
      items: {
        itemFromOtherList: { listItemText: "Chlieb", listItemDone: false },
      },
      itemsListId: "otherList",
      findListBySlug: findListBySlugFor({ list1: LIST }),
      openNotes,
    });
    useCatalog.mockReturnValue(baseCatalog);
    useNavigate.mockReturnValue(vi.fn());

    const { rerender } = renderAtWithSearchDisplay(
      "/list-editor/user-1/nakup?openNotes=item1",
    );

    expect(openNotes).not.toHaveBeenCalled();
    // Critical: the param must survive so a later render with the right
    // items can still succeed.
    expect(screen.getByTestId("url-search")).toHaveTextContent(
      "openNotes=item1",
    );

    // The correct list's items now arrive (itemsListId catches up to list1).
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: LIST },
      items: { item1: { listItemText: "Mlieko", listItemDone: false } },
      itemsListId: "list1",
      findListBySlug: findListBySlugFor({ list1: LIST }),
      openNotes,
    });

    rerender(
      <MemoryRouter
        initialEntries={["/list-editor/user-1/nakup?openNotes=item1"]}
      >
        <ThemeProvider theme={theme}>
          <Routes>
            <Route
              path="/list-editor/:userId/:listSlug"
              element={
                <>
                  <ListDetailsPage />
                  <LocationSearchDisplay />
                </>
              }
            />
          </Routes>
        </ThemeProvider>
      </MemoryRouter>,
    );

    expect(openNotes).toHaveBeenCalledTimes(1);
    expect(openNotes).toHaveBeenCalledWith("item1");
    expect(screen.getByTestId("url-search")).toHaveTextContent("");
  });
});

describe("ListDetailsPage move/copy item to another list", () => {
  const LIST = {
    listName: "Nákup",
    ownerId: "user-1",
    listSlug: "nakup",
    members: ["user-1"],
  };
  const OTHER_LIST = {
    listName: "Darčeky",
    ownerId: "user-1",
    listSlug: "darceky",
    members: ["user-1"],
  };

  it("does not show the move-to-list button while adding a brand-new item", async () => {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: LIST, list2: OTHER_LIST },
      items: {},
      findListBySlug: findListBySlugFor({ list1: LIST, list2: OTHER_LIST }),
    });
    useCatalog.mockReturnValue(baseCatalog);
    useNavigate.mockReturnValue(vi.fn());

    renderAt("/list-editor/user-1/nakup");

    await userEvent.click(
      screen.getByRole("button", { name: "Pridať novú položku do zoznamu" }),
    );

    expect(
      screen.queryByRole("button", {
        name: "Kopírovať alebo presunúť do iného zoznamu",
      }),
    ).not.toBeInTheDocument();
  });

  it("clicking the move-to-list button swaps in the picker and closes the category form if open", async () => {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: LIST, list2: OTHER_LIST },
      items: {
        item1: {
          listItemText: "Mlieko",
          listItemDone: false,
          createdBy: "user-1",
        },
      },
      findListBySlug: findListBySlugFor({ list1: LIST, list2: OTHER_LIST }),
    });
    useCatalog.mockReturnValue(baseCatalog);
    useNavigate.mockReturnValue(vi.fn());

    renderAt("/list-editor/user-1/nakup");

    await userEvent.click(screen.getByText("Mlieko"));
    await userEvent.click(
      screen.getByRole("button", {
        name: "presunúť položku do inej kategórie",
      }),
    );
    expect(
      screen.getByRole("group", { name: "Presunúť do kategórie" }),
    ).toBeInTheDocument();

    await userEvent.click(
      screen.getByRole("button", {
        name: "Kopírovať alebo presunúť do iného zoznamu",
      }),
    );

    expect(
      screen.queryByRole("group", { name: "Presunúť do kategórie" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("group", {
        name: "Kopírovať alebo presunúť do zoznamu",
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Darčeky" })).toBeInTheDocument();
  });

  it("resolves categoryId via resolveOwnCategoryId when the item has one, and copies", async () => {
    const resolveOwnCategoryId = vi.fn().mockResolvedValue("cat-resolved");
    const copyItemToList = vi.fn().mockResolvedValue(undefined);
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: LIST, list2: OTHER_LIST },
      items: {
        item1: {
          listItemText: "Mlieko",
          listItemDone: false,
          createdBy: "user-1",
          categoryId: "cat-1",
        },
      },
      copyItemToList,
      findListBySlug: findListBySlugFor({ list1: LIST, list2: OTHER_LIST }),
    });
    useCatalog.mockReturnValue({
      ...baseCatalog,
      categories: [
        { id: "cat-1", name: "Mliečne", createdBy: "user-1", isSystem: false },
      ],
      resolveOwnCategoryId,
    });
    useNavigate.mockReturnValue(vi.fn());

    renderAt("/list-editor/user-1/nakup");

    await userEvent.click(screen.getByText("Mlieko"));
    await userEvent.click(
      screen.getByRole("button", {
        name: "Kopírovať alebo presunúť do iného zoznamu",
      }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Darčeky" }));
    await userEvent.click(screen.getByText("Kopírovať"));

    expect(resolveOwnCategoryId).toHaveBeenCalledWith("Mliečne");
    expect(copyItemToList).toHaveBeenCalledWith(
      "item1",
      "list2",
      "cat-resolved",
    );
  });

  it("passes undefined categoryId when the item has none", async () => {
    const resolveOwnCategoryId = vi.fn().mockResolvedValue("cat-resolved");
    const moveItemToList = vi.fn().mockResolvedValue(undefined);
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: LIST, list2: OTHER_LIST },
      items: {
        item1: {
          listItemText: "Mlieko",
          listItemDone: false,
          createdBy: "user-1",
        },
      },
      moveItemToList,
      findListBySlug: findListBySlugFor({ list1: LIST, list2: OTHER_LIST }),
    });
    useCatalog.mockReturnValue({ ...baseCatalog, resolveOwnCategoryId });
    useNavigate.mockReturnValue(vi.fn());

    renderAt("/list-editor/user-1/nakup");

    await userEvent.click(screen.getByText("Mlieko"));
    await userEvent.click(
      screen.getByRole("button", {
        name: "Kopírovať alebo presunúť do iného zoznamu",
      }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Darčeky" }));
    await userEvent.click(screen.getByText("Presunúť"));

    expect(resolveOwnCategoryId).not.toHaveBeenCalled();
    expect(moveItemToList).toHaveBeenCalledWith("item1", "list2", undefined);
  });

  it("closing the modal after a successful move/copy resets the move-to-list picker too", async () => {
    const copyItemToList = vi.fn().mockResolvedValue(undefined);
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: LIST, list2: OTHER_LIST },
      items: {
        item1: {
          listItemText: "Mlieko",
          listItemDone: false,
          createdBy: "user-1",
        },
      },
      copyItemToList,
      findListBySlug: findListBySlugFor({ list1: LIST, list2: OTHER_LIST }),
    });
    useCatalog.mockReturnValue(baseCatalog);
    useNavigate.mockReturnValue(vi.fn());

    renderAt("/list-editor/user-1/nakup");

    await userEvent.click(screen.getByText("Mlieko"));
    await userEvent.click(
      screen.getByRole("button", {
        name: "Kopírovať alebo presunúť do iného zoznamu",
      }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Darčeky" }));
    await userEvent.click(screen.getByText("Kopírovať"));
    await userEvent.click(screen.getByText("Zatvoriť"));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("ListDetailsPage non-owner item edit lock (issue #233)", () => {
  const SHARED_LIST = {
    listName: "Nákup",
    ownerId: "user-1",
    listSlug: "nakup",
    members: ["user-1", "user-2"],
  };
  const OTHER_LIST = {
    listName: "Darčeky",
    ownerId: "user-1",
    listSlug: "darceky",
    members: ["user-1"],
  };

  function setupAsNonOwnerNonCreator(overrides = {}) {
    // Reset explicitly - an earlier test in this file may have left
    // fetchNicknames resolving to a value that would otherwise leak into
    // this suite's "Darčeky" list-picker button label.
    fetchNicknames.mockResolvedValue({});
    useAuth.mockReturnValue({
      user: { uid: "user-2", email: "bob@example.com" },
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: SHARED_LIST, list2: OTHER_LIST },
      items: {
        item1: {
          listItemText: "Chlieb",
          listItemDone: false,
          createdBy: "user-1",
          categoryId: "cat-1",
        },
      },
      findListBySlug: findListBySlugFor({
        list1: SHARED_LIST,
        list2: OTHER_LIST,
      }),
      ...overrides,
    });
    useCatalog.mockReturnValue({
      ...baseCatalog,
      categories: [
        { id: "cat-1", name: "Pekáreň", createdBy: "user-1", isSystem: false },
      ],
    });
    useNavigate.mockReturnValue(vi.fn());
  }

  it("still opens the edit modal for an item created by someone else, with the text read-only", async () => {
    setupAsNonOwnerNonCreator();
    renderAt("/list-editor/user-1/nakup");

    await userEvent.click(screen.getByText("Chlieb"));

    expect(screen.getByRole("textbox")).toHaveAttribute("readonly");
  });

  it("hides the move-to-category button for a non-owner, non-creator member (categoryId writes are rejected by firestore.rules)", async () => {
    setupAsNonOwnerNonCreator();
    renderAt("/list-editor/user-1/nakup");

    await userEvent.click(screen.getByText("Chlieb"));

    expect(
      screen.queryByRole("button", {
        name: "presunúť položku do inej kategórie",
      }),
    ).not.toBeInTheDocument();
  });

  it("still shows the move-to-list button for a non-owner, non-creator member", async () => {
    setupAsNonOwnerNonCreator();
    renderAt("/list-editor/user-1/nakup");

    await userEvent.click(screen.getByText("Chlieb"));

    expect(
      screen.getByRole("button", {
        name: "Kopírovať alebo presunúť do iného zoznamu",
      }),
    ).toBeInTheDocument();
  });

  it("keeps Copy enabled but Move disabled in the copy/move-to-list picker for a non-owner, non-creator member", async () => {
    setupAsNonOwnerNonCreator();
    renderAt("/list-editor/user-1/nakup");

    await userEvent.click(screen.getByText("Chlieb"));
    await userEvent.click(
      screen.getByRole("button", {
        name: "Kopírovať alebo presunúť do iného zoznamu",
      }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Darčeky" }));

    expect(screen.getByText("Kopírovať")).not.toBeDisabled();
    expect(screen.getByText("Presunúť")).toBeDisabled();
  });

  it("disables the submit button for a non-owner, non-creator member (saving would be rejected by firestore.rules)", async () => {
    setupAsNonOwnerNonCreator();
    renderAt("/list-editor/user-1/nakup");

    await userEvent.click(screen.getByText("Chlieb"));

    expect(screen.getByRole("button", { name: "Uložiť" })).toBeDisabled();
  });

  it("shows the item creator's nickname next to the Edit item modal title", async () => {
    setupAsNonOwnerNonCreator();
    fetchNicknames.mockResolvedValue({ "user-1": "alice" });
    renderAt("/list-editor/user-1/nakup");

    await userEvent.click(screen.getByText("Chlieb"));

    const heading = await screen.findByRole("heading", {
      name: /Upraviť položku/,
    });
    expect(within(heading).getByText("(alice)")).toBeInTheDocument();
  });

  it("leaves text editing, category move and submit enabled for the item's own creator, with no nickname tag on the title", async () => {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: SHARED_LIST, list2: OTHER_LIST },
      items: {
        item1: {
          listItemText: "Chlieb",
          listItemDone: false,
          createdBy: "user-1",
          categoryId: "cat-1",
        },
      },
      findListBySlug: findListBySlugFor({
        list1: SHARED_LIST,
        list2: OTHER_LIST,
      }),
    });
    useCatalog.mockReturnValue({
      ...baseCatalog,
      categories: [
        { id: "cat-1", name: "Pekáreň", createdBy: "user-1", isSystem: false },
      ],
    });
    useNavigate.mockReturnValue(vi.fn());

    renderAt("/list-editor/user-1/nakup");

    await userEvent.click(screen.getByText("Chlieb"));

    expect(screen.getByRole("textbox")).not.toHaveAttribute("readonly");
    expect(
      screen.getByRole("button", {
        name: "presunúť položku do inej kategórie",
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Uložiť" })).toBeEnabled();
    expect(
      screen.getByRole("heading", { name: "Upraviť položku" }),
    ).toBeInTheDocument();
  });
});

describe("ListDetailsPage counter list", () => {
  const COUNTER_LIST = {
    listName: "Vitamíny",
    ownerId: "user-1",
    listSlug: "vitaminy",
    members: ["user-1"],
    listType: "counter",
  };
  const TODAY = "2026-11-29";
  const YESTERDAY = "2026-11-28";
  const ITEMS = {
    i1: {
      listItemText: "Vitamín D",
      listItemDone: false,
      history: { [TODAY]: 2, [YESTERDAY]: 6 },
      createdBy: "user-1",
    },
  };

  // Only Date is faked, so userEvent and routing keep working normally.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 29, 12, 0, 0));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function setupCounter(overrides = {}, catalogOverrides = {}) {
    const lists = { "list-1": COUNTER_LIST };
    const ctx = {
      ...baseLists,
      lists,
      findListBySlug: findListBySlugFor(lists),
      items: ITEMS,
      itemsListId: "list-1",
      createCounterItem: vi.fn().mockResolvedValue(undefined),
      adjustItemCount: vi.fn().mockResolvedValue(undefined),
      resetItemCount: vi.fn().mockResolvedValue(undefined),
      resetAllItemCounts: vi.fn().mockResolvedValue(undefined),
      updateCounterItem: vi.fn().mockResolvedValue(undefined),
      deleteItem: vi.fn().mockResolvedValue(undefined),
      ...overrides,
    };
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue(ctx);
    useCatalog.mockReturnValue({ ...baseCatalog, ...catalogOverrides });
    useNavigate.mockReturnValue(vi.fn());
    renderAt("/list-editor/user-1/vitaminy");
    return ctx;
  }

  it("renders the counter UI instead of the shopping-list UI", () => {
    setupCounter();

    expect(screen.getByText("Vitamín D")).toBeInTheDocument();
    expect(
      screen.getByRole("status", { name: "Vitamín D: 2" }),
    ).toHaveTextContent("2");
    expect(screen.getByPlaceholderText("Pridať doplnok…")).toBeInTheDocument();
    expect(
      screen.queryByText("Pridať novú položku do zoznamu"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("checkbox", { name: "mark list item as done" }),
    ).not.toBeInTheDocument();
  });

  it("hides share, send and search (counters are personal), but keeps rename and delete", () => {
    setupCounter();

    expect(
      screen.queryByRole("button", { name: "Zdieľať zoznam" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Poslať zoznam" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Hľadať v zozname" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Upraviť názov zoznamu" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Zmazať zoznam" }),
    ).toBeInTheDocument();
  });

  it("increments, decrements and resets via the context", async () => {
    const ctx = setupCounter();

    await userEvent.click(
      screen.getByRole("button", { name: "pridať jednu dávku: Vitamín D" }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "odobrať jednu dávku: Vitamín D" }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "vynulovať počet: Vitamín D" }),
    );

    // every counter write is addressed to today's date
    expect(ctx.adjustItemCount).toHaveBeenNthCalledWith(1, "i1", TODAY, 1);
    expect(ctx.adjustItemCount).toHaveBeenNthCalledWith(2, "i1", TODAY, -1);
    expect(ctx.resetItemCount).toHaveBeenCalledWith("i1", TODAY);
  });

  it("resets every count in the list after confirmation", async () => {
    const ctx = setupCounter();

    await userEvent.click(
      screen.getByRole("button", { name: "Vynulovať všetko" }),
    );
    expect(ctx.resetAllItemCounts).not.toHaveBeenCalled();
    await userEvent.click(
      screen.getByRole("button", { name: "Áno, vynulovať" }),
    );

    expect(ctx.resetAllItemCounts).toHaveBeenCalledWith(["i1"], TODAY);
  });

  it("renames a supplement by updating only its text, leaving the doses and category untouched", async () => {
    const ctx = setupCounter();

    await userEvent.click(
      screen.getByRole("button", { name: "upraviť: Vitamín D" }),
    );
    const input = screen.getByPlaceholderText("Názov doplnku");
    await userEvent.clear(input);
    await userEvent.type(input, "Vitamín D3");
    await userEvent.click(screen.getByRole("button", { name: "Uložiť" }));

    expect(ctx.updateCounterItem).toHaveBeenCalledTimes(1);
    expect(ctx.updateCounterItem).toHaveBeenCalledWith("i1", {
      listItemText: "Vitamín D3",
    });
  });

  it("shows a day before yesterday read-only, with no way to write to the context", async () => {
    const ctx = setupCounter({
      items: {
        i1: { ...ITEMS.i1, history: { ...ITEMS.i1.history, "2026-11-27": 7 } },
      },
    });

    await userEvent.click(
      screen.getByRole("button", { name: "predchádzajúci deň" }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "predchádzajúci deň" }),
    );

    expect(screen.getByLabelText("Deň")).toHaveValue("2026-11-27");
    expect(screen.getByText("Vitamín D")).toBeInTheDocument();
    expect(screen.getByText("7")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "pridať jednu dávku: Vitamín D" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByPlaceholderText("Pridať doplnok…"),
    ).not.toBeInTheDocument();
    expect(ctx.adjustItemCount).not.toHaveBeenCalled();
    expect(ctx.resetAllItemCounts).not.toHaveBeenCalled();
  });

  it("lets yesterday's doses be corrected, writing to yesterday's date only", async () => {
    const ctx = setupCounter();

    await userEvent.click(
      screen.getByRole("button", { name: "predchádzajúci deň" }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "pridať jednu dávku: Vitamín D" }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "odobrať jednu dávku: Vitamín D" }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "vynulovať počet: Vitamín D" }),
    );

    expect(ctx.adjustItemCount).toHaveBeenNthCalledWith(1, "i1", YESTERDAY, 1);
    expect(ctx.adjustItemCount).toHaveBeenNthCalledWith(2, "i1", YESTERDAY, -1);
    expect(ctx.resetItemCount).toHaveBeenCalledWith("i1", YESTERDAY);
    expect(ctx.adjustItemCount).not.toHaveBeenCalledWith("i1", TODAY, 1);
  });

  it("offers no list-wide actions while editing yesterday", async () => {
    const ctx = setupCounter();

    await userEvent.click(
      screen.getByRole("button", { name: "predchádzajúci deň" }),
    );

    expect(
      screen.queryByRole("button", { name: "Vynulovať všetko" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "upraviť: Vitamín D" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "zmazať: Vitamín D" }),
    ).not.toBeInTheDocument();
    expect(ctx.resetAllItemCounts).not.toHaveBeenCalled();
    expect(ctx.deleteItem).not.toHaveBeenCalled();
  });

  it("tapping + after browsing back to today still writes to today, not the day you looked at", async () => {
    const ctx = setupCounter();

    await userEvent.click(
      screen.getByRole("button", { name: "predchádzajúci deň" }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "nasledujúci deň" }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "pridať jednu dávku: Vitamín D" }),
    );

    expect(ctx.adjustItemCount).toHaveBeenCalledTimes(1);
    expect(ctx.adjustItemCount).toHaveBeenCalledWith("i1", TODAY, 1);
  });

  it("exports the supplement names as text, in a file named after the list", async () => {
    setupCounter();

    await userEvent.click(
      screen.getByRole("button", { name: "Exportovať ako text" }),
    );
    expect(screen.getByLabelText("Zoznam doplnkov ako čistý text")).toHaveValue(
      "Vitamín D",
    );

    await userEvent.click(
      screen.getByRole("button", { name: "Stiahnuť .txt" }),
    );
    expect(downloadTextFile).toHaveBeenCalledWith(
      "vitaminy.txt",
      "Vitamín D\n",
    );
  });

  it("warns when taps are still only saved on this device, and stays quiet when synced", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 29, 12, 0, 0));
    setupCounter({
      itemsSync: { hasPendingWrites: true, fromCache: true },
    });
    expect(
      screen.queryByText(/Zatiaľ neuložené na server/),
    ).not.toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(4000);
    });

    expect(screen.getByText(/Zatiaľ neuložené na server/)).toBeInTheDocument();
  });

  it("shows no sync warning when the list is confirmed by the server", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 29, 12, 0, 0));
    setupCounter({ itemsSync: { hasPendingWrites: false, fromCache: false } });

    act(() => {
      vi.advanceTimersByTime(60000);
    });

    expect(
      screen.queryByText(/Zatiaľ neuložené na server/),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText(/Nepodarilo sa spojiť so serverom/),
    ).not.toBeInTheDocument();
  });

  it("flags a supplement missed for more than 2 days in a row", () => {
    setupCounter({
      items: {
        i1: {
          ...ITEMS.i1,
          createdAt: { toDate: () => new Date(2026, 10, 1, 10) },
          // last taken on the 24th; missed 25th..28th, nothing yet today
          history: { "2026-11-24": 2 },
        },
      },
    });

    expect(screen.getByText(/Nebrané 4 dni v rade/)).toBeInTheDocument();
  });

  it("shows no flag for a supplement taken recently", () => {
    setupCounter({
      items: {
        i1: {
          ...ITEMS.i1,
          createdAt: { toDate: () => new Date(2026, 10, 1, 10) },
          history: { [YESTERDAY]: 1 },
        },
      },
    });

    expect(screen.queryByText(/Nebrané \d+ dn/)).not.toBeInTheDocument();
  });

  it("adds a supplement with the trimmed name", async () => {
    const ctx = setupCounter();

    await userEvent.type(
      screen.getByPlaceholderText("Pridať doplnok…"),
      "  Zinok  {Enter}",
    );

    expect(ctx.createCounterItem).toHaveBeenCalledWith("Zinok", undefined);
  });

  it("rejects a too-short name without calling the context", async () => {
    const ctx = setupCounter();

    await userEvent.type(
      screen.getByPlaceholderText("Pridať doplnok…"),
      "ab{Enter}",
    );

    expect(
      screen.getByText("Chyba: Položka zoznamu musí mať aspoň 3 znaky"),
    ).toBeInTheDocument();
    expect(ctx.createCounterItem).not.toHaveBeenCalled();
  });

  it("rejects a duplicate name (case-insensitive) without calling the context", async () => {
    const ctx = setupCounter();

    await userEvent.type(
      screen.getByPlaceholderText("Pridať doplnok…"),
      "vitamín d{Enter}",
    );

    expect(
      screen.getByText("Chyba: Táto položka sa už v zozname nachádza"),
    ).toBeInTheDocument();
    expect(ctx.createCounterItem).not.toHaveBeenCalled();
  });

  it("deletes a supplement after confirmation", async () => {
    const ctx = setupCounter();

    await userEvent.click(
      screen.getByRole("button", { name: "zmazať: Vitamín D" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Zmazať" }));

    expect(ctx.deleteItem).toHaveBeenCalledWith("i1");
  });

  it("shows a friendly error when a count update is rejected by the server", async () => {
    setupCounter({
      adjustItemCount: vi.fn().mockRejectedValue(
        Object.assign(new Error("raw"), {
          code: "permission-denied",
        }),
      ),
    });

    await userEvent.click(
      screen.getByRole("button", { name: "pridať jednu dávku: Vitamín D" }),
    );

    expect(screen.getByText(/^Chyba:/)).toBeInTheDocument();
    expect(screen.queryByText(/raw/)).not.toBeInTheDocument();
  });

  it("does not offer the notes toggle when renaming a counter list", async () => {
    setupCounter();

    await userEvent.click(
      screen.getByRole("button", { name: "Upraviť názov zoznamu" }),
    );

    expect(screen.getByDisplayValue("Vitamíny")).toBeInTheDocument();
    expect(
      screen.queryByText("Povoliť poznámky k položkám"),
    ).not.toBeInTheDocument();
  });

  describe("categories", () => {
    const CATS = [
      { id: "cat-vit", name: "Vitamíny" },
      { id: "cat-min", name: "Minerály" },
    ];
    const catalog = (extra = {}) => ({
      categories: CATS,
      categorySuggestionNames: ["Vitamíny", "Minerály"],
      resolveCategoryId: vi.fn(
        async (name) => CATS.find((c) => c.name === name)?.id ?? "cat-new",
      ),
      ...extra,
    });
    const addCategory = () =>
      screen.getByRole("combobox", { name: "Kategória" });
    const dialogCategory = () =>
      within(screen.getByText("Upraviť doplnok").parentElement).getByRole(
        "combobox",
        { name: "Kategória" },
      );
    const openEdit = () =>
      userEvent.click(
        screen.getByRole("button", { name: "upraviť: Vitamín D" }),
      );
    const save = () =>
      userEvent.click(screen.getByRole("button", { name: "Uložiť" }));

    it("groups supplements under their category header", () => {
      setupCounter(
        {
          items: {
            i1: { ...ITEMS.i1, categoryId: "cat-vit" },
            i2: { listItemText: "Zinok", categoryId: "cat-min" },
          },
        },
        catalog(),
      );

      expect(screen.getByText("Vitamíny (1)")).toBeInTheDocument();
      expect(screen.getByText("Minerály (1)")).toBeInTheDocument();
    });

    it("adds into an existing category, resolving its name to an id the way shopping does", async () => {
      const cat = catalog();
      const ctx = setupCounter({}, cat);

      await userEvent.selectOptions(addCategory(), "Minerály");
      await userEvent.type(
        screen.getByPlaceholderText("Pridať doplnok…"),
        "Zinok{Enter}",
      );

      expect(cat.resolveCategoryId).toHaveBeenCalledWith("Minerály");
      expect(ctx.createCounterItem).toHaveBeenCalledWith("Zinok", "cat-min");
    });

    it("creates the category when a new name is typed (resolveCategoryId creates it)", async () => {
      const cat = catalog();
      const ctx = setupCounter({}, cat);

      await userEvent.selectOptions(addCategory(), "Nová kategória…");
      await userEvent.type(screen.getByPlaceholderText("Kategória"), "Bylinky");
      await userEvent.type(
        screen.getByPlaceholderText("Pridať doplnok…"),
        "Medovka{Enter}",
      );

      expect(cat.resolveCategoryId).toHaveBeenCalledWith("Bylinky");
      expect(ctx.createCounterItem).toHaveBeenCalledWith("Medovka", "cat-new");
    });

    it("adds with no category and never touches the catalog", async () => {
      const saveToCatalog = vi.fn();
      const cat = catalog({ saveToCatalog });
      const ctx = setupCounter({}, cat);

      await userEvent.type(
        screen.getByPlaceholderText("Pridať doplnok…"),
        "Zinok{Enter}",
      );

      expect(cat.resolveCategoryId).not.toHaveBeenCalled();
      expect(saveToCatalog).not.toHaveBeenCalled();
      expect(ctx.createCounterItem).toHaveBeenCalledWith("Zinok", undefined);
    });

    it("adding into a category does not save the supplement to the shopping catalog either", async () => {
      const saveToCatalog = vi.fn();
      const addItemToCategory = vi.fn();
      setupCounter({}, catalog({ saveToCatalog, addItemToCategory }));

      await userEvent.selectOptions(addCategory(), "Minerály");
      await userEvent.type(
        screen.getByPlaceholderText("Pridať doplnok…"),
        "Zinok{Enter}",
      );

      expect(saveToCatalog).not.toHaveBeenCalled();
      expect(addItemToCategory).not.toHaveBeenCalled();
    });

    it("rejects a too-short new category without creating anything", async () => {
      const cat = catalog();
      const ctx = setupCounter({}, cat);

      await userEvent.selectOptions(addCategory(), "Nová kategória…");
      await userEvent.type(screen.getByPlaceholderText("Kategória"), "ab");
      await userEvent.type(
        screen.getByPlaceholderText("Pridať doplnok…"),
        "Zinok{Enter}",
      );

      expect(
        screen.getByText("Chyba: Kategória musí mať aspoň 3 znaky"),
      ).toBeInTheDocument();
      expect(cat.resolveCategoryId).not.toHaveBeenCalled();
      expect(ctx.createCounterItem).not.toHaveBeenCalled();
    });

    it("does not add the supplement when its category cannot be resolved, and says so", async () => {
      const ctx = setupCounter(
        {},
        catalog({ resolveCategoryId: vi.fn().mockResolvedValue(null) }),
      );

      await userEvent.selectOptions(addCategory(), "Minerály");
      await userEvent.type(
        screen.getByPlaceholderText("Pridať doplnok…"),
        "Zinok{Enter}",
      );

      expect(
        screen.getByText(
          "Chyba: Túto kategóriu sa nepodarilo použiť. Skúste iný názov.",
        ),
      ).toBeInTheDocument();
      expect(ctx.createCounterItem).not.toHaveBeenCalled();
    });

    it("changes only the category when only the category was edited", async () => {
      const ctx = setupCounter({}, catalog());

      await openEdit();
      await userEvent.selectOptions(dialogCategory(), "Vitamíny");
      await save();

      expect(ctx.updateCounterItem).toHaveBeenCalledTimes(1);
      expect(ctx.updateCounterItem).toHaveBeenCalledWith("i1", {
        categoryId: "cat-vit",
      });
    });

    it("clears the category with null, which the service turns into removing the field", async () => {
      const ctx = setupCounter(
        { items: { i1: { ...ITEMS.i1, categoryId: "cat-vit" } } },
        catalog(),
      );

      await openEdit();
      await userEvent.selectOptions(dialogCategory(), "");
      await save();

      expect(ctx.updateCounterItem).toHaveBeenCalledWith("i1", {
        categoryId: null,
      });
    });

    it("saves a new name and a new category in a single update", async () => {
      const ctx = setupCounter({}, catalog());

      await openEdit();
      const name = screen.getByPlaceholderText("Názov doplnku");
      await userEvent.clear(name);
      await userEvent.type(name, "Vitamín D3");
      await userEvent.selectOptions(dialogCategory(), "Minerály");
      await save();

      expect(ctx.updateCounterItem).toHaveBeenCalledTimes(1);
      expect(ctx.updateCounterItem).toHaveBeenCalledWith("i1", {
        listItemText: "Vitamín D3",
        categoryId: "cat-min",
      });
    });

    it("does not update the supplement when the new category cannot be resolved", async () => {
      const ctx = setupCounter(
        {},
        catalog({ resolveCategoryId: vi.fn().mockResolvedValue(null) }),
      );

      await openEdit();
      await userEvent.selectOptions(dialogCategory(), "Minerály");
      await save();

      expect(ctx.updateCounterItem).not.toHaveBeenCalled();
      expect(
        screen.getByText(
          "Chyba: Túto kategóriu sa nepodarilo použiť. Skúste iný názov.",
        ),
      ).toBeInTheDocument();
    });
  });
});
