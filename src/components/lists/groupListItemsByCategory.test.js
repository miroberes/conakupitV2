import { describe, expect, it } from "vitest";
import groupListItemsByCategory from "./groupListItemsByCategory";

const CATEGORIES = [
  { id: "cat-1", name: "Mliečne", createdBy: "alice", isSystem: false },
  { id: "cat-2", name: "Pekáreň", createdBy: "alice", isSystem: false },
  { id: "cat-3", name: "Novinky", createdBy: "admin", isSystem: true },
];

describe("groupListItemsByCategory", () => {
  it("groups an item under its categoryId's category", () => {
    const items = {
      item1: {
        listItemText: "Mlieko",
        listItemDone: false,
        categoryId: "cat-1",
      },
    };

    const groups = groupListItemsByCategory(items, CATEGORIES, "Nezaradené");

    expect(groups).toEqual([
      {
        categoryName: "Mliečne",
        categoryId: "cat-1",
        entries: [{ id: "item1", item: items.item1 }],
      },
    ]);
  });

  it("buckets an item with no categoryId under the uncategorized label", () => {
    const items = {
      item1: { listItemText: "Banán", listItemDone: false },
    };

    const groups = groupListItemsByCategory(items, CATEGORIES, "Nezaradené");

    expect(groups).toEqual([
      {
        categoryName: "Nezaradené",
        categoryId: undefined,
        entries: [{ id: "item1", item: items.item1 }],
      },
    ]);
  });

  it("buckets an item whose categoryId no longer resolves to any category under the uncategorized label", () => {
    const items = {
      item1: {
        listItemText: "Mlieko",
        listItemDone: false,
        categoryId: "deleted-cat",
      },
    };

    const groups = groupListItemsByCategory(items, CATEGORIES, "Nezaradené");

    expect(groups).toEqual([
      {
        categoryName: "Nezaradené",
        categoryId: undefined,
        entries: [{ id: "item1", item: items.item1 }],
      },
    ]);
  });

  it("groups an item under a system category", () => {
    const items = {
      item1: {
        listItemText: "Zľava týždňa",
        listItemDone: false,
        categoryId: "cat-3",
      },
    };

    const groups = groupListItemsByCategory(items, CATEGORIES, "Nezaradené");

    expect(groups).toEqual([
      {
        categoryName: "Novinky",
        categoryId: "cat-3",
        entries: [{ id: "item1", item: items.item1 }],
      },
    ]);
  });

  it("sorts categories alphabetically and items within a category alphabetically", () => {
    const items = {
      item1: {
        listItemText: "Chlieb",
        listItemDone: false,
        categoryId: "cat-2",
      },
      item2: {
        listItemText: "Mlieko",
        listItemDone: false,
        categoryId: "cat-1",
      },
      item3: {
        listItemText: "Maslo",
        listItemDone: false,
        categoryId: "cat-1",
      },
    };

    const groups = groupListItemsByCategory(items, CATEGORIES, "Nezaradené");

    expect(groups.map((g) => g.categoryName)).toEqual(["Mliečne", "Pekáreň"]);
    expect(groups[0].entries.map((e) => e.item.listItemText)).toEqual([
      "Maslo",
      "Mlieko",
    ]);
  });

  it("groups done items alongside active ones, in the same category", () => {
    const items = {
      item1: {
        listItemText: "Mlieko",
        listItemDone: true,
        categoryId: "cat-1",
      },
    };

    const groups = groupListItemsByCategory(items, CATEGORIES, "Nezaradené");

    expect(groups).toEqual([
      {
        categoryName: "Mliečne",
        categoryId: "cat-1",
        entries: [{ id: "item1", item: items.item1 }],
      },
    ]);
  });

  it("includes the resolved category's id in each group", () => {
    const items = {
      item1: {
        listItemText: "Mlieko",
        listItemDone: false,
        categoryId: "cat-1",
      },
    };

    const groups = groupListItemsByCategory(items, CATEGORIES, "Nezaradené");

    expect(groups[0].categoryId).toBe("cat-1");
  });

  it("returns undefined categoryId for the uncategorized bucket", () => {
    const items = {
      item1: { listItemText: "Banán", listItemDone: false },
    };

    const groups = groupListItemsByCategory(items, CATEGORIES, "Nezaradené");

    expect(groups[0].categoryId).toBeUndefined();
  });
});
