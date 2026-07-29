import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import "../i18n";
import {
  deleteList,
  findUserByEmail,
  hasItems,
  shareList,
  subscribeToItems,
  subscribeToLists,
} from "../services/lists";
import { ListsProvider, useLists } from "./ListsContext";

vi.mock("./AuthContext", () => ({
  useAuth: () => ({ user: { uid: "test-uid", email: "alice@example.com" } }),
}));
vi.mock("../services/lists", () => ({
  subscribeToLists: vi.fn(),
  subscribeToItems: vi.fn(),
  createList: vi.fn(),
  updateList: vi.fn(),
  hasItems: vi.fn(),
  deleteList: vi.fn(),
  createItem: vi.fn(),
  updateItem: vi.fn(),
  deleteItem: vi.fn(),
  findUserByEmail: vi.fn(),
  shareList: vi.fn(),
  removeShare: vi.fn(),
}));

let latestListsOnNext;

beforeEach(() => {
  latestListsOnNext = null;

  subscribeToLists.mockReset();
  subscribeToLists.mockImplementation((uid, onNext) => {
    latestListsOnNext = onNext;
    return () => {};
  });

  subscribeToItems.mockReset();
  subscribeToItems.mockImplementation(() => () => {});

  hasItems.mockReset();
  deleteList.mockReset();
  findUserByEmail.mockReset();
  shareList.mockReset();
});

function emitLists(lists) {
  act(() => {
    latestListsOnNext(lists);
  });
}

function DeleteListProbe({ listId }) {
  const { deleteList: contextDeleteList, listsError } = useLists();
  return (
    <div>
      <button type="button" onClick={() => contextDeleteList(listId)}>
        delete
      </button>
      <span data-testid="error">{listsError ?? ""}</span>
    </div>
  );
}

function ShareListProbe({ listId, email }) {
  const { shareList: contextShareList, listsError } = useLists();
  return (
    <div>
      <button type="button" onClick={() => contextShareList(listId, email)}>
        share
      </button>
      <span data-testid="error">{listsError ?? ""}</span>
    </div>
  );
}

describe("ListsContext deleteList", () => {
  it("surfaces the translated not-empty error with the interpolated list name", async () => {
    hasItems.mockResolvedValueOnce(true);

    render(
      <ListsProvider>
        <DeleteListProbe listId="list-1" />
      </ListsProvider>,
    );
    emitLists({ "list-1": { listName: "Nákup" } });

    await userEvent.click(screen.getByText("delete"));

    expect(screen.getByTestId("error")).toHaveTextContent(
      'Zoznam "Nákup" nie je prázdny. Pred zmazaním zoznamu vymažte položky.',
    );
  });
});

describe("ListsContext shareList", () => {
  it("surfaces the translated user-not-found error", async () => {
    findUserByEmail.mockResolvedValueOnce(null);

    render(
      <ListsProvider>
        <ShareListProbe listId="list-1" email="unknown@example.com" />
      </ListsProvider>,
    );
    emitLists({ "list-1": { listName: "Nákup" } });

    await userEvent.click(screen.getByText("share"));

    expect(screen.getByTestId("error")).toHaveTextContent(
      "Používateľ s týmto e-mailom neexistuje.",
    );
  });
});
