import { describe, expect, it } from "vitest";
import groupListItemsByCategory from "./groupListItemsByCategory";

const CATEGORIES = [
  { id: "cat-1", name: "Mliečne", createdBy: "alice", isSystem: false },
  { id: "cat-2", name: "Pekáreň", createdBy: "alice", isSystem: false },
  { id: "cat-3", name: "Novinky", createdBy: "admin", isSystem: true },
  { id: "cat-4", name: "Iné", createdBy: "bob", isSystem: false },
];

const CATALOG_ITEMS = [
  { id: "ci-1", text: "Mlieko", categoryId: "cat-1", createdBy: "alice" },
  { id: "ci-2", text: "Chlieb", categoryId: "cat-2", createdBy: "alice" },
  { id: "ci-3", text: "Zľava týždňa", categoryId: "cat-3", createdBy: "admin" },
  { id: "ci-4", text: "Sviečka", categoryId: "cat-4", createdBy: "bob" },
];

describe("groupListItemsByCategory", () => {
  it("groups an item under its matching category, matched case-insensitively and trimmed", () => {
    const items = {
      item1: { listItemText: "  MLIEKO  ", listItemDone: false },
    };

    const groups = groupListItemsByCategory(
      items,
      CATALOG_ITEMS,
      CATEGORIES,
      "alice",
      "Nezaradené",
    );

    expect(groups).toEqual([
      {
        categoryName: "Mliečne",
        entries: [
          {
            id: "item1",
            item: items.item1,
            matchedCatalogItem: CATALOG_ITEMS[0],
          },
        ],
      },
    ]);
  });

  it("matches against a system catalog item", () => {
    const items = {
      item1: { listItemText: "Zľava týždňa", listItemDone: false },
    };

    const groups = groupListItemsByCategory(
      items,
      CATALOG_ITEMS,
      CATEGORIES,
      "alice",
      "Nezaradené",
    );

    expect(groups).toEqual([
      {
        categoryName: "Novinky",
        entries: [
          {
            id: "item1",
            item: items.item1,
            matchedCatalogItem: CATALOG_ITEMS[2],
          },
        ],
      },
    ]);
  });

  it("ignores a catalog item owned by another (non-system) user", () => {
    const items = { item1: { listItemText: "Sviečka", listItemDone: false } };

    const groups = groupListItemsByCategory(
      items,
      CATALOG_ITEMS,
      CATEGORIES,
      "alice",
      "Nezaradené",
    );

    expect(groups).toEqual([
      {
        categoryName: "Nezaradené",
        entries: [{ id: "item1", item: items.item1, matchedCatalogItem: null }],
      },
    ]);
  });

  it("prefers the user's own match over a system match with the same text", () => {
    const catalogItems = [
      ...CATALOG_ITEMS,
      {
        id: "ci-5",
        text: "Zľava týždňa",
        categoryId: "cat-1",
        createdBy: "alice",
      },
    ];
    const items = {
      item1: { listItemText: "Zľava týždňa", listItemDone: false },
    };

    const groups = groupListItemsByCategory(
      items,
      catalogItems,
      CATEGORIES,
      "alice",
      "Nezaradené",
    );

    expect(groups).toEqual([
      {
        categoryName: "Mliečne",
        entries: [
          {
            id: "item1",
            item: items.item1,
            matchedCatalogItem: catalogItems[4],
          },
        ],
      },
    ]);
  });

  it("buckets an item with no catalog match under the uncategorized label", () => {
    const items = { item1: { listItemText: "Banán", listItemDone: false } };

    const groups = groupListItemsByCategory(
      items,
      CATALOG_ITEMS,
      CATEGORIES,
      "alice",
      "Nezaradené",
    );

    expect(groups).toEqual([
      {
        categoryName: "Nezaradené",
        entries: [{ id: "item1", item: items.item1, matchedCatalogItem: null }],
      },
    ]);
  });

  it("falls back to the uncategorized label when the matched catalog item's category no longer exists", () => {
    const catalogItems = [
      {
        id: "ci-1",
        text: "Mlieko",
        categoryId: "missing-cat",
        createdBy: "alice",
      },
    ];
    const items = { item1: { listItemText: "Mlieko", listItemDone: false } };

    const groups = groupListItemsByCategory(
      items,
      catalogItems,
      CATEGORIES,
      "alice",
      "Nezaradené",
    );

    expect(groups).toEqual([
      {
        categoryName: "Nezaradené",
        entries: [{ id: "item1", item: items.item1, matchedCatalogItem: null }],
      },
    ]);
  });

  it("sorts categories alphabetically and items within a category alphabetically", () => {
    const items = {
      item1: { listItemText: "Chlieb", listItemDone: false },
      item2: { listItemText: "Mlieko", listItemDone: false },
      item3: { listItemText: "Maslo", listItemDone: false },
    };
    const catalogItems = [
      ...CATALOG_ITEMS,
      { id: "ci-6", text: "Maslo", categoryId: "cat-1", createdBy: "alice" },
    ];

    const groups = groupListItemsByCategory(
      items,
      catalogItems,
      CATEGORIES,
      "alice",
      "Nezaradené",
    );

    expect(groups.map((g) => g.categoryName)).toEqual(["Mliečne", "Pekáreň"]);
    expect(groups[0].entries.map((e) => e.item.listItemText)).toEqual([
      "Maslo",
      "Mlieko",
    ]);
  });

  it("groups done items alongside active ones, in the same category", () => {
    const items = { item1: { listItemText: "Mlieko", listItemDone: true } };

    const groups = groupListItemsByCategory(
      items,
      CATALOG_ITEMS,
      CATEGORIES,
      "alice",
      "Nezaradené",
    );

    expect(groups).toEqual([
      {
        categoryName: "Mliečne",
        entries: [
          {
            id: "item1",
            item: items.item1,
            matchedCatalogItem: CATALOG_ITEMS[0],
          },
        ],
      },
    ]);
  });
});
