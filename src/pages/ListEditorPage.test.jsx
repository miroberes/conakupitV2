import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useNavigate } from "react-router-dom";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";
import "../i18n";
import { useAuth } from "../contexts/AuthContext";
import { useLists } from "../contexts/ListsContext";
import theme from "../theme";
import ListEditorPage from "./ListEditorPage";

vi.mock("../contexts/AuthContext", () => ({ useAuth: vi.fn() }));
vi.mock("../contexts/ListsContext", () => ({ useLists: vi.fn() }));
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

    expect(createList).toHaveBeenCalledWith("Chalupa", "chalupa");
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
