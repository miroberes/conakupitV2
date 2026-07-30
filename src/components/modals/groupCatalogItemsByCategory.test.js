import { describe, expect, it } from "vitest";
import groupCatalogItemsByCategory from "./groupCatalogItemsByCategory";

describe("groupCatalogItemsByCategory", () => {
  it("groups items under their category, both sorted alphabetically", () => {
    const result = groupCatalogItemsByCategory([
      { id: "1", text: "Mlieko", category: "Mliečne" },
      { id: "2", text: "Chlieb", category: "Pekáreň" },
      { id: "3", text: "Jogurt", category: "Mliečne" },
    ]);

    expect(result).toEqual([
      {
        category: "Mliečne",
        items: [
          { id: "3", text: "Jogurt", category: "Mliečne" },
          { id: "1", text: "Mlieko", category: "Mliečne" },
        ],
      },
      {
        category: "Pekáreň",
        items: [{ id: "2", text: "Chlieb", category: "Pekáreň" }],
      },
    ]);
  });

  it("returns an empty array for an empty input", () => {
    expect(groupCatalogItemsByCategory([])).toEqual([]);
  });
});
