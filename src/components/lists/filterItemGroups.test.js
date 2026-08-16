import { describe, expect, it } from "vitest";
import filterItemGroups from "./filterItemGroups";

const GROUPS = [
  {
    categoryName: "Mliečne",
    categoryId: "cat-1",
    entries: [
      { id: "1", item: { listItemText: "Mlieko" } },
      { id: "2", item: { listItemText: "Jogurt" } },
    ],
  },
  {
    categoryName: "Pekáreň",
    categoryId: "cat-2",
    entries: [{ id: "3", item: { listItemText: "Chlieb" } }],
  },
];

describe("filterItemGroups", () => {
  it("keeps only entries whose own text matches the query", () => {
    expect(filterItemGroups(GROUPS, "jog")).toEqual([
      {
        categoryName: "Mliečne",
        categoryId: "cat-1",
        entries: [{ id: "2", item: { listItemText: "Jogurt" } }],
      },
    ]);
  });

  it("keeps every entry in a group whose category name matches, even if an entry's own text doesn't", () => {
    expect(filterItemGroups(GROUPS, "mliec")).toEqual([GROUPS[0]]);
  });

  it("is case- and diacritic-insensitive", () => {
    expect(filterItemGroups(GROUPS, "JOGURT")).toEqual([
      {
        categoryName: "Mliečne",
        categoryId: "cat-1",
        entries: [{ id: "2", item: { listItemText: "Jogurt" } }],
      },
    ]);
    expect(filterItemGroups(GROUPS, "pekaren")).toEqual([GROUPS[1]]);
  });

  it("drops groups left with zero matching entries", () => {
    expect(filterItemGroups(GROUPS, "chlieb")).toEqual([GROUPS[1]]);
  });

  it("returns every group untouched for an empty query", () => {
    expect(filterItemGroups(GROUPS, "")).toEqual(GROUPS);
  });

  it("returns an empty array when no group matches at all", () => {
    expect(filterItemGroups(GROUPS, "neexistuje")).toEqual([]);
  });
});
