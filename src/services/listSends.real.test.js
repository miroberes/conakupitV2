import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("firebase/firestore", () => ({
  collection: vi.fn((db, ...segments) => ({
    __type: "collection",
    path: segments.join("/"),
  })),
  doc: vi.fn((db, ...segments) => {
    const path = segments.length
      ? segments.join("/")
      : `auto/auto-${Math.random()}`;
    return { __type: "doc", path, id: path.split("/").pop() };
  }),
  addDoc: vi.fn(),
  setDoc: vi.fn(),
  updateDoc: vi.fn(),
  writeBatch: vi.fn(),
  query: vi.fn((...args) => args),
  where: vi.fn(),
  onSnapshot: vi.fn(),
  serverTimestamp: vi.fn(() => "SERVER_TIMESTAMP"),
}));
vi.mock("../firebase", () => ({ getFirebaseDb: vi.fn(() => ({})) }));

import {
  addDoc,
  doc,
  onSnapshot,
  setDoc,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import {
  acceptListSend,
  createListSend,
  declineListSend,
  subscribeToIncomingListSends,
} from "./listSends.real";

describe("listSends.real createListSend/declineListSend", () => {
  it("createListSend addDocs a pending send with the given fields", async () => {
    addDoc.mockResolvedValueOnce({ id: "send-1" });

    const id = await createListSend(
      "uid-from",
      "alice",
      "bob@example.com",
      "Nákup",
      [{ text: "Mlieko", categoryName: null }],
    );

    expect(id).toBe("send-1");
    expect(addDoc).toHaveBeenCalledWith(
      expect.objectContaining({ path: "listSends" }),
      expect.objectContaining({
        fromUid: "uid-from",
        fromNickname: "alice",
        toEmailKey: "bob@example.com",
        listName: "Nákup",
        items: [{ text: "Mlieko", categoryName: null }],
        status: "pending",
        respondedAt: null,
      }),
    );
  });

  it("declineListSend updates status and respondedAt only", async () => {
    await declineListSend("send-1");

    expect(updateDoc).toHaveBeenCalledWith(
      expect.objectContaining({ path: "listSends/send-1" }),
      { status: "declined", respondedAt: "SERVER_TIMESTAMP" },
    );
  });
});

describe("listSends.real subscribeToIncomingListSends", () => {
  it("returns sends sorted by createdAt ascending", () => {
    const onNext = vi.fn();
    const onError = vi.fn();

    // Mock snapshot with out-of-order docs
    const mockSnapshot = {
      docs: [
        {
          id: "send-3",
          data: () => ({
            toEmailKey: "user-1",
            status: "pending",
            createdAt: { toMillis: () => 30000 },
          }),
        },
        {
          id: "send-1",
          data: () => ({
            toEmailKey: "user-1",
            status: "pending",
            createdAt: { toMillis: () => 10000 },
          }),
        },
        {
          id: "send-2",
          data: () => ({
            toEmailKey: "user-1",
            status: "pending",
            createdAt: { toMillis: () => 20000 },
          }),
        },
      ],
    };

    onSnapshot.mockImplementation((query, callback) => {
      callback(mockSnapshot);
      return vi.fn(); // unsubscribe function
    });

    subscribeToIncomingListSends("user@example.com", onNext, onError);

    const calls = onNext.mock.calls[0][0];
    expect(calls).toHaveLength(3);
    expect(calls[0].id).toBe("send-1");
    expect(calls[1].id).toBe("send-2");
    expect(calls[2].id).toBe("send-3");
  });

  it("handles Timestamp objects with toMillis method", () => {
    const onNext = vi.fn();
    const onError = vi.fn();

    const timestamp1 = { toMillis: () => 100 };
    const timestamp2 = { toMillis: () => 50 };

    const mockSnapshot = {
      docs: [
        {
          id: "send-1",
          data: () => ({
            toEmailKey: "user-1",
            status: "pending",
            createdAt: timestamp1,
          }),
        },
        {
          id: "send-2",
          data: () => ({
            toEmailKey: "user-1",
            status: "pending",
            createdAt: timestamp2,
          }),
        },
      ],
    };

    onSnapshot.mockImplementation((query, callback) => {
      callback(mockSnapshot);
      return vi.fn();
    });

    subscribeToIncomingListSends("user@example.com", onNext, onError);

    const calls = onNext.mock.calls[0][0];
    expect(calls[0].id).toBe("send-2");
    expect(calls[1].id).toBe("send-1");
  });
});

describe("listSends.real acceptListSend", () => {
  let batchSets;
  let batchUpdates;

  beforeEach(() => {
    batchSets = [];
    batchUpdates = [];
    setDoc.mockReset();
    setDoc.mockResolvedValue(undefined);
    writeBatch.mockReset();
    writeBatch.mockImplementation(() => ({
      set: (ref, fields) => batchSets.push({ path: ref.path, fields }),
      update: (ref, fields) => batchUpdates.push({ path: ref.path, fields }),
      commit: vi.fn().mockResolvedValue(undefined),
    }));
  });

  it("creates the list via setDoc before batching the items and the send update", async () => {
    doc.mockImplementationOnce(() => ({
      __type: "doc",
      path: "lists/new-list-1",
      id: "new-list-1",
    }));

    const listId = await acceptListSend(
      "send-1",
      [
        { text: "Mlieko", categoryId: "cat-1" },
        { text: "Baterka", categoryId: null },
      ],
      "uid-recipient",
      "Nákup",
      "nakup",
    );

    expect(listId).toBe("new-list-1");
    expect(setDoc).toHaveBeenCalledWith(
      expect.objectContaining({ path: "lists/new-list-1" }),
      expect.objectContaining({
        listName: "Nákup",
        listSlug: "nakup",
        ownerId: "uid-recipient",
        members: ["uid-recipient"],
        sharedWith: {},
      }),
    );
    expect(batchSets).toHaveLength(2);
    expect(batchSets[0].fields).toMatchObject({
      listItemText: "Mlieko",
      createdBy: "uid-recipient",
      categoryId: "cat-1",
    });
    expect(batchSets[1].fields).toMatchObject({ listItemText: "Baterka" });
    expect(batchSets[1].fields.categoryId).toBeUndefined();
    expect(batchUpdates).toEqual([
      {
        path: "listSends/send-1",
        fields: { status: "accepted", respondedAt: "SERVER_TIMESTAMP" },
      },
    ]);
  });
});
