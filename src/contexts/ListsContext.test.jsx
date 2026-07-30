import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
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
let latestItemsOnNext;

beforeEach(() => {
  latestListsOnNext = null;
  latestItemsOnNext = null;

  subscribeToLists.mockReset();
  subscribeToLists.mockImplementation((uid, onNext) => {
    latestListsOnNext = onNext;
    return () => {};
  });

  subscribeToItems.mockReset();
  subscribeToItems.mockImplementation((listId, onNext) => {
    latestItemsOnNext = onNext;
    return () => {};
  });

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

function emitItems(items) {
  act(() => {
    latestItemsOnNext(items);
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

function CanDeleteListProbe({ listId, listName }) {
  const { selectList, canDeleteList, listsError } = useLists();
  const [result, setResult] = useState(null);
  return (
    <div>
      <button type="button" onClick={() => selectList(listId, listName)}>
        select
      </button>
      <button type="button" onClick={() => setResult(canDeleteList(listId))}>
        check
      </button>
      <span data-testid="result">{String(result)}</span>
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

describe("ListsContext canDeleteList", () => {
  it("returns false and sets the translated not-empty error for a list with items", async () => {
    render(
      <ListsProvider>
        <CanDeleteListProbe listId="list-1" listName="Nákup" />
      </ListsProvider>,
    );
    emitLists({ "list-1": { listName: "Nákup" } });
    await userEvent.click(screen.getByText("select"));
    emitItems({ "item-1": { listItemText: "Mlieko", listItemDone: false } });

    await userEvent.click(screen.getByText("check"));

    expect(screen.getByTestId("result")).toHaveTextContent("false");
    expect(screen.getByTestId("error")).toHaveTextContent(
      'Zoznam "Nákup" nie je prázdny. Pred zmazaním zoznamu vymažte položky.',
    );
  });

  it("returns true and sets no error for an empty list", async () => {
    render(
      <ListsProvider>
        <CanDeleteListProbe listId="list-1" listName="Nákup" />
      </ListsProvider>,
    );
    emitLists({ "list-1": { listName: "Nákup" } });
    await userEvent.click(screen.getByText("select"));
    emitItems({});

    await userEvent.click(screen.getByText("check"));

    expect(screen.getByTestId("result")).toHaveTextContent("true");
    expect(screen.getByTestId("error")).toHaveTextContent("");
  });
});
