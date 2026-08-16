import { describe, expect, it } from "vitest";
import filterCatalogItems from "./filterCatalogItems";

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
const CATEGORIES = [MLIECNE, PEKAREN];

const ITEMS = [
  { id: "1", text: "Mlieko", categoryId: "cat-1" },
  { id: "2", text: "Chlieb", categoryId: "cat-2" },
  { id: "3", text: "Jogurt", categoryId: "cat-1" },
];

describe("filterCatalogItems", () => {
  it("matches items whose own text contains the query", () => {
    expect(filterCatalogItems(ITEMS, CATEGORIES, "jog")).toEqual([ITEMS[2]]);
  });

  it("matches items whose owning category's name contains the query, even when the item text doesn't", () => {
    const result = filterCatalogItems(ITEMS, CATEGORIES, "mliec");
    expect(result).toEqual([ITEMS[2], ITEMS[0]]); // "Jogurt", "Mlieko" - sorted by text
  });

  it("is case- and diacritic-insensitive", () => {
    expect(filterCatalogItems(ITEMS, CATEGORIES, "MLIEKO")).toEqual([
      ITEMS[0],
    ]);
    expect(filterCatalogItems(ITEMS, CATEGORIES, "mliecne")).toEqual([
      ITEMS[2],
      ITEMS[0],
    ]);
  });

  it("returns everything, sorted by text, for an empty query", () => {
    expect(filterCatalogItems(ITEMS, CATEGORIES, "")).toEqual([
      ITEMS[1], // Chlieb
      ITEMS[2], // Jogurt
      ITEMS[0], // Mlieko
    ]);
  });

  it("returns everything for a whitespace-only query (it's a pure function - callers decide what counts as 'searching')", () => {
    expect(filterCatalogItems(ITEMS, CATEGORIES, "   ")).toHaveLength(3);
  });

  it("excludes items whose category isn't in the given categories list", () => {
    expect(filterCatalogItems(ITEMS, [MLIECNE], "")).toEqual([
      ITEMS[2], // Jogurt
      ITEMS[0], // Mlieko
    ]);
  });
});
