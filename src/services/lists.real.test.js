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
  getDocs: vi.fn(),
  deleteDoc: vi.fn(),
  increment: vi.fn((n) => ({ __type: "increment", n })),
  deleteField: vi.fn(() => ({ __type: "deleteField" })),
  FieldPath: class FieldPath {
    constructor(...segments) {
      this.segments = segments;
    }
  },
  setDoc: vi.fn(),
  updateDoc: vi.fn(),
  writeBatch: vi.fn(),
  serverTimestamp: vi.fn(() => "SERVER_TIMESTAMP"),
  query: vi.fn((ref, ...clauses) => ({ ...ref, __clauses: clauses })),
  orderBy: vi.fn((field) => ({ __type: "orderBy", field })),
  onSnapshot: vi.fn(),
  where: vi.fn((field, op, value) => ({ __type: "where", field, op, value })),
}));
vi.mock("../firebase", () => ({ getFirebaseDb: vi.fn(() => ({})) }));

import {
  addDoc,
  onSnapshot,
  getDocs,
  deleteDoc,
  doc,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import {
  adjustItemCount,
  createCounterItem,
  createList,
  createListWithItems,
  deleteList,
  resetItemCounts,
  setItemDayCount,
  subscribeToItems,
  updateCounterItem,
} from "./lists.real";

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

describe("lists.real counter lists", () => {
  beforeEach(() => {
    addDoc.mockReset();
    addDoc.mockResolvedValue(undefined);
    updateDoc.mockReset();
    updateDoc.mockResolvedValue(undefined);
  });

  it("createList writes listType only for counter lists, so shopping lists keep the legacy shape", async () => {
    await createList("uid-1", "Vitamíny", "vitaminy", "counter");
    await createList("uid-1", "Nákup", "nakup", "shopping");
    await createList("uid-1", "Chalupa", "chalupa");

    expect(addDoc.mock.calls[0][1]).toMatchObject({
      listName: "Vitamíny",
      listType: "counter",
    });
    expect(addDoc.mock.calls[1][1]).not.toHaveProperty("listType");
    expect(addDoc.mock.calls[2][1]).not.toHaveProperty("listType");
  });

  it("createCounterItem creates an item with an empty dose history and never marks it done", async () => {
    await createCounterItem("list-1", "Vitamín D", "uid-1");

    expect(addDoc).toHaveBeenCalledWith(
      expect.objectContaining({ path: "lists/list-1/items" }),
      expect.objectContaining({
        listItemText: "Vitamín D",
        listItemDone: false,
        createdBy: "uid-1",
        history: {},
      }),
    );
    expect(addDoc.mock.calls[0][1]).not.toHaveProperty("count");
  });

  it("createCounterItem stores the category when one is given, using the same field as shopping items", async () => {
    await createCounterItem("list-1", "Vitamín D", "uid-1", "cat-vitaminy");

    expect(addDoc.mock.calls[0][1]).toMatchObject({
      listItemText: "Vitamín D",
      categoryId: "cat-vitaminy",
    });
  });

  it("createCounterItem leaves the field out entirely when there is no category", async () => {
    await createCounterItem("list-1", "Vitamín D", "uid-1");
    await createCounterItem("list-1", "Zinok", "uid-1", undefined);
    await createCounterItem("list-1", "Horčík", "uid-1", "");

    addDoc.mock.calls.forEach(([, fields]) =>
      expect(fields).not.toHaveProperty("categoryId"),
    );
  });

  describe("updateCounterItem", () => {
    const itemRef = expect.objectContaining({
      path: "lists/list-1/items/item-1",
    });

    it("changes only the name when only the name is given (category and doses untouched)", async () => {
      await updateCounterItem("list-1", "item-1", {
        listItemText: "Vitamín D3",
      });

      expect(updateDoc).toHaveBeenCalledTimes(1);
      expect(updateDoc).toHaveBeenCalledWith(itemRef, {
        listItemText: "Vitamín D3",
      });
    });

    it("sets the category when given an id", async () => {
      await updateCounterItem("list-1", "item-1", { categoryId: "cat-1" });

      expect(updateDoc).toHaveBeenCalledWith(itemRef, { categoryId: "cat-1" });
    });

    it("clears the category by REMOVING the field, never by storing null", async () => {
      await updateCounterItem("list-1", "item-1", { categoryId: null });

      expect(updateDoc).toHaveBeenCalledWith(itemRef, {
        categoryId: { __type: "deleteField" },
      });
    });

    it("applies a name and a category change in one atomic write", async () => {
      await updateCounterItem("list-1", "item-1", {
        listItemText: "Vitamín D3",
        categoryId: "cat-1",
      });

      expect(updateDoc).toHaveBeenCalledTimes(1);
      expect(updateDoc).toHaveBeenCalledWith(itemRef, {
        listItemText: "Vitamín D3",
        categoryId: "cat-1",
      });
    });

    it("never writes fields it was not given (no accidental history or count writes)", async () => {
      await updateCounterItem("list-1", "item-1", { categoryId: "cat-1" });

      const written = updateDoc.mock.calls[0][1];
      expect(Object.keys(written)).toEqual(["categoryId"]);
    });
  });

  it("adjustItemCount atomically increments only the given day's field", async () => {
    await adjustItemCount("list-1", "item-1", "2026-11-29", 1);
    await adjustItemCount("list-1", "item-1", "2026-11-29", -1);

    const [first, second] = updateDoc.mock.calls;
    expect(first[0]).toEqual(
      expect.objectContaining({ path: "lists/list-1/items/item-1" }),
    );
    // history.<date> as ONE path segment each, so the date's dashes are not
    // mistaken for syntax and no other day is written
    expect(first[1].segments).toEqual(["history", "2026-11-29"]);
    expect(first[2]).toEqual({ __type: "increment", n: 1 });
    expect(second[1].segments).toEqual(["history", "2026-11-29"]);
    expect(second[2]).toEqual({ __type: "increment", n: -1 });
  });

  it("setItemDayCount writes an absolute value to only that day's field", async () => {
    await setItemDayCount("list-1", "item-1", "2026-11-28", 0);

    const [call] = updateDoc.mock.calls;
    expect(call[0]).toEqual(
      expect.objectContaining({ path: "lists/list-1/items/item-1" }),
    );
    expect(call[1].segments).toEqual(["history", "2026-11-28"]);
    expect(call[2]).toBe(0);
  });

  it("createListWithItems restores a counter list's type and dose history, defaulting to an empty history", async () => {
    const batchSets = [];
    setDoc.mockReset();
    setDoc.mockResolvedValue(undefined);
    writeBatch.mockReset();
    writeBatch.mockImplementation(() => ({
      set: (ref, fields) => batchSets.push(fields),
      commit: vi.fn().mockResolvedValue(undefined),
    }));

    await createListWithItems(
      "uid-1",
      "Vitamíny",
      "vitaminy",
      [
        {
          text: "Vitamín D",
          done: false,
          history: { "2026-11-28": 2, "2026-11-29": 1 },
        },
        { text: "Horčík", done: false },
      ],
      "counter",
    );

    expect(setDoc.mock.calls[0][1]).toMatchObject({ listType: "counter" });
    expect(batchSets[0].history).toEqual({ "2026-11-28": 2, "2026-11-29": 1 });
    expect(batchSets[1].history).toEqual({});
  });

  it("createListWithItems leaves shopping lists without listType or history", async () => {
    const batchSets = [];
    setDoc.mockReset();
    setDoc.mockResolvedValue(undefined);
    writeBatch.mockReset();
    writeBatch.mockImplementation(() => ({
      set: (ref, fields) => batchSets.push(fields),
      commit: vi.fn().mockResolvedValue(undefined),
    }));

    await createListWithItems("uid-1", "Nákup", "nakup", [
      { text: "Mlieko", done: false, history: { "2026-11-29": 5 } },
    ]);

    expect(setDoc.mock.calls[0][1]).not.toHaveProperty("listType");
    expect(batchSets[0]).not.toHaveProperty("history");
  });
});

describe("lists.real resetItemCounts", () => {
  let batches;

  beforeEach(() => {
    batches = [];
    writeBatch.mockReset();
    writeBatch.mockImplementation(() => {
      const batch = {
        updates: [],
        update: (ref, fieldPath, value) =>
          batch.updates.push({
            path: ref.path,
            field: fieldPath.segments,
            value,
          }),
        commit: vi.fn().mockResolvedValue(undefined),
      };
      batches.push(batch);
      return batch;
    });
  });

  it("zeroes only the given day on exactly the given items, in a single batch", async () => {
    await resetItemCounts("list-1", ["a", "b"], "2026-11-29");

    expect(batches).toHaveLength(1);
    expect(batches[0].updates).toEqual([
      {
        path: "lists/list-1/items/a",
        field: ["history", "2026-11-29"],
        value: 0,
      },
      {
        path: "lists/list-1/items/b",
        field: ["history", "2026-11-29"],
        value: 0,
      },
    ]);
    expect(batches[0].commit).toHaveBeenCalledTimes(1);
  });

  it("chunks across batches to stay under the 500-write limit", async () => {
    const ids = Array.from({ length: 1001 }, (_, i) => `item-${i}`);

    await resetItemCounts("list-1", ids, "2026-11-29");

    expect(batches.map((b) => b.updates.length)).toEqual([500, 500, 1]);
    batches.forEach((b) => expect(b.commit).toHaveBeenCalledTimes(1));
  });

  it("writes nothing when given no items", async () => {
    await resetItemCounts("list-1", [], "2026-11-29");

    expect(batches).toHaveLength(0);
  });
});

describe("lists.real subscribeToItems", () => {
  const snapshot = (docs, metadata) => ({
    metadata,
    forEach: (fn) => docs.forEach(([id, data]) => fn({ id, data: () => data })),
  });

  beforeEach(() => {
    onSnapshot.mockReset();
    onSnapshot.mockReturnValue("unsubscribe-fn");
  });

  it("by default listens exactly as before (no metadata-only events), so other callers are unaffected", () => {
    const onNext = vi.fn();
    const onError = vi.fn();

    subscribeToItems("list-1", onNext, onError);

    expect(onSnapshot).toHaveBeenCalledTimes(1);
    const args = onSnapshot.mock.calls[0];
    expect(args).toHaveLength(3);
    expect(args[0].path).toBe("lists/list-1/items");
    expect(args[1]).toEqual(expect.any(Function));
    expect(args[2]).toBe(onError);
  });

  it("with includeMetadata, also fires on metadata-only changes (how a server acknowledgement is noticed)", () => {
    const onError = vi.fn();

    subscribeToItems("list-1", vi.fn(), onError, { includeMetadata: true });

    const args = onSnapshot.mock.calls[0];
    expect(args).toHaveLength(4);
    expect(args[1]).toEqual({ includeMetadataChanges: true });
    expect(args[2]).toEqual(expect.any(Function));
    expect(args[3]).toBe(onError);
  });

  it("returns the unsubscribe function", () => {
    expect(subscribeToItems("list-1", vi.fn(), vi.fn())).toBe("unsubscribe-fn");
  });

  it("hands over the items keyed by id, plus whether they are still waiting on the server", () => {
    const onNext = vi.fn();
    subscribeToItems("list-1", onNext, vi.fn(), { includeMetadata: true });
    const handleSnapshot = onSnapshot.mock.calls[0][2];

    handleSnapshot(
      snapshot(
        [
          ["a", { listItemText: "Vitamín D", history: { "2026-12-03": 2 } }],
          ["b", { listItemText: "Zinok" }],
        ],
        { hasPendingWrites: true, fromCache: true },
      ),
    );

    expect(onNext).toHaveBeenCalledWith(
      {
        a: { listItemText: "Vitamín D", history: { "2026-12-03": 2 } },
        b: { listItemText: "Zinok" },
      },
      { hasPendingWrites: true, fromCache: true },
    );
  });

  it("reports a confirmed, up-to-date snapshot as not pending and not from cache", () => {
    const onNext = vi.fn();
    subscribeToItems("list-1", onNext, vi.fn(), { includeMetadata: true });
    const handleSnapshot = onSnapshot.mock.calls[0][2];

    handleSnapshot(
      snapshot([["a", { listItemText: "Vitamín D" }]], {
        hasPendingWrites: false,
        fromCache: false,
      }),
    );

    expect(onNext.mock.calls[0][1]).toEqual({
      hasPendingWrites: false,
      fromCache: false,
    });
  });
});
