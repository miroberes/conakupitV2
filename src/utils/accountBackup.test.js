import { describe, expect, it } from "vitest";
import {
  InvalidBackupFileError,
  buildBackupPayload,
  parseBackupFile,
} from "./accountBackup";

describe("buildBackupPayload", () => {
  const categories = [
    { id: "cat-mliecne", name: "Mliečne", isSystem: false, createdBy: "u1" },
    { id: "cat-pekaren", name: "Pekáreň", isSystem: false, createdBy: "u1" },
    { id: "cat-system", name: "Ovocie", isSystem: true, createdBy: "admin" },
    { id: "cat-other", name: "Iné", isSystem: false, createdBy: "u2" },
  ];

  const lists = {
    "list-1": { listName: "Nákup", ownerId: "u1" },
    "list-2": { listName: "Zdieľaný", ownerId: "u2" },
  };

  const items = {
    "list-1": {
      "item-1": {
        listItemText: "Mlieko",
        listItemDone: true,
        categoryId: "cat-mliecne",
      },
      "item-2": { listItemText: "Chlieb", listItemDone: false },
    },
    "list-2": {
      "item-3": { listItemText: "Iný", listItemDone: false },
    },
  };

  it("filters to the owner's own lists only", () => {
    const payload = buildBackupPayload({
      lists,
      items,
      categories,
      ownerId: "u1",
    });
    expect(payload.lists).toHaveLength(1);
    expect(payload.lists[0].listName).toBe("Nákup");
  });

  it("maps done items and null-category items correctly", () => {
    const payload = buildBackupPayload({
      lists,
      items,
      categories,
      ownerId: "u1",
    });
    expect(payload.lists[0].items).toEqual([
      { text: "Mlieko", categoryName: "Mliečne", done: true },
      { text: "Chlieb", categoryName: null, done: false },
    ]);
  });

  it("includes the owner's own categories, excluding system and other users' categories, even when unused by any item", () => {
    const payload = buildBackupPayload({
      lists,
      items,
      categories: [
        ...categories,
        {
          id: "cat-unused",
          name: "Nepoužitá",
          isSystem: false,
          createdBy: "u1",
        },
      ],
      ownerId: "u1",
    });
    expect([...payload.categories].sort()).toEqual(
      ["Mliečne", "Nepoužitá", "Pekáreň"].sort(),
    );
  });

  it("stamps version 1 and a parseable ISO exportedAt timestamp", () => {
    const payload = buildBackupPayload({
      lists,
      items,
      categories,
      ownerId: "u1",
    });
    expect(payload.version).toBe(1);
    expect(new Date(payload.exportedAt).toISOString()).toBe(payload.exportedAt);
  });
});

describe("parseBackupFile", () => {
  const validRaw = JSON.stringify({
    version: 1,
    exportedAt: "2026-08-20T00:00:00.000Z",
    categories: ["Pekáreň"],
    lists: [{ listName: "Nákup", items: [] }],
  });

  it("accepts a well-formed v1 file", () => {
    const payload = parseBackupFile(validRaw);
    expect(payload.version).toBe(1);
    expect(payload.lists).toHaveLength(1);
  });

  it("rejects invalid JSON", () => {
    expect(() => parseBackupFile("not json")).toThrow(InvalidBackupFileError);
  });

  it("rejects a missing version", () => {
    const raw = JSON.stringify({ categories: [], lists: [] });
    expect(() => parseBackupFile(raw)).toThrow(InvalidBackupFileError);
  });

  it("rejects a mismatched version", () => {
    const raw = JSON.stringify({ version: 2, categories: [], lists: [] });
    expect(() => parseBackupFile(raw)).toThrow(InvalidBackupFileError);
  });

  it("rejects a non-array categories field", () => {
    const raw = JSON.stringify({ version: 1, categories: {}, lists: [] });
    expect(() => parseBackupFile(raw)).toThrow(InvalidBackupFileError);
  });

  it("rejects a non-array lists field", () => {
    const raw = JSON.stringify({ version: 1, categories: [], lists: {} });
    expect(() => parseBackupFile(raw)).toThrow(InvalidBackupFileError);
  });
});

describe("buildBackupPayload counter lists", () => {
  const ownerId = "u1";
  const lists = {
    a: { listName: "Nákup", ownerId, listType: undefined },
    b: { listName: "Vitamíny", ownerId, listType: "counter" },
  };
  const items = {
    a: { i1: { listItemText: "Mlieko", listItemDone: true } },
    b: {
      i2: {
        listItemText: "Vitamín D",
        listItemDone: false,
        history: { "2026-11-28": 2, "2026-11-29": 7 },
      },
      i3: { listItemText: "Horčík", listItemDone: false },
    },
  };

  it("exports listType and each item's dose history for counter lists only", () => {
    const payload = buildBackupPayload({
      lists,
      items,
      categories: [],
      ownerId,
    });
    const [shopping, counter] = payload.lists;

    expect(shopping).not.toHaveProperty("listType");
    expect(shopping.items[0]).not.toHaveProperty("history");
    expect(counter.listType).toBe("counter");
    expect(counter.items.map((i) => i.history)).toEqual([
      { "2026-11-28": 2, "2026-11-29": 7 },
      {},
    ]);
  });

  it("drops malformed history entries instead of exporting them", () => {
    const payload = buildBackupPayload({
      lists: { b: lists.b },
      items: {
        b: {
          i: {
            listItemText: "Vitamín D",
            history: {
              "2026-11-29": 3,
              "not-a-date": 4,
              "2026-02-30": 1,
              "2026-11-28": -2,
              "2026-11-27": 1.5,
              "2026-11-26": 0,
            },
          },
        },
      },
      categories: [],
      ownerId,
    });

    expect(payload.lists[0].items[0].history).toEqual({ "2026-11-29": 3 });
  });

  it("exports a supplement's category by name, alongside its history", () => {
    const payload = buildBackupPayload({
      lists: { b: lists.b },
      items: {
        b: {
          i: {
            listItemText: "Vitamín D",
            categoryId: "cat-vit",
            history: { "2026-11-29": 3 },
          },
          j: { listItemText: "Horčík" },
        },
      },
      categories: [{ id: "cat-vit", name: "Vitamíny", createdBy: ownerId }],
      ownerId,
    });

    const [categorised, plain] = payload.lists[0].items;
    expect(categorised).toMatchObject({
      text: "Vitamín D",
      categoryName: "Vitamíny",
      history: { "2026-11-29": 3 },
    });
    expect(plain.categoryName).toBeNull();
  });
});
