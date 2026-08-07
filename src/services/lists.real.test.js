import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("firebase/firestore", () => ({
  collection: vi.fn((db, ...segments) => ({
    __type: "collection",
    path: segments.join("/"),
  })),
  doc: vi.fn((db, ...segments) => ({
    __type: "doc",
    path: segments.join("/"),
  })),
  getDocs: vi.fn(),
  deleteDoc: vi.fn(),
  writeBatch: vi.fn(),
}));
vi.mock("../firebase", () => ({ getFirebaseDb: vi.fn(() => ({})) }));

import { getDocs, deleteDoc, writeBatch } from "firebase/firestore";
import { deleteList } from "./lists.real";

function snapshot(docs) {
  return { forEach: (cb) => docs.forEach(cb) };
}

function docRef(path) {
  return { __type: "doc", path };
}

// Builds a fake items collection (with `notesByItem[id]` note counts) and
// wires `getDocs` to answer both the items query and each item's notes
// query, keyed by the collection path `lists.real.js` requests.
function seedItemsWithNotes(listId, notesByItem) {
  const itemIds = Object.keys(notesByItem);
  getDocs.mockImplementation(async (colRef) => {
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

    await deleteList("list-1");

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

    await deleteList("list-2");

    const noteCommits = batchCommits.filter((paths) =>
      paths.every((p) => p.includes("/notes/")),
    );
    expect(noteCommits).toHaveLength(2);
    expect(noteCommits[0]).toHaveLength(500);
    expect(noteCommits[1]).toHaveLength(100);
  });

  it("deletes the list doc even when it has no items", async () => {
    seedItemsWithNotes("list-3", {});

    await deleteList("list-3");

    expect(batchCommits).toHaveLength(0);
    expect(deleteDoc).toHaveBeenCalledWith({
      __type: "doc",
      path: "lists/list-3",
    });
  });
});
