import { describe, expect, it } from "vitest";
import groupCatalogItemsByCategory from "./groupCatalogItemsByCategory";

const MLIECNE = {
  id: "cat-1",
  name: "Mliečne",
  createdBy: "alice",
  isSystem: false,
};
const PEKAREN = {
  id: "cat-2",
  name: "Pekáreň",
  createdBy: "alice",
  isSystem: false,
};

describe("groupCatalogItemsByCategory", () => {
  it("groups items under their category, both sorted alphabetically", () => {
    const result = groupCatalogItemsByCategory(
      [MLIECNE, PEKAREN],
      [
        { id: "1", text: "Mlieko", categoryId: "cat-1" },
        { id: "2", text: "Chlieb", categoryId: "cat-2" },
        { id: "3", text: "Jogurt", categoryId: "cat-1" },
      ],
    );

    expect(result).toEqual([
      {
        category: MLIECNE,
        items: [
          { id: "3", text: "Jogurt", categoryId: "cat-1" },
          { id: "1", text: "Mlieko", categoryId: "cat-1" },
        ],
      },
      {
        category: PEKAREN,
        items: [{ id: "2", text: "Chlieb", categoryId: "cat-2" }],
      },
    ]);
  });

  it("includes categories with no items yet", () => {
    const result = groupCatalogItemsByCategory([MLIECNE], []);

    expect(result).toEqual([{ category: MLIECNE, items: [] }]);
  });

  it("returns an empty array for no categories", () => {
    expect(groupCatalogItemsByCategory([], [])).toEqual([]);
  });
});
