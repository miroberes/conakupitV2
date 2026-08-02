import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import "../i18n";
import {
  createItem,
  createList,
  deleteList,
  findUserByEmail,
  hasItems,
  markItemDone,
  markItemUndone,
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
  markItemDone: vi.fn(),
  markItemUndone: vi.fn(),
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
  createList.mockClear();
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

function CreateListProbe() {
  const { createList: contextCreateList } = useLists();
  return (
    <button
      type="button"
      onClick={() => contextCreateList("Nový zoznam", "novy-zoznam")}
    >
      create
    </button>
  );
}

function CreateItemProbe() {
  const { createItem: contextCreateItem } = useLists();
  return (
    <div>
      <button type="button" onClick={() => contextCreateItem("Maslo")}>
        create item
      </button>
      <button type="button" onClick={() => contextCreateItem("Maslo", "cat-1")}>
        create item with category
      </button>
    </div>
  );
}

function MarkDoneProbe({ itemId }) {
  const { markItemDone: contextMarkItemDone } = useLists();
  return (
    <button type="button" onClick={() => contextMarkItemDone(itemId)}>
      mark done
    </button>
  );
}

function MarkUndoneProbe({ itemId }) {
  const { markItemUndone: contextMarkItemUndone } = useLists();
  return (
    <button type="button" onClick={() => contextMarkItemUndone(itemId)}>
      mark undone
    </button>
  );
}

function FindListBySlugProbe({ userId, listSlug }) {
  const { findListBySlug } = useLists();
  const [result, setResult] = useState(null);
  return (
    <div>
      <button
        type="button"
        onClick={() => setResult(findListBySlug(userId, listSlug))}
      >
        find
      </button>
      <span data-testid="result">{result ? result.id : "null"}</span>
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

describe("ListsContext createList", () => {
  it("passes the given slug through to the service layer", async () => {
    render(
      <ListsProvider>
        <CreateListProbe />
      </ListsProvider>,
    );
    emitLists({});

    await userEvent.click(screen.getByText("create"));

    expect(createList).toHaveBeenCalledWith(
      "test-uid",
      "alice@example.com",
      "Nový zoznam",
      "novy-zoznam",
    );
  });
});

describe("ListsContext findListBySlug", () => {
  it("finds a list owned by the given user with the matching slug", async () => {
    render(
      <ListsProvider>
        <FindListBySlugProbe userId="owner-1" listSlug="groceries" />
      </ListsProvider>,
    );
    emitLists({
      "list-1": {
        listName: "Groceries",
        ownerId: "owner-1",
        listSlug: "groceries",
      },
    });

    await userEvent.click(screen.getByText("find"));

    expect(screen.getByTestId("result")).toHaveTextContent("list-1");
  });

  it("returns null when no list matches", async () => {
    render(
      <ListsProvider>
        <FindListBySlugProbe userId="owner-1" listSlug="nonexistent" />
      </ListsProvider>,
    );
    emitLists({
      "list-1": {
        listName: "Groceries",
        ownerId: "owner-1",
        listSlug: "groceries",
      },
    });

    await userEvent.click(screen.getByText("find"));

    expect(screen.getByTestId("result")).toHaveTextContent("null");
  });

  it("finds a list with no listSlug field by matching the slugified list name", async () => {
    render(
      <ListsProvider>
        <FindListBySlugProbe userId="owner-1" listSlug="groceries" />
      </ListsProvider>,
    );
    emitLists({
      "list-1": {
        listName: "Groceries",
        ownerId: "owner-1",
      },
    });

    await userEvent.click(screen.getByText("find"));

    expect(screen.getByTestId("result")).toHaveTextContent("list-1");
  });
});

describe("ListsContext createItem", () => {
  it("passes the current user's uid as createdBy to the service layer", async () => {
    render(
      <ListsProvider>
        <CanDeleteListProbe listId="list-1" listName="Nákup" />
        <CreateItemProbe />
      </ListsProvider>,
    );
    emitLists({ "list-1": { listName: "Nákup" } });
    await userEvent.click(screen.getByText("select"));

    await userEvent.click(screen.getByText("create item"));

    expect(createItem).toHaveBeenCalledWith("list-1", "Maslo", "test-uid", undefined);
  });

  it("passes categoryId through to the service when provided", async () => {
    render(
      <ListsProvider>
        <CanDeleteListProbe listId="list-1" listName="Nákup" />
        <CreateItemProbe />
      </ListsProvider>,
    );
    emitLists({ "list-1": { listName: "Nákup" } });
    await userEvent.click(screen.getByText("select"));

    await userEvent.click(screen.getByText("create item with category"));

    expect(createItem).toHaveBeenCalledWith(
      "list-1",
      "Maslo",
      "test-uid",
      "cat-1",
    );
  });

  it("passes undefined categoryId through when not provided", async () => {
    render(
      <ListsProvider>
        <CanDeleteListProbe listId="list-1" listName="Nákup" />
        <CreateItemProbe />
      </ListsProvider>,
    );
    emitLists({ "list-1": { listName: "Nákup" } });
    await userEvent.click(screen.getByText("select"));

    await userEvent.click(screen.getByText("create item"));

    expect(createItem).toHaveBeenCalledWith(
      "list-1",
      "Maslo",
      "test-uid",
      undefined,
    );
  });
});

describe("ListsContext markItemDone / markItemUndone", () => {
  it("marks an item done, passing the current user's uid and email", async () => {
    render(
      <ListsProvider>
        <CanDeleteListProbe listId="list-1" listName="Nákup" />
        <MarkDoneProbe itemId="item-1" />
      </ListsProvider>,
    );
    emitLists({ "list-1": { listName: "Nákup" } });
    await userEvent.click(screen.getByText("select"));

    await userEvent.click(screen.getByText("mark done"));

    expect(markItemDone).toHaveBeenCalledWith(
      "list-1",
      "item-1",
      "test-uid",
      "alice@example.com",
    );
  });

  it("marks an item undone, passing the current user's uid and email", async () => {
    render(
      <ListsProvider>
        <CanDeleteListProbe listId="list-1" listName="Nákup" />
        <MarkUndoneProbe itemId="item-1" />
      </ListsProvider>,
    );
    emitLists({ "list-1": { listName: "Nákup" } });
    await userEvent.click(screen.getByText("select"));

    await userEvent.click(screen.getByText("mark undone"));

    expect(markItemUndone).toHaveBeenCalledWith(
      "list-1",
      "item-1",
      "test-uid",
      "alice@example.com",
    );
  });
});
