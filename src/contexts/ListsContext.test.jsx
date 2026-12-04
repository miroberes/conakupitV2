import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import "../i18n";
import {
  adjustItemCount,
  createCounterItem,
  createItem,
  createList,
  createListWithItems,
  createNote,
  deleteItem,
  deleteList,
  deleteNote,
  markItemDone,
  markItemUndone,
  markNotesUnread,
  markNotesViewed,
  resetItemCounts,
  setItemDayCount,
  subscribeToItems,
  updateCounterItem,
  subscribeToLists,
  subscribeToNotes,
  updateItem,
  updateList,
} from "../services/lists";
import {
  acceptListSend,
  createListSend,
  declineListSend,
  subscribeToIncomingListSends,
} from "../services/listSends";
import {
  acceptListInvite,
  createListInvite,
  declineListInvite,
  subscribeToIncomingListInvites,
} from "../services/listInvites";
import { useAuth } from "./AuthContext";
import { ListsProvider, useLists } from "./ListsContext";

vi.mock("./AuthContext", () => ({ useAuth: vi.fn() }));
vi.mock("../services/lists", () => ({
  subscribeToLists: vi.fn(),
  subscribeToItems: vi.fn(),
  createList: vi.fn(),
  createListWithItems: vi.fn(),
  updateList: vi.fn(),
  deleteList: vi.fn(),
  createItem: vi.fn(),
  createCounterItem: vi.fn(),
  updateCounterItem: vi.fn(),
  adjustItemCount: vi.fn(),
  resetItemCounts: vi.fn(),
  setItemDayCount: vi.fn(),
  updateItem: vi.fn(),
  deleteItem: vi.fn(),
  markItemDone: vi.fn(),
  markItemUndone: vi.fn(),
  shareList: vi.fn(),
  removeShare: vi.fn(),
  subscribeToNotes: vi.fn(),
  createNote: vi.fn(),
  deleteNote: vi.fn(),
  markNotesViewed: vi.fn(),
  markNotesUnread: vi.fn(),
}));
vi.mock("../services/listSends", () => ({
  subscribeToIncomingListSends: vi.fn(),
  createListSend: vi.fn(),
  declineListSend: vi.fn(),
  acceptListSend: vi.fn(),
}));
vi.mock("../services/listInvites", () => ({
  createListInvite: vi.fn(),
  subscribeToIncomingListInvites: vi.fn(),
  acceptListInvite: vi.fn(),
  declineListInvite: vi.fn(),
}));

let latestListsOnNext;
let latestItemsOnNext;
let itemsOnNextByListId;
let itemsOnErrorByListId;
let latestNotesOnNext;
let latestIncomingSendsOnNext;
let latestIncomingInvitesOnNext;

beforeEach(() => {
  latestListsOnNext = null;
  latestItemsOnNext = null;
  itemsOnNextByListId = {};
  itemsOnErrorByListId = {};

  useAuth.mockReset();
  useAuth.mockReturnValue({
    user: { uid: "test-uid", email: "alice@example.com" },
    profile: { nickname: "alice" },
  });

  subscribeToLists.mockReset();
  subscribeToLists.mockImplementation((uid, onNext) => {
    latestListsOnNext = onNext;
    return () => {};
  });

  subscribeToItems.mockReset();
  subscribeToItems.mockImplementation((listId, onNext, onError) => {
    latestItemsOnNext = onNext;
    itemsOnNextByListId[listId] = onNext;
    itemsOnErrorByListId[listId] = onError;
    return () => {
      delete itemsOnNextByListId[listId];
      delete itemsOnErrorByListId[listId];
    };
  });

  deleteList.mockReset();
  deleteItem.mockReset();
  createItem.mockReset();
  createListInvite.mockReset();
  acceptListInvite.mockReset();
  createList.mockClear();
  markItemDone.mockReset();
  markItemUndone.mockReset();

  subscribeToNotes.mockReset();
  subscribeToNotes.mockImplementation((listId, itemId, onNext) => {
    latestNotesOnNext = onNext;
    return () => {};
  });
  createNote.mockReset();
  deleteNote.mockReset();
  markNotesViewed.mockReset();
  markNotesViewed.mockResolvedValue(undefined);
  markNotesUnread.mockReset();
  markNotesUnread.mockResolvedValue(undefined);

  subscribeToIncomingListSends.mockReset();
  subscribeToIncomingListSends.mockImplementation((uid, onNext) => {
    latestIncomingSendsOnNext = onNext;
    return () => {};
  });
  createListSend.mockReset();
  declineListSend.mockReset();
  acceptListSend.mockReset();

  subscribeToIncomingListInvites.mockReset();
  subscribeToIncomingListInvites.mockImplementation((uid, onNext) => {
    latestIncomingInvitesOnNext = onNext;
    return () => {};
  });
  declineListInvite.mockReset();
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

function emitNotes(notes) {
  act(() => {
    latestNotesOnNext(notes);
  });
}

function emitItemsWithMeta(items, meta) {
  act(() => {
    latestItemsOnNext(items, meta);
  });
}

function emitItemsForList(listId, items) {
  act(() => {
    itemsOnNextByListId[listId](items);
  });
}

function emitItemsErrorForList(listId, err) {
  act(() => {
    itemsOnErrorByListId[listId](err);
  });
}

function emitIncomingListSends(sends) {
  act(() => {
    latestIncomingSendsOnNext(sends);
  });
}

function emitIncomingListInvites(invites) {
  act(() => {
    latestIncomingInvitesOnNext(invites);
  });
}

function ItemsSyncProbe() {
  const { itemsSync } = useLists();
  return (
    <div>
      <span data-testid="pending">{String(itemsSync.hasPendingWrites)}</span>
      <span data-testid="from-cache">{String(itemsSync.fromCache)}</span>
    </div>
  );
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
  const [caught, setCaught] = useState(null);
  const handleClick = async () => {
    try {
      await contextShareList(listId, email);
    } catch (e) {
      setCaught(e.message);
    }
  };
  return (
    <div>
      <button type="button" onClick={handleClick}>
        share
      </button>
      <span data-testid="error">{caught ?? listsError ?? ""}</span>
    </div>
  );
}

function IncomingListSendsProbe() {
  const { incomingListSends } = useLists();
  return (
    <ul>
      {incomingListSends.map((send) => (
        <li key={send.id}>{send.listName}</li>
      ))}
    </ul>
  );
}

function IncomingListInvitesProbe() {
  const { incomingListInvites } = useLists();
  return (
    <ul>
      {incomingListInvites.map((invite) => (
        <li key={invite.id}>{invite.listName}</li>
      ))}
    </ul>
  );
}

function DeclineListInviteProbe({ inviteId }) {
  const { declineListInvite: contextDeclineListInvite } = useLists();
  return (
    <button type="button" onClick={() => contextDeclineListInvite(inviteId)}>
      decline invite
    </button>
  );
}

function SendListProbe({ listName, items, email }) {
  const { sendList: contextSendList, listsError } = useLists();
  const [caught, setCaught] = useState(null);
  const handleClick = async () => {
    try {
      await contextSendList(listName, items, email);
    } catch (e) {
      setCaught(e.message);
    }
  };
  return (
    <div>
      <button type="button" onClick={handleClick}>
        send
      </button>
      <span data-testid="error">{caught ?? listsError ?? ""}</span>
    </div>
  );
}

function AcceptListSendProbe({ sendId, resolvedItems, listName, listSlug }) {
  const { acceptListSend: contextAcceptListSend } = useLists();
  return (
    <button
      type="button"
      onClick={() =>
        contextAcceptListSend(sendId, resolvedItems, listName, listSlug)
      }
    >
      accept
    </button>
  );
}

function AcceptListInviteProbe({ invite }) {
  const { acceptListInvite: contextAcceptListInvite } = useLists();
  return (
    <button type="button" onClick={() => contextAcceptListInvite(invite)}>
      accept invite
    </button>
  );
}

function RestoreListProbe({ listName, listSlug, items }) {
  const { restoreList: contextRestoreList } = useLists();
  return (
    <button
      type="button"
      onClick={() => contextRestoreList(listName, listSlug, items)}
    >
      restore
    </button>
  );
}

function DeclineListSendProbe({ sendId }) {
  const { declineListSend: contextDeclineListSend } = useLists();
  return (
    <button type="button" onClick={() => contextDeclineListSend(sendId)}>
      decline
    </button>
  );
}

function UpdateListProbe() {
  const { updateList: contextUpdateList } = useLists();
  return (
    <button
      type="button"
      onClick={() => contextUpdateList("list-1", "Nákup", "nakup", false)}
    >
      update list
    </button>
  );
}

function SetItemNotesEnabledProbe({ itemId }) {
  const { setItemNotesEnabled } = useLists();
  return (
    <button type="button" onClick={() => setItemNotesEnabled(itemId, false)}>
      disable item notes
    </button>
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

function CounterProbe() {
  const {
    createList: contextCreateList,
    createCounterItem: contextCreateCounterItem,
    updateCounterItem: contextUpdateCounterItem,
    adjustItemCount: contextAdjustItemCount,
    resetItemCount: contextResetItemCount,
    resetAllItemCounts: contextResetAllItemCounts,
  } = useLists();
  return (
    <div>
      <button
        type="button"
        onClick={() => contextCreateList("Vitamíny", "vitaminy", "counter")}
      >
        create counter list
      </button>
      <button
        type="button"
        onClick={() => contextCreateCounterItem("Vitamín D")}
      >
        create counter item
      </button>
      <button
        type="button"
        onClick={() => contextCreateCounterItem("Vitamín D", "cat-1")}
      >
        create categorised counter item
      </button>
      <button
        type="button"
        onClick={() =>
          contextUpdateCounterItem("item-1", {
            listItemText: "Vitamín D3",
            categoryId: null,
          })
        }
      >
        update counter item
      </button>
      <button
        type="button"
        onClick={() => contextAdjustItemCount("item-1", "2026-11-29", 1)}
      >
        increment
      </button>
      <button
        type="button"
        onClick={() => contextAdjustItemCount("item-1", "2026-11-29", -1)}
      >
        decrement
      </button>
      <button
        type="button"
        onClick={() => contextResetItemCount("item-1", "2026-11-29")}
      >
        reset count
      </button>
      <button
        type="button"
        onClick={() =>
          contextResetAllItemCounts(["item-1", "item-2"], "2026-11-29")
        }
      >
        reset all counts
      </button>
      <button
        type="button"
        onClick={() => contextResetAllItemCounts([], "2026-11-29")}
      >
        reset all counts (none)
      </button>
    </div>
  );
}

function CopyOrMoveItemToListProbe({ itemId, targetListId, categoryId }) {
  const {
    copyItemToList: contextCopyItemToList,
    moveItemToList: contextMoveItemToList,
  } = useLists();
  return (
    <div>
      <button
        type="button"
        onClick={() => contextCopyItemToList(itemId, targetListId, categoryId)}
      >
        copy to list
      </button>
      <button
        type="button"
        onClick={() => contextMoveItemToList(itemId, targetListId, categoryId)}
      >
        move to list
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

function NotesProbe({ itemId }) {
  const {
    openNotes,
    closeNotes,
    addNote,
    removeNote,
    markNotesUnreadAndClose,
    openNotesItemId,
    notes,
    loadingNotes,
  } = useLists();
  return (
    <div>
      <button type="button" onClick={() => openNotes(itemId)}>
        open notes
      </button>
      <button type="button" onClick={closeNotes}>
        close notes
      </button>
      <button type="button" onClick={() => addNote("Skús eshop X")}>
        add note
      </button>
      <button type="button" onClick={() => removeNote("note-1")}>
        remove note
      </button>
      <button type="button" onClick={markNotesUnreadAndClose}>
        mark unread
      </button>
      <span data-testid="openNotesItemId">{openNotesItemId ?? "null"}</span>
      <span data-testid="loadingNotes">{String(loadingNotes)}</span>
      <span data-testid="noteCount">
        {notes ? Object.keys(notes).length : "null"}
      </span>
    </div>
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
  it("deletes a list without checking whether it has items", async () => {
    deleteList.mockResolvedValueOnce(undefined);

    render(
      <ListsProvider>
        <DeleteListProbe listId="list-1" />
      </ListsProvider>,
    );
    emitLists({ "list-1": { listName: "Nákup" } });

    await userEvent.click(screen.getByText("delete"));

    expect(deleteList).toHaveBeenCalledWith("list-1", "test-uid");
    expect(screen.getByTestId("error")).toHaveTextContent("");
  });
});

describe("ListsContext shareList", () => {
  it("creates a pending invite addressed to the normalized email", async () => {
    createListInvite.mockResolvedValueOnce("list-1_bob@example.com");

    render(
      <ListsProvider>
        <ShareListProbe listId="list-1" email="  Bob@Example.com " />
      </ListsProvider>,
    );
    emitLists({ "list-1": { listName: "Nákup" } });

    await userEvent.click(screen.getByText("share"));

    expect(createListInvite).toHaveBeenCalledWith(
      "list-1",
      "Nákup",
      "test-uid",
      "alice",
      "bob@example.com",
    );
    expect(screen.getByTestId("error")).toHaveTextContent("");
  });

  it("still creates an invite for a mistyped address (there is no not-found path anymore)", async () => {
    createListInvite.mockResolvedValueOnce("list-1_unknown@example.com");

    render(
      <ListsProvider>
        <ShareListProbe listId="list-1" email="Unknown@Example.com" />
      </ListsProvider>,
    );
    emitLists({ "list-1": { listName: "Nákup" } });

    await userEvent.click(screen.getByText("share"));

    expect(createListInvite).toHaveBeenCalledWith(
      "list-1",
      "Nákup",
      "test-uid",
      "alice",
      "unknown@example.com",
    );
    expect(screen.getByTestId("error")).toHaveTextContent("");
  });

  it("surfaces the translated self-share error and does not call the service layer", async () => {
    render(
      <ListsProvider>
        <ShareListProbe listId="list-1" email="ALICE@example.com" />
      </ListsProvider>,
    );
    emitLists({ "list-1": { listName: "Nákup" } });

    await userEvent.click(screen.getByText("share"));

    expect(screen.getByTestId("error")).toHaveTextContent(
      "Zoznam nemôžete zdieľať sami so sebou.",
    );
    expect(createListInvite).not.toHaveBeenCalled();
  });
});

describe("ListsContext incomingListSends", () => {
  it("reflects the pending sends emitted by the subscription", () => {
    render(
      <ListsProvider>
        <IncomingListSendsProbe />
      </ListsProvider>,
    );
    emitLists({});
    emitIncomingListSends([
      { id: "send-1", listName: "Chalupa", fromNickname: "bob" },
    ]);

    expect(screen.getByText("Chalupa")).toBeInTheDocument();
  });
});

describe("ListsContext incomingListInvites", () => {
  it("reflects the pending invites emitted by the subscription", () => {
    render(
      <ListsProvider>
        <IncomingListInvitesProbe />
      </ListsProvider>,
    );
    emitLists({});
    emitIncomingListInvites([
      {
        id: "list-1_alice@example.com",
        listName: "Záhrada",
        fromNickname: "bob",
      },
    ]);

    expect(screen.getByText("Záhrada")).toBeInTheDocument();
  });

  it("declineListInvite forwards the invite id to the service layer", async () => {
    declineListInvite.mockResolvedValueOnce(undefined);

    render(
      <ListsProvider>
        <DeclineListInviteProbe inviteId="list-1_alice@example.com" />
      </ListsProvider>,
    );
    emitLists({});

    await userEvent.click(screen.getByText("decline invite"));

    expect(declineListInvite).toHaveBeenCalledWith("list-1_alice@example.com");
  });
});

describe("ListsContext sendList", () => {
  it("still creates a send for a mistyped address (there is no not-found path anymore)", async () => {
    createListSend.mockResolvedValueOnce("send-1");

    render(
      <ListsProvider>
        <SendListProbe
          listName="Nákup"
          items={[]}
          email="Unknown@Example.com"
        />
      </ListsProvider>,
    );
    emitLists({});

    await userEvent.click(screen.getByText("send"));

    expect(createListSend).toHaveBeenCalledWith(
      "test-uid",
      "alice",
      "unknown@example.com",
      "Nákup",
      [],
    );
    expect(screen.getByTestId("error")).toHaveTextContent("");
  });

  it("surfaces the translated self-share error and does not call the service layer", async () => {
    render(
      <ListsProvider>
        <SendListProbe listName="Nákup" items={[]} email="ALICE@example.com" />
      </ListsProvider>,
    );
    emitLists({});

    await userEvent.click(screen.getByText("send"));

    expect(screen.getByTestId("error")).toHaveTextContent(
      "Zoznam nemôžete zdieľať sami so sebou.",
    );
    expect(createListSend).not.toHaveBeenCalled();
  });

  it("calls the service layer with the sender's uid/nickname, the normalized email key, and the given snapshot", async () => {
    createListSend.mockResolvedValueOnce("send-1");
    const items = [{ text: "Mlieko", categoryName: null }];

    render(
      <ListsProvider>
        <SendListProbe
          listName="Nákup"
          items={items}
          email="  Carol@Example.com "
        />
      </ListsProvider>,
    );
    emitLists({});

    await userEvent.click(screen.getByText("send"));

    expect(createListSend).toHaveBeenCalledWith(
      "test-uid",
      "alice",
      "carol@example.com",
      "Nákup",
      items,
    );
  });
});

describe("ListsContext acceptListInvite", () => {
  it("forwards the invite id, list id and current user's uid to the service, alreadyMember=false when the list isn't in state", async () => {
    acceptListInvite.mockResolvedValueOnce(undefined);

    render(
      <ListsProvider>
        <AcceptListInviteProbe
          invite={{ id: "list-1_bob@example.com", listId: "list-1" }}
        />
      </ListsProvider>,
    );
    emitLists({});

    await userEvent.click(screen.getByText("accept invite"));

    expect(acceptListInvite).toHaveBeenCalledWith(
      "list-1_bob@example.com",
      "list-1",
      "test-uid",
      false,
    );
  });

  it("passes alreadyMember=true when the invited list is already in the user's lists", async () => {
    acceptListInvite.mockResolvedValueOnce(undefined);

    render(
      <ListsProvider>
        <AcceptListInviteProbe
          invite={{ id: "list-1_bob@example.com", listId: "list-1" }}
        />
      </ListsProvider>,
    );
    emitLists({ "list-1": { listName: "Nákup" } });

    await userEvent.click(screen.getByText("accept invite"));

    expect(acceptListInvite).toHaveBeenCalledWith(
      "list-1_bob@example.com",
      "list-1",
      "test-uid",
      true,
    );
  });
});

describe("ListsContext acceptListSend / declineListSend", () => {
  it("acceptListSend delegates to the service layer with the current user's uid", async () => {
    acceptListSend.mockResolvedValueOnce(undefined);
    const resolvedItems = [{ text: "Mlieko", categoryId: "cat-1" }];

    render(
      <ListsProvider>
        <AcceptListSendProbe
          sendId="send-1"
          resolvedItems={resolvedItems}
          listName="Nákup"
          listSlug="nakup"
        />
      </ListsProvider>,
    );
    emitLists({});

    await userEvent.click(screen.getByText("accept"));

    expect(acceptListSend).toHaveBeenCalledWith(
      "send-1",
      resolvedItems,
      "test-uid",
      "Nákup",
      "nakup",
    );
  });

  it("declineListSend delegates to the service layer", async () => {
    declineListSend.mockResolvedValueOnce(undefined);

    render(
      <ListsProvider>
        <DeclineListSendProbe sendId="send-1" />
      </ListsProvider>,
    );
    emitLists({});

    await userEvent.click(screen.getByText("decline"));

    expect(declineListSend).toHaveBeenCalledWith("send-1");
  });
});

describe("ListsContext restoreList", () => {
  it("delegates to the service layer with the current user's uid", async () => {
    createListWithItems.mockResolvedValueOnce("new-list-1");
    const items = [{ text: "Mlieko", categoryId: "cat-1", done: true }];

    render(
      <ListsProvider>
        <RestoreListProbe listName="Nákup" listSlug="nakup-2" items={items} />
      </ListsProvider>,
    );
    emitLists({});

    await userEvent.click(screen.getByText("restore"));

    expect(createListWithItems).toHaveBeenCalledWith(
      "test-uid",
      "Nákup",
      "nakup-2",
      items,
      undefined,
    );
  });
});

describe("ListsContext createList", () => {
  it("passes the given slug through to the service layer, without an email", async () => {
    render(
      <ListsProvider>
        <CreateListProbe />
      </ListsProvider>,
    );
    emitLists({});

    await userEvent.click(screen.getByText("create"));

    expect(createList).toHaveBeenCalledWith(
      "test-uid",
      "Nový zoznam",
      "novy-zoznam",
      undefined,
    );
  });
});

describe("ListsContext updateList", () => {
  it("forwards notesEnabled to the service layer", async () => {
    render(
      <ListsProvider>
        <UpdateListProbe />
      </ListsProvider>,
    );
    emitLists({ "list-1": { listName: "Nákup" } });

    await userEvent.click(screen.getByText("update list"));

    expect(updateList).toHaveBeenCalledWith("list-1", "Nákup", "nakup", false);
  });
});

describe("ListsContext setItemNotesEnabled", () => {
  it("calls updateItem with the current list id, item id, and notesEnabled field", async () => {
    render(
      <ListsProvider>
        <CanDeleteListProbe listId="list-1" listName="Nákup" />
        <SetItemNotesEnabledProbe itemId="item-1" />
      </ListsProvider>,
    );
    emitLists({ "list-1": { listName: "Nákup" } });
    await userEvent.click(screen.getByText("select"));

    await userEvent.click(screen.getByText("disable item notes"));

    expect(updateItem).toHaveBeenCalledWith("list-1", "item-1", {
      notesEnabled: false,
    });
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

    expect(createItem).toHaveBeenCalledWith(
      "list-1",
      "Maslo",
      "test-uid",
      undefined,
    );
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
  it("marks an item done, passing the current user's uid and nickname", async () => {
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
      "alice",
    );
  });

  it("marks an item undone, passing the current user's uid and nickname", async () => {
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
      "alice",
    );
  });

  it("markItemDone is a no-op when the profile has no nickname (e.g. an account mid-deletion)", async () => {
    useAuth.mockReturnValue({
      user: { uid: "test-uid", email: "alice@example.com" },
      profile: { accountDeletionRequestedAt: 123 },
    });

    render(
      <ListsProvider>
        <CanDeleteListProbe listId="list-1" listName="Nákup" />
        <MarkDoneProbe itemId="item-1" />
      </ListsProvider>,
    );
    emitLists({ "list-1": { listName: "Nákup" } });
    await userEvent.click(screen.getByText("select"));

    await userEvent.click(screen.getByText("mark done"));

    expect(markItemDone).not.toHaveBeenCalled();
  });

  it("markItemUndone is a no-op when the profile has no nickname (e.g. an account mid-deletion)", async () => {
    useAuth.mockReturnValue({
      user: { uid: "test-uid", email: "alice@example.com" },
      profile: { accountDeletionRequestedAt: 123 },
    });

    render(
      <ListsProvider>
        <CanDeleteListProbe listId="list-1" listName="Nákup" />
        <MarkUndoneProbe itemId="item-1" />
      </ListsProvider>,
    );
    emitLists({ "list-1": { listName: "Nákup" } });
    await userEvent.click(screen.getByText("select"));

    await userEvent.click(screen.getByText("mark undone"));

    expect(markItemUndone).not.toHaveBeenCalled();
  });
});

describe("ListsContext notes", () => {
  it("opens notes for an item, subscribes, and reflects incoming notes", async () => {
    render(
      <ListsProvider>
        <CanDeleteListProbe listId="list-1" listName="Nákup" />
        <NotesProbe itemId="item-1" />
      </ListsProvider>,
    );
    emitLists({ "list-1": { listName: "Nákup" } });
    await userEvent.click(screen.getByText("select"));

    await userEvent.click(screen.getByText("open notes"));

    expect(screen.getByTestId("openNotesItemId")).toHaveTextContent("item-1");
    expect(subscribeToNotes).toHaveBeenCalledWith(
      "list-1",
      "item-1",
      expect.any(Function),
      expect.any(Function),
    );

    emitNotes({ "note-1": { noteText: "Skús eshop X" } });

    expect(screen.getByTestId("noteCount")).toHaveTextContent("1");
  });

  it("closeNotes clears the open item and notes", async () => {
    render(
      <ListsProvider>
        <CanDeleteListProbe listId="list-1" listName="Nákup" />
        <NotesProbe itemId="item-1" />
      </ListsProvider>,
    );
    emitLists({ "list-1": { listName: "Nákup" } });
    await userEvent.click(screen.getByText("select"));
    await userEvent.click(screen.getByText("open notes"));
    emitNotes({ "note-1": { noteText: "Skús eshop X" } });

    await userEvent.click(screen.getByText("close notes"));

    expect(screen.getByTestId("openNotesItemId")).toHaveTextContent("null");
    expect(screen.getByTestId("noteCount")).toHaveTextContent("null");
  });

  it("addNote calls the service layer with the current list, open item, uid, and nickname", async () => {
    render(
      <ListsProvider>
        <CanDeleteListProbe listId="list-1" listName="Nákup" />
        <NotesProbe itemId="item-1" />
      </ListsProvider>,
    );
    emitLists({ "list-1": { listName: "Nákup" } });
    await userEvent.click(screen.getByText("select"));
    await userEvent.click(screen.getByText("open notes"));

    await userEvent.click(screen.getByText("add note"));

    expect(createNote).toHaveBeenCalledWith(
      "list-1",
      "item-1",
      "Skús eshop X",
      "test-uid",
      "alice",
    );
  });

  it("addNote is a no-op when the profile has no nickname (e.g. an account mid-deletion)", async () => {
    useAuth.mockReturnValue({
      user: { uid: "test-uid", email: "alice@example.com" },
      profile: { accountDeletionRequestedAt: 123 },
    });

    render(
      <ListsProvider>
        <CanDeleteListProbe listId="list-1" listName="Nákup" />
        <NotesProbe itemId="item-1" />
      </ListsProvider>,
    );
    emitLists({ "list-1": { listName: "Nákup" } });
    await userEvent.click(screen.getByText("select"));
    await userEvent.click(screen.getByText("open notes"));

    await userEvent.click(screen.getByText("add note"));

    expect(createNote).not.toHaveBeenCalled();
  });

  it("removeNote calls the service layer with the current list, open item, and note id", async () => {
    render(
      <ListsProvider>
        <CanDeleteListProbe listId="list-1" listName="Nákup" />
        <NotesProbe itemId="item-1" />
      </ListsProvider>,
    );
    emitLists({ "list-1": { listName: "Nákup" } });
    await userEvent.click(screen.getByText("select"));
    await userEvent.click(screen.getByText("open notes"));

    await userEvent.click(screen.getByText("remove note"));

    expect(deleteNote).toHaveBeenCalledWith("list-1", "item-1", "note-1");
  });

  it("closeNotes calls markNotesViewed with the current list/item/uid when the item has notes", async () => {
    render(
      <ListsProvider>
        <CanDeleteListProbe listId="list-1" listName="Nákup" />
        <NotesProbe itemId="item-1" />
      </ListsProvider>,
    );
    emitLists({ "list-1": { listName: "Nákup" } });
    await userEvent.click(screen.getByText("select"));
    await userEvent.click(screen.getByText("open notes"));
    emitNotes({ "note-1": { noteText: "Skús eshop X" } });

    await userEvent.click(screen.getByText("close notes"));

    expect(markNotesViewed).toHaveBeenCalledWith(
      "list-1",
      "item-1",
      "test-uid",
    );
  });

  it("closeNotes skips markNotesViewed when the item has no notes", async () => {
    render(
      <ListsProvider>
        <CanDeleteListProbe listId="list-1" listName="Nákup" />
        <NotesProbe itemId="item-1" />
      </ListsProvider>,
    );
    emitLists({ "list-1": { listName: "Nákup" } });
    await userEvent.click(screen.getByText("select"));
    await userEvent.click(screen.getByText("open notes"));
    emitNotes({});

    await userEvent.click(screen.getByText("close notes"));

    expect(markNotesViewed).not.toHaveBeenCalled();
  });

  it("markNotesUnreadAndClose calls markNotesUnread and clears local state without calling markNotesViewed", async () => {
    render(
      <ListsProvider>
        <CanDeleteListProbe listId="list-1" listName="Nákup" />
        <NotesProbe itemId="item-1" />
      </ListsProvider>,
    );
    emitLists({ "list-1": { listName: "Nákup" } });
    await userEvent.click(screen.getByText("select"));
    await userEvent.click(screen.getByText("open notes"));
    emitNotes({ "note-1": { noteText: "Skús eshop X" } });

    await userEvent.click(screen.getByText("mark unread"));

    expect(markNotesUnread).toHaveBeenCalledWith(
      "list-1",
      "item-1",
      "test-uid",
    );
    expect(markNotesViewed).not.toHaveBeenCalled();
    expect(screen.getByTestId("openNotesItemId")).toHaveTextContent("null");
    expect(screen.getByTestId("noteCount")).toHaveTextContent("null");
  });
});

function UnreadNoteItemsProbe() {
  const { unreadNoteItems, selectList, listsError } = useLists();
  return (
    <div>
      <button type="button" onClick={() => selectList("list-1", "Nákup")}>
        select list-1
      </button>
      <span data-testid="error">{listsError ?? ""}</span>
      <ul>
        {unreadNoteItems.map((entry) => (
          <li
            key={`${entry.listId}-${entry.itemId}`}
            data-testid="unread-entry"
          >
            {entry.listId}:{entry.itemId}:{entry.listName}:{entry.itemText}
          </li>
        ))}
      </ul>
    </div>
  );
}

describe("ListsContext unreadNoteItems", () => {
  it("subscribes to items for every list except the currently selected one", async () => {
    render(
      <ListsProvider>
        <UnreadNoteItemsProbe />
      </ListsProvider>,
    );
    emitLists({
      "list-1": { listName: "Nákup", ownerId: "test-uid", listSlug: "nakup" },
      "list-2": {
        listName: "Darčeky",
        ownerId: "test-uid",
        listSlug: "darceky",
      },
    });
    await userEvent.click(screen.getByText("select list-1"));

    // Called once for "list-1" (the existing current-list effect) and once
    // for "list-2" (the new other-lists effect) — never for "list-1" twice
    // as an "other" list.
    expect(subscribeToItems).toHaveBeenCalledWith(
      "list-2",
      expect.any(Function),
      expect.any(Function),
    );
    expect(subscribeToItems).not.toHaveBeenCalledWith(
      "list-1",
      expect.any(Function),
      expect.any(Function),
      expect.any(Function),
    );
  });

  it("does not surface listsError when an other-list items subscription errors, since it only feeds the best-effort unread-note badge", async () => {
    render(
      <ListsProvider>
        <UnreadNoteItemsProbe />
      </ListsProvider>,
    );
    emitLists({
      "list-1": { listName: "Nákup", ownerId: "test-uid", listSlug: "nakup" },
      "list-2": {
        listName: "Darčeky",
        ownerId: "test-uid",
        listSlug: "darceky",
      },
    });

    emitItemsErrorForList(
      "list-2",
      new Error("Missing or insufficient permissions."),
    );

    expect(screen.getByTestId("error")).toHaveTextContent("");
  });

  it("aggregates unread items from the current list and other lists, sorted by lastNoteAt descending", async () => {
    render(
      <ListsProvider>
        <UnreadNoteItemsProbe />
      </ListsProvider>,
    );
    emitLists({
      "list-1": { listName: "Nákup", ownerId: "test-uid", listSlug: "nakup" },
      "list-2": {
        listName: "Darčeky",
        ownerId: "test-uid",
        listSlug: "darceky",
      },
    });
    await userEvent.click(screen.getByText("select list-1"));

    emitItems({ "item-1": { listItemText: "Chlieb", lastNoteAt: 100 } });
    emitItemsForList("list-2", {
      "item-2": { listItemText: "Sviečka", lastNoteAt: 300 },
    });

    const rows = screen.getAllByTestId("unread-entry");
    expect(rows.map((r) => r.textContent)).toEqual([
      "list-2:item-2:Darčeky:Sviečka",
      "list-1:item-1:Nákup:Chlieb",
    ]);
  });

  it("excludes an item with no unread notes for this user", async () => {
    render(
      <ListsProvider>
        <UnreadNoteItemsProbe />
      </ListsProvider>,
    );
    emitLists({
      "list-1": { listName: "Nákup", ownerId: "test-uid", listSlug: "nakup" },
    });
    await userEvent.click(screen.getByText("select list-1"));
    emitItems({
      "item-1": {
        listItemText: "Chlieb",
        lastNoteAt: 100,
        notesViewedBy: { "test-uid": 150 },
      },
    });

    expect(screen.queryAllByTestId("unread-entry")).toHaveLength(0);
  });

  it("stops contributing entries for a list once it drops out of `lists` (e.g. the user is removed)", async () => {
    render(
      <ListsProvider>
        <UnreadNoteItemsProbe />
      </ListsProvider>,
    );
    emitLists({
      "list-1": { listName: "Nákup", ownerId: "test-uid", listSlug: "nakup" },
      "list-2": {
        listName: "Darčeky",
        ownerId: "test-uid",
        listSlug: "darceky",
      },
    });
    await userEvent.click(screen.getByText("select list-1"));
    emitItemsForList("list-2", {
      "item-2": { listItemText: "Sviečka", lastNoteAt: 300 },
    });
    expect(screen.getAllByTestId("unread-entry")).toHaveLength(1);

    emitLists({
      "list-1": { listName: "Nákup", ownerId: "test-uid", listSlug: "nakup" },
    });

    expect(screen.queryAllByTestId("unread-entry")).toHaveLength(0);
  });
});

describe("ListsContext copyItemToList / moveItemToList", () => {
  it("copyItemToList creates the item in the target list with the acting user's uid and the given categoryId", async () => {
    render(
      <ListsProvider>
        <CanDeleteListProbe listId="list-1" listName="Nákup" />
        <CopyOrMoveItemToListProbe
          itemId="item-1"
          targetListId="list-2"
          categoryId="cat-9"
        />
      </ListsProvider>,
    );
    emitLists({
      "list-1": { listName: "Nákup" },
      "list-2": { listName: "Darčeky" },
    });
    await userEvent.click(screen.getByText("select"));
    emitItems({ "item-1": { listItemText: "Mlieko", listItemDone: false } });

    await userEvent.click(screen.getByText("copy to list"));

    expect(createItem).toHaveBeenCalledWith(
      "list-2",
      "Mlieko",
      "test-uid",
      "cat-9",
    );
    expect(deleteItem).not.toHaveBeenCalled();
  });

  it("moveItemToList copies to the target list, then deletes the source item from currentListId", async () => {
    render(
      <ListsProvider>
        <CanDeleteListProbe listId="list-1" listName="Nákup" />
        <CopyOrMoveItemToListProbe
          itemId="item-1"
          targetListId="list-2"
          categoryId="cat-9"
        />
      </ListsProvider>,
    );
    emitLists({
      "list-1": { listName: "Nákup" },
      "list-2": { listName: "Darčeky" },
    });
    await userEvent.click(screen.getByText("select"));
    emitItems({ "item-1": { listItemText: "Mlieko", listItemDone: false } });

    await userEvent.click(screen.getByText("move to list"));

    expect(createItem).toHaveBeenCalledWith(
      "list-2",
      "Mlieko",
      "test-uid",
      "cat-9",
    );
    expect(deleteItem).toHaveBeenCalledWith("list-1", "item-1");
  });

  it("copyItemToList does nothing when the source item isn't in the currently-loaded items", async () => {
    render(
      <ListsProvider>
        <CanDeleteListProbe listId="list-1" listName="Nákup" />
        <CopyOrMoveItemToListProbe
          itemId="missing-item"
          targetListId="list-2"
          categoryId={undefined}
        />
      </ListsProvider>,
    );
    emitLists({
      "list-1": { listName: "Nákup" },
      "list-2": { listName: "Darčeky" },
    });
    await userEvent.click(screen.getByText("select"));
    emitItems({ "item-1": { listItemText: "Mlieko", listItemDone: false } });

    await userEvent.click(screen.getByText("copy to list"));

    expect(createItem).not.toHaveBeenCalled();
  });
});

describe("ListsContext counter lists", () => {
  async function renderCounterContext() {
    render(
      <ListsProvider>
        <CanDeleteListProbe listId="list-1" listName="Vitamíny" />
        <CounterProbe />
      </ListsProvider>,
    );
    emitLists({ "list-1": { listName: "Vitamíny", listType: "counter" } });
    await userEvent.click(screen.getByText("select"));
  }

  beforeEach(() => {
    createCounterItem.mockReset();
    updateCounterItem.mockReset();
    adjustItemCount.mockReset();
    resetItemCounts.mockReset();
    setItemDayCount.mockReset();
    updateItem.mockReset();
  });

  it("createList forwards the list type to the service", async () => {
    await renderCounterContext();

    await userEvent.click(screen.getByText("create counter list"));

    expect(createList).toHaveBeenCalledWith(
      "test-uid",
      "Vitamíny",
      "vitaminy",
      "counter",
    );
  });

  it("createCounterItem targets the selected list as the current user", async () => {
    await renderCounterContext();

    await userEvent.click(screen.getByText("create counter item"));

    expect(createCounterItem).toHaveBeenCalledWith(
      "list-1",
      "Vitamín D",
      "test-uid",
      undefined,
    );
  });

  it("adjustItemCount passes the day and the relative delta for the selected list", async () => {
    await renderCounterContext();

    await userEvent.click(screen.getByText("increment"));
    await userEvent.click(screen.getByText("decrement"));

    expect(adjustItemCount).toHaveBeenNthCalledWith(
      1,
      "list-1",
      "item-1",
      "2026-11-29",
      1,
    );
    expect(adjustItemCount).toHaveBeenNthCalledWith(
      2,
      "list-1",
      "item-1",
      "2026-11-29",
      -1,
    );
  });

  it("resetItemCount sets that day's count back to 0 (and writes nothing else)", async () => {
    await renderCounterContext();

    await userEvent.click(screen.getByText("reset count"));

    expect(setItemDayCount).toHaveBeenCalledWith(
      "list-1",
      "item-1",
      "2026-11-29",
      0,
    );
    expect(updateItem).not.toHaveBeenCalled();
  });

  it("resetAllItemCounts passes the selected list, the item ids and the day to the service", async () => {
    await renderCounterContext();

    await userEvent.click(screen.getByText("reset all counts"));

    expect(resetItemCounts).toHaveBeenCalledWith(
      "list-1",
      ["item-1", "item-2"],
      "2026-11-29",
    );
  });

  it("resetAllItemCounts does nothing when there is nothing to reset", async () => {
    await renderCounterContext();

    await userEvent.click(screen.getByText("reset all counts (none)"));

    expect(resetItemCounts).not.toHaveBeenCalled();
  });

  it("createCounterItem passes the category id through to the service", async () => {
    await renderCounterContext();

    await userEvent.click(screen.getByText("create categorised counter item"));

    expect(createCounterItem).toHaveBeenCalledWith(
      "list-1",
      "Vitamín D",
      "test-uid",
      "cat-1",
    );
  });

  it("updateCounterItem targets the selected list and passes the fields untouched (null clears the category)", async () => {
    await renderCounterContext();

    await userEvent.click(screen.getByText("update counter item"));

    expect(updateCounterItem).toHaveBeenCalledWith("list-1", "item-1", {
      listItemText: "Vitamín D3",
      categoryId: null,
    });
  });

  describe("items sync status", () => {
    async function renderSyncContext() {
      render(
        <ListsProvider>
          <CanDeleteListProbe listId="list-1" listName="Vitamíny" />
          <ItemsSyncProbe />
        </ListsProvider>,
      );
      emitLists({ "list-1": { listName: "Vitamíny", listType: "counter" } });
      await userEvent.click(screen.getByText("select"));
    }

    it("subscribes to the current list's items with metadata, and to other lists without it", async () => {
      render(
        <ListsProvider>
          <CanDeleteListProbe listId="list-1" listName="Vitamíny" />
        </ListsProvider>,
      );
      emitLists({
        "list-1": { listName: "Vitamíny" },
        "list-2": { listName: "Nákup" },
      });
      await userEvent.click(screen.getByText("select"));

      expect(subscribeToItems).toHaveBeenCalledWith(
        "list-1",
        expect.any(Function),
        expect.any(Function),
        { includeMetadata: true },
      );
      // the background subscription that feeds unread-note badges is unchanged
      expect(subscribeToItems).toHaveBeenCalledWith(
        "list-2",
        expect.any(Function),
        expect.any(Function),
      );
    });

    it("starts as synced, before anything has been reported", async () => {
      await renderSyncContext();

      expect(screen.getByTestId("pending")).toHaveTextContent("false");
      expect(screen.getByTestId("from-cache")).toHaveTextContent("false");
    });

    it("exposes writes still waiting on the server", async () => {
      await renderSyncContext();

      emitItemsWithMeta(
        { "item-1": { listItemText: "Vitamín D" } },
        { hasPendingWrites: true, fromCache: true },
      );

      expect(screen.getByTestId("pending")).toHaveTextContent("true");
      expect(screen.getByTestId("from-cache")).toHaveTextContent("true");
    });

    it("clears once the server has acknowledged them", async () => {
      await renderSyncContext();
      emitItemsWithMeta(
        { "item-1": { listItemText: "Vitamín D" } },
        { hasPendingWrites: true, fromCache: true },
      );

      emitItemsWithMeta(
        { "item-1": { listItemText: "Vitamín D" } },
        { hasPendingWrites: false, fromCache: false },
      );

      expect(screen.getByTestId("pending")).toHaveTextContent("false");
      expect(screen.getByTestId("from-cache")).toHaveTextContent("false");
    });

    it("treats a snapshot with no sync info (the mock backend) as synced", async () => {
      await renderSyncContext();
      emitItemsWithMeta(
        { "item-1": { listItemText: "Vitamín D" } },
        { hasPendingWrites: true, fromCache: true },
      );

      emitItems({ "item-1": { listItemText: "Vitamín D" } });

      expect(screen.getByTestId("pending")).toHaveTextContent("false");
    });
  });
});
