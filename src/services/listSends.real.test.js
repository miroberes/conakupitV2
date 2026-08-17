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
  orderBy: vi.fn(),
  onSnapshot: vi.fn(),
  serverTimestamp: vi.fn(() => "SERVER_TIMESTAMP"),
}));
vi.mock("../firebase", () => ({ getFirebaseDb: vi.fn(() => ({})) }));

import { addDoc, doc, setDoc, updateDoc, writeBatch } from "firebase/firestore";
import {
  acceptListSend,
  createListSend,
  declineListSend,
} from "./listSends.real";

describe("listSends.real createListSend/declineListSend", () => {
  it("createListSend addDocs a pending send with the given fields", async () => {
    addDoc.mockResolvedValueOnce({ id: "send-1" });

    const id = await createListSend("uid-from", "alice", "uid-to", "Nákup", [
      { text: "Mlieko", categoryName: null },
    ]);

    expect(id).toBe("send-1");
    expect(addDoc).toHaveBeenCalledWith(
      expect.objectContaining({ path: "listSends" }),
      expect.objectContaining({
        fromUid: "uid-from",
        fromNickname: "alice",
        toUid: "uid-to",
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
