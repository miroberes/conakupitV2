import { describe, expect, it } from "vitest";
import computeUnreadNoteItems from "./computeUnreadNoteItems";

const UID = "alice-uid";

describe("computeUnreadNoteItems", () => {
  it("returns an empty array when there are no lists", () => {
    expect(
      computeUnreadNoteItems({
        lists: null,
        items: null,
        otherListsItems: {},
        currentListId: null,
        uid: UID,
      }),
    ).toEqual([]);
  });

  it("returns an empty array when there is no signed-in user", () => {
    expect(
      computeUnreadNoteItems({
        lists: { "list-1": { listName: "Nákup", ownerId: UID } },
        items: {},
        otherListsItems: {},
        currentListId: "list-1",
        uid: null,
      }),
    ).toEqual([]);
  });

  it("uses `items` (not `otherListsItems`) for the currently open list", () => {
    const result = computeUnreadNoteItems({
      lists: {
        "list-1": { listName: "Nákup", ownerId: UID, listSlug: "nakup" },
      },
      items: {
        "item-1": { listItemText: "Chlieb", lastNoteAt: 100 },
      },
      otherListsItems: { "list-1": { "item-1": { listItemText: "Chlieb" } } },
      currentListId: "list-1",
      uid: UID,
    });
    expect(result).toEqual([
      {
        listId: "list-1",
        ownerId: UID,
        listSlug: "nakup",
        listName: "Nákup",
        itemId: "item-1",
        itemText: "Chlieb",
        lastNoteAt: 100,
      },
    ]);
  });

  it("uses otherListsItems for every list except the current one", () => {
    const result = computeUnreadNoteItems({
      lists: {
        "list-1": { listName: "Nákup", ownerId: UID, listSlug: "nakup" },
        "list-2": {
          listName: "Drogéria",
          ownerId: "bob-uid",
          listSlug: "drogeria",
        },
      },
      items: { "item-1": { listItemText: "Chlieb", lastNoteAt: 50 } },
      otherListsItems: {
        "list-2": { "item-2": { listItemText: "Šampón", lastNoteAt: 200 } },
      },
      currentListId: "list-1",
      uid: UID,
    });
    expect(result.map((r) => r.itemId)).toEqual(["item-2", "item-1"]);
  });

  it("falls back to a slugified list name when listSlug is absent", () => {
    const result = computeUnreadNoteItems({
      lists: { "list-1": { listName: "Nákup", ownerId: UID } },
      items: { "item-1": { listItemText: "Chlieb", lastNoteAt: 100 } },
      otherListsItems: {},
      currentListId: "list-1",
      uid: UID,
    });
    expect(result[0].listSlug).toBe("nakup");
  });

  it("excludes items with no unread notes for this user", () => {
    const result = computeUnreadNoteItems({
      lists: {
        "list-1": { listName: "Nákup", ownerId: UID, listSlug: "nakup" },
      },
      items: {
        "item-1": {
          listItemText: "Chlieb",
          lastNoteAt: 100,
          notesViewedBy: { [UID]: 150 },
        },
      },
      otherListsItems: {},
      currentListId: "list-1",
      uid: UID,
    });
    expect(result).toEqual([]);
  });

  it("sorts results by lastNoteAt descending across lists", () => {
    const result = computeUnreadNoteItems({
      lists: {
        "list-1": { listName: "Nákup", ownerId: UID, listSlug: "nakup" },
        "list-2": { listName: "Darčeky", ownerId: UID, listSlug: "darceky" },
      },
      items: { "item-1": { listItemText: "Chlieb", lastNoteAt: 100 } },
      otherListsItems: {
        "list-2": { "item-2": { listItemText: "Sviečka", lastNoteAt: 300 } },
      },
      currentListId: "list-1",
      uid: UID,
    });
    expect(result.map((r) => r.itemId)).toEqual(["item-2", "item-1"]);
  });

  it("handles Firestore Timestamp-like lastNoteAt values when sorting", () => {
    const result = computeUnreadNoteItems({
      lists: {
        "list-1": { listName: "Nákup", ownerId: UID, listSlug: "nakup" },
        "list-2": { listName: "Darčeky", ownerId: UID, listSlug: "darceky" },
      },
      items: {
        "item-1": {
          listItemText: "Chlieb",
          lastNoteAt: { toMillis: () => 100 },
        },
      },
      otherListsItems: {
        "list-2": {
          "item-2": {
            listItemText: "Sviečka",
            lastNoteAt: { toMillis: () => 300 },
          },
        },
      },
      currentListId: "list-1",
      uid: UID,
    });
    expect(result.map((r) => r.itemId)).toEqual(["item-2", "item-1"]);
  });

  it("skips a list whose items map (current or other) is not yet loaded", () => {
    const result = computeUnreadNoteItems({
      lists: {
        "list-1": { listName: "Nákup", ownerId: UID, listSlug: "nakup" },
        "list-2": { listName: "Darčeky", ownerId: UID, listSlug: "darceky" },
      },
      items: { "item-1": { listItemText: "Chlieb", lastNoteAt: 100 } },
      otherListsItems: {},
      currentListId: "list-1",
      uid: UID,
    });
    expect(result.map((r) => r.itemId)).toEqual(["item-1"]);
  });
});
