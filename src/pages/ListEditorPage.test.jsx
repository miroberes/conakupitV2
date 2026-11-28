import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useNavigate } from "react-router-dom";
import { ThemeProvider } from "styled-components";
import { beforeEach, describe, expect, it, vi } from "vitest";
import "../i18n";
import { useAuth } from "../contexts/AuthContext";
import { useLists } from "../contexts/ListsContext";
import { useCatalog } from "../contexts/CatalogContext";
import theme from "../theme";
import ListEditorPage from "./ListEditorPage";

vi.mock("../contexts/AuthContext", () => ({ useAuth: vi.fn() }));
vi.mock("../contexts/ListsContext", () => ({ useLists: vi.fn() }));
vi.mock("../contexts/CatalogContext", () => ({ useCatalog: vi.fn() }));
vi.mock("react-router-dom", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, useNavigate: vi.fn() };
});

const baseLists = {
  lists: {},
  loadingLists: false,
  createList: vi.fn(),
  listsError: null,
  clearListsError: vi.fn(),
  unreadNoteItems: [],
  incomingListSends: [],
  acceptListSend: vi.fn(),
  declineListSend: vi.fn(),
  incomingListInvites: [],
  acceptListInvite: vi.fn(),
  declineListInvite: vi.fn(),
};

const baseCatalog = {
  categories: [],
  isInCatalog: () => false,
  saveToCatalog: vi.fn(),
  addItemToCategory: vi.fn(),
  resolveOwnCategoryId: vi.fn(),
  catalogError: null,
  clearCatalogError: vi.fn(),
};

beforeEach(() => {
  useCatalog.mockReturnValue(baseCatalog);
});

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
    useNavigate.mockReturnValue(vi.fn());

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
    useNavigate.mockReturnValue(vi.fn());

    renderPage();

    expect(screen.getByText("Nemáte žiadne zoznamy")).toBeInTheDocument();
  });
});

describe("ListEditorPage list navigation", () => {
  it("navigates to the detail route for the clicked list", async () => {
    const navigate = vi.fn();
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: {
        list1: { listName: "Nákup", ownerId: "user-1", listSlug: "nakup" },
      },
    });
    useNavigate.mockReturnValue(navigate);

    renderPage();
    await userEvent.click(screen.getByText("Nákup"));

    expect(navigate).toHaveBeenCalledWith("/list-editor/user-1/nakup");
  });

  it("navigates using a slugified list name when the list has no listSlug", async () => {
    const navigate = vi.fn();
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: { list1: { listName: "Nákup", ownerId: "user-1" } },
    });
    useNavigate.mockReturnValue(navigate);

    renderPage();
    await userEvent.click(screen.getByText("Nákup"));

    expect(navigate).toHaveBeenCalledWith("/list-editor/user-1/nakup");
  });
});

describe("ListEditorPage list creation", () => {
  function setup(overrides = {}) {
    const navigate = vi.fn();
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue({ ...baseLists, ...overrides });
    useNavigate.mockReturnValue(navigate);
    return { navigate };
  }

  it("shows an error when submitting an empty name", async () => {
    setup();
    renderPage();

    await userEvent.click(
      screen.getByRole("button", { name: "Vytvoriť nový zoznam" }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Pridať zoznam" }),
    );

    expect(
      screen.getByText("Chyba: Zoznam musí mať názov"),
    ).toBeInTheDocument();
  });

  it("shows an error for a name shorter than 3 characters", async () => {
    setup();
    renderPage();

    await userEvent.click(
      screen.getByRole("button", { name: "Vytvoriť nový zoznam" }),
    );
    await userEvent.type(screen.getByRole("textbox"), "ab");
    await userEvent.click(
      screen.getByRole("button", { name: "Pridať zoznam" }),
    );

    expect(
      screen.getByText("Chyba: Názov zoznamu musí mať aspoň 3 znaky"),
    ).toBeInTheDocument();
  });

  it("shows an error when the exact name is already taken", async () => {
    setup({
      lists: {
        list1: { listName: "Nákup", ownerId: "user-1", listSlug: "nakup" },
      },
    });
    renderPage();

    await userEvent.click(
      screen.getByRole("button", { name: "Vytvoriť nový zoznam" }),
    );
    await userEvent.type(screen.getByRole("textbox"), "Nákup");
    await userEvent.click(
      screen.getByRole("button", { name: "Pridať zoznam" }),
    );

    expect(
      screen.getByText("Chyba: Zoznam s názvom Nákup už existuje"),
    ).toBeInTheDocument();
  });

  it("shows an error when a different name would collide on slug", async () => {
    setup({
      lists: {
        list1: { listName: "Nákup!", ownerId: "user-1", listSlug: "nakup" },
      },
    });
    renderPage();

    await userEvent.click(
      screen.getByRole("button", { name: "Vytvoriť nový zoznam" }),
    );
    await userEvent.type(screen.getByRole("textbox"), "Nákup?");
    await userEvent.click(
      screen.getByRole("button", { name: "Pridať zoznam" }),
    );

    expect(
      screen.getByText(
        "Chyba: Zoznam s podobným názvom už existuje, zvoľte prosím iný názov",
      ),
    ).toBeInTheDocument();
  });

  it("creates the list with a generated slug on valid input", async () => {
    const createList = vi.fn();
    setup({ createList });
    renderPage();

    await userEvent.click(
      screen.getByRole("button", { name: "Vytvoriť nový zoznam" }),
    );
    await userEvent.type(screen.getByRole("textbox"), "Chalupa");
    await userEvent.click(
      screen.getByRole("button", { name: "Pridať zoznam" }),
    );

    expect(createList).toHaveBeenCalledWith("Chalupa", "chalupa", "shopping");
  });

  it("creates a counter list when the counter type is chosen", async () => {
    const createList = vi.fn();
    setup({ createList });
    renderPage();

    await userEvent.click(
      screen.getByRole("button", { name: "Vytvoriť nový zoznam" }),
    );
    await userEvent.type(screen.getByRole("textbox"), "Vitamíny");
    await userEvent.click(
      screen.getByLabelText("Počítadlo dávok (napr. doplnky stravy)"),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Pridať zoznam" }),
    );

    expect(createList).toHaveBeenCalledWith("Vitamíny", "vitaminy", "counter");
  });

  it("resets the type to shopping when the create modal is reopened", async () => {
    setup({ createList: vi.fn() });
    renderPage();
    const openButton = () =>
      screen.getByRole("button", { name: "Vytvoriť nový zoznam" });

    await userEvent.click(openButton());
    await userEvent.click(
      screen.getByLabelText("Počítadlo dávok (napr. doplnky stravy)"),
    );
    await userEvent.click(screen.getByRole("button", { name: "Zrušiť" }));
    await userEvent.click(openButton());

    expect(screen.getByLabelText("Nákupný zoznam")).toBeChecked();
  });

  it("clears a stale catalog error when opening the create-list modal", async () => {
    const clearCatalogError = vi.fn();
    setup();
    useCatalog.mockReturnValue({ ...baseCatalog, clearCatalogError });
    renderPage();

    await userEvent.click(
      screen.getByRole("button", { name: "Vytvoriť nový zoznam" }),
    );

    expect(clearCatalogError).toHaveBeenCalled();
  });

  it("clears a stale catalog error when canceling the create-list modal", async () => {
    const clearCatalogError = vi.fn();
    setup();
    useCatalog.mockReturnValue({ ...baseCatalog, clearCatalogError });
    renderPage();

    await userEvent.click(
      screen.getByRole("button", { name: "Vytvoriť nový zoznam" }),
    );
    clearCatalogError.mockClear();
    await userEvent.click(screen.getByRole("button", { name: "Zrušiť" }));

    expect(clearCatalogError).toHaveBeenCalled();
  });
});

describe("ListEditorPage unread notification dot", () => {
  it("shows a dot on a list that has an unread note", () => {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: {
        list1: { listName: "Nákup", ownerId: "user-1", listSlug: "nakup" },
        list2: {
          listName: "Drogéria",
          ownerId: "user-1",
          listSlug: "drogeria",
        },
      },
      unreadNoteItems: [
        {
          listId: "list1",
          ownerId: "user-1",
          listSlug: "nakup",
          listName: "Nákup",
          itemId: "item1",
          itemText: "Mlieko",
          lastNoteAt: null,
        },
      ],
    });
    useNavigate.mockReturnValue(vi.fn());

    renderPage();

    expect(screen.getAllByTestId("unread-dot")).toHaveLength(1);
  });

  it("shows no dot when there are no unread notes", () => {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue({
      ...baseLists,
      lists: {
        list1: { listName: "Nákup", ownerId: "user-1", listSlug: "nakup" },
      },
    });
    useNavigate.mockReturnValue(vi.fn());

    renderPage();

    expect(screen.queryByTestId("unread-dot")).not.toBeInTheDocument();
  });
});

describe("ListEditorPage incoming list sends", () => {
  function setup(listsOverrides = {}, catalogOverrides = {}) {
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue({ ...baseLists, ...listsOverrides });
    useCatalog.mockReturnValue({ ...baseCatalog, ...catalogOverrides });
    useNavigate.mockReturnValue(vi.fn());
  }

  it("renders a pending invite and hides the section when there are none", () => {
    setup();
    renderPage();
    expect(screen.queryByText("Čakajúce pozvánky")).not.toBeInTheDocument();
  });

  it("shows a pending invite with its sender", () => {
    setup({
      incomingListSends: [
        { id: "send-1", listName: "Chalupa", fromNickname: "bob", items: [] },
      ],
    });
    renderPage();

    expect(screen.getByText("Čakajúce pozvánky")).toBeInTheDocument();
    expect(screen.getByText("Chalupa")).toBeInTheDocument();
    expect(screen.getByText("od bob")).toBeInTheDocument();
  });

  it("declines an invite by id", async () => {
    const declineListSend = vi.fn().mockResolvedValue();
    setup({
      incomingListSends: [
        { id: "send-1", listName: "Chalupa", fromNickname: "bob", items: [] },
      ],
      declineListSend,
    });
    renderPage();

    await userEvent.click(screen.getByRole("button", { name: "Odmietnuť" }));

    expect(declineListSend).toHaveBeenCalledWith("send-1");
  });

  it("accepts an invite: resolves each unique category once, skips catalog items already in the catalog, and computes a collision-safe slug", async () => {
    const resolveOwnCategoryId = vi.fn().mockResolvedValue("cat-mliecne");
    const addItemToCategory = vi.fn().mockResolvedValue(true);
    const acceptListSend = vi.fn().mockResolvedValue();
    setup(
      {
        lists: {
          list1: {
            listName: "Chalupa",
            ownerId: "user-1",
            listSlug: "chalupa",
          },
        },
        acceptListSend,
        incomingListSends: [
          {
            id: "send-1",
            listName: "Chalupa",
            fromNickname: "bob",
            items: [
              { text: "Mlieko", categoryName: "Mliečne" },
              { text: "Maslo", categoryName: "Mliečne" },
              { text: "Baterka", categoryName: null },
            ],
          },
        ],
      },
      { resolveOwnCategoryId, addItemToCategory, isInCatalog: () => false },
    );
    renderPage();

    await userEvent.click(screen.getByRole("button", { name: "Prijať" }));

    expect(resolveOwnCategoryId).toHaveBeenCalledTimes(1);
    expect(resolveOwnCategoryId).toHaveBeenCalledWith("Mliečne");
    expect(addItemToCategory).toHaveBeenCalledTimes(2);
    expect(addItemToCategory).toHaveBeenCalledWith("cat-mliecne", "Mlieko");
    expect(addItemToCategory).toHaveBeenCalledWith("cat-mliecne", "Maslo");
    expect(acceptListSend).toHaveBeenCalledWith(
      "send-1",
      [
        { text: "Mlieko", categoryId: "cat-mliecne" },
        { text: "Maslo", categoryId: "cat-mliecne" },
        { text: "Baterka", categoryId: null },
      ],
      "Chalupa",
      "chalupa-2",
    );
  });

  it("skips the catalog save for an item already in the recipient's catalog", async () => {
    const resolveOwnCategoryId = vi.fn().mockResolvedValue("cat-1");
    const addItemToCategory = vi.fn().mockResolvedValue(true);
    const acceptListSend = vi.fn().mockResolvedValue();
    setup(
      {
        acceptListSend,
        incomingListSends: [
          {
            id: "send-1",
            listName: "Chalupa",
            fromNickname: "bob",
            items: [{ text: "Mlieko", categoryName: "Mliečne" }],
          },
        ],
      },
      { resolveOwnCategoryId, addItemToCategory, isInCatalog: () => true },
    );
    renderPage();

    await userEvent.click(screen.getByRole("button", { name: "Prijať" }));

    expect(addItemToCategory).not.toHaveBeenCalled();
  });

  it("resolves a shared category name only once total (regression for duplicate categories)", async () => {
    // When multiple items in a send share the same category name, resolveOwnCategoryId
    // should be called exactly once total, not once per item, to avoid creating
    // duplicate categories.
    const resolveOwnCategoryId = vi.fn().mockResolvedValue("cat-shared");
    const addItemToCategory = vi.fn().mockResolvedValue(true);
    const acceptListSend = vi.fn().mockResolvedValue();
    setup(
      {
        acceptListSend,
        incomingListSends: [
          {
            id: "send-1",
            listName: "Chalupa",
            fromNickname: "bob",
            items: [
              { text: "Mlieko", categoryName: "Mliečne" },
              { text: "Maslo", categoryName: "Mliečne" },
              { text: "Jogurt", categoryName: "Mliečne" },
              { text: "Chlieb", categoryName: "Pečivo" },
            ],
          },
        ],
      },
      { resolveOwnCategoryId, addItemToCategory, isInCatalog: () => false },
    );
    renderPage();

    await userEvent.click(screen.getByRole("button", { name: "Prijať" }));

    // resolveOwnCategoryId should be called exactly twice: once for "Mliečne", once for "Pečivo"
    expect(resolveOwnCategoryId).toHaveBeenCalledTimes(2);
    expect(resolveOwnCategoryId).toHaveBeenNthCalledWith(1, "Mliečne");
    expect(resolveOwnCategoryId).toHaveBeenNthCalledWith(2, "Pečivo");
  });

  it("displays a catalog error when one occurs", () => {
    setup({}, { catalogError: "Permission denied: catalog unavailable" });
    renderPage();

    expect(
      screen.getByText(/Chyba: Permission denied: catalog unavailable/),
    ).toBeInTheDocument();
  });

  it("clears a stale catalog error when declining an invite", async () => {
    const clearCatalogError = vi.fn();
    const declineListSend = vi.fn().mockResolvedValue();
    setup(
      {
        incomingListSends: [
          { id: "send-1", listName: "Chalupa", fromNickname: "bob", items: [] },
        ],
        declineListSend,
      },
      { clearCatalogError },
    );
    renderPage();

    await userEvent.click(screen.getByRole("button", { name: "Odmietnuť" }));

    expect(clearCatalogError).toHaveBeenCalled();
  });

  it("clears a stale catalog error when accepting an invite", async () => {
    const clearCatalogError = vi.fn();
    const acceptListSend = vi.fn().mockResolvedValue();
    setup(
      {
        acceptListSend,
        incomingListSends: [
          { id: "send-1", listName: "Chalupa", fromNickname: "bob", items: [] },
        ],
      },
      { clearCatalogError },
    );
    renderPage();

    await userEvent.click(screen.getByRole("button", { name: "Prijať" }));

    expect(clearCatalogError).toHaveBeenCalled();
  });
});

describe("ListEditorPage incoming collaborate invites", () => {
  it("renders a pending collaborate invite and accepts it with the invite object", async () => {
    const acceptListInvite = vi.fn().mockResolvedValue();
    const invite = {
      id: "l1_alice@example.com",
      listId: "l1",
      listName: "Nákup",
      fromNickname: "bob",
      toEmailKey: "alice@example.com",
      status: "pending",
    };
    useAuth.mockReturnValue({
      user: { uid: "user-1", email: "alice@example.com" },
    });
    useLists.mockReturnValue({
      ...baseLists,
      incomingListInvites: [invite],
      acceptListInvite,
    });
    useNavigate.mockReturnValue(vi.fn());

    renderPage();

    expect(
      screen.getByText("bob ťa pozýva do zoznamu Nákup"),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Prijať" }));

    expect(acceptListInvite).toHaveBeenCalledWith(invite);
  });
});
