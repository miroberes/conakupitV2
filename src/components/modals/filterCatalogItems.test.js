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
  it("matches items whose own text begins with the query", () => {
    expect(filterCatalogItems(ITEMS, CATEGORIES, "jog")).toEqual([ITEMS[2]]);
  });

  it("matches when the query only appears mid-word, not at the start", () => {
    expect(filterCatalogItems(ITEMS, CATEGORIES, "gurt")).toEqual([ITEMS[2]]);
  });

  it("no longer matches on the owning category's name alone", () => {
    expect(filterCatalogItems(ITEMS, CATEGORIES, "mliec")).toEqual([]);
    expect(filterCatalogItems(ITEMS, CATEGORIES, "pekaren")).toEqual([]);
  });

  it("is case- and diacritic-insensitive", () => {
    expect(filterCatalogItems(ITEMS, CATEGORIES, "MLIEKO")).toEqual([ITEMS[0]]);
    expect(filterCatalogItems(ITEMS, CATEGORIES, "chlieb")).toEqual([ITEMS[1]]);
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
