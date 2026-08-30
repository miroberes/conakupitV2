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
  getDocs: vi.fn(),
  deleteDoc: vi.fn(),
  setDoc: vi.fn(),
  writeBatch: vi.fn(),
  serverTimestamp: vi.fn(() => "SERVER_TIMESTAMP"),
  query: vi.fn((ref, ...clauses) => ({ ...ref, __clauses: clauses })),
  where: vi.fn((field, op, value) => ({ __type: "where", field, op, value })),
}));
vi.mock("../firebase", () => ({ getFirebaseDb: vi.fn(() => ({})) }));

import {
  getDocs,
  deleteDoc,
  doc,
  query,
  setDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { createListWithItems, deleteList } from "./lists.real";

function snapshot(docs) {
  return { forEach: (cb) => docs.forEach(cb) };
}

function docRef(path) {
  return { __type: "doc", path, id: path.split("/").pop() };
}

// Builds a fake items collection (with `notesByItem[id]` note counts) and
// wires `getDocs` to answer both the items query and each item's notes
// query, keyed by the collection path `lists.real.js` requests.
function seedItemsWithNotes(listId, notesByItem, inviteIds = []) {
  const itemIds = Object.keys(notesByItem);
  getDocs.mockImplementation(async (colRef) => {
    if (colRef.path === "listInvites") {
      return snapshot(
        inviteIds.map((id) => ({ id, ref: docRef(`listInvites/${id}`) })),
      );
    }
    if (colRef.path === `lists/${listId}/items`) {
      return snapshot(
        itemIds.map((id) => ({
          id,
          ref: docRef(`lists/${listId}/items/${id}`),
        })),
      );
    }
    const match = colRef.path.match(
      new RegExp(`^lists/${listId}/items/(.+)/notes$`),
    );
    if (match) {
      const [, itemId] = match;
      const noteCount = notesByItem[itemId];
      return snapshot(
        Array.from({ length: noteCount }, (_, i) => ({
          id: `note-${itemId}-${i}`,
          ref: docRef(`${colRef.path}/note-${itemId}-${i}`),
        })),
      );
    }
    throw new Error(`unexpected getDocs call for path "${colRef.path}"`);
  });
  return itemIds;
}

let callLog;
let batchCommits;

beforeEach(() => {
  callLog = [];
  batchCommits = [];
  writeBatch.mockReset();
  writeBatch.mockImplementation(() => {
    const deletedPaths = [];
    return {
      delete: (ref) => deletedPaths.push(ref.path),
      commit: vi.fn(async () => {
        batchCommits.push(deletedPaths);
        callLog.push({ type: "commit", count: deletedPaths.length });
      }),
    };
  });
  deleteDoc.mockReset();
  deleteDoc.mockImplementation(async (ref) => {
    callLog.push({ type: "deleteDoc", path: ref.path });
  });
  getDocs.mockReset();
});

describe("lists.real deleteList cascade", () => {
  it("deletes every item's notes, then every item, then the list doc last", async () => {
    seedItemsWithNotes("list-1", { "item-a": 1, "item-b": 2 });

    await deleteList("list-1", "owner-uid");

    const allDeletedPaths = batchCommits.flat();
    const noteDeletes = allDeletedPaths.filter((p) => p.includes("/notes/"));
    const itemDeletes = allDeletedPaths.filter((p) => !p.includes("/notes/"));
    expect(noteDeletes).toHaveLength(3);
    expect(itemDeletes.sort()).toEqual([
      "lists/list-1/items/item-a",
      "lists/list-1/items/item-b",
    ]);
    expect(callLog[callLog.length - 1]).toEqual({
      type: "deleteDoc",
      path: "lists/list-1",
    });
  });

  it("chunks note deletes across multiple batches to stay under the 500-op limit", async () => {
    seedItemsWithNotes("list-2", { "item-a": 300, "item-b": 300 });

    await deleteList("list-2", "owner-uid");

    const noteCommits = batchCommits.filter((paths) =>
      paths.every((p) => p.includes("/notes/")),
    );
    expect(noteCommits).toHaveLength(2);
    expect(noteCommits[0]).toHaveLength(500);
    expect(noteCommits[1]).toHaveLength(100);
  });

  it("deletes the list doc even when it has no items", async () => {
    seedItemsWithNotes("list-3", {});

    await deleteList("list-3", "owner-uid");

    expect(batchCommits).toHaveLength(0);
    expect(deleteDoc).toHaveBeenCalledWith({
      __type: "doc",
      path: "lists/list-3",
      id: "list-3",
    });
  });

  it("also deletes every pending listInvites doc for the list, before the list doc", async () => {
    seedItemsWithNotes("list-X", { "item-a": 0 }, [
      "list-X_a@x.com",
      "list-X_b@x.com",
    ]);

    await deleteList("list-X", "owner-uid");

    const allDeletedPaths = batchCommits.flat();
    expect(allDeletedPaths).toContain("listInvites/list-X_a@x.com");
    expect(allDeletedPaths).toContain("listInvites/list-X_b@x.com");
    expect(callLog[callLog.length - 1]).toEqual({
      type: "deleteDoc",
      path: "lists/list-X",
    });
  });

  it("scopes the listInvites cascade query by fromUid so the read rule permits it", async () => {
    seedItemsWithNotes("list-Y", { "item-a": 0 }, ["list-Y_a@x.com"]);

    await deleteList("list-Y", "owner-uid");

    expect(query).toHaveBeenCalledWith(
      expect.objectContaining({ path: "listInvites" }),
      { __type: "where", field: "listId", op: "==", value: "list-Y" },
      { __type: "where", field: "fromUid", op: "==", value: "owner-uid" },
    );
    expect(where).toHaveBeenCalledWith("fromUid", "==", "owner-uid");
  });
});

describe("lists.real createListWithItems", () => {
  let batchSets;

  beforeEach(() => {
    batchSets = [];
    setDoc.mockReset();
    setDoc.mockResolvedValue(undefined);
    writeBatch.mockReset();
    writeBatch.mockImplementation(() => ({
      set: (ref, fields) => batchSets.push({ path: ref.path, fields }),
      commit: vi.fn().mockResolvedValue(undefined),
    }));
  });

  it("creates the list via setDoc before batching the items, preserving each item's done state and omitting categoryId when uncategorized", async () => {
    doc.mockImplementationOnce(() => ({
      __type: "doc",
      path: "lists/new-list-1",
      id: "new-list-1",
    }));

    const listId = await createListWithItems("uid-1", "Nákup", "nakup", [
      { text: "Mlieko", categoryId: "cat-1", done: true },
      { text: "Chlieb", categoryId: null, done: false },
    ]);

    expect(listId).toBe("new-list-1");
    expect(setDoc).toHaveBeenCalledWith(
      expect.objectContaining({ path: "lists/new-list-1" }),
      expect.objectContaining({
        listName: "Nákup",
        listSlug: "nakup",
        ownerId: "uid-1",
        members: ["uid-1"],
        sharedWith: {},
      }),
    );
    expect(batchSets).toHaveLength(2);
    expect(batchSets[0].fields).toMatchObject({
      listItemText: "Mlieko",
      listItemDone: true,
      createdBy: "uid-1",
      categoryId: "cat-1",
    });
    expect(batchSets[1].fields).toMatchObject({
      listItemText: "Chlieb",
      listItemDone: false,
      createdBy: "uid-1",
    });
    expect(batchSets[1].fields.categoryId).toBeUndefined();
  });
});
