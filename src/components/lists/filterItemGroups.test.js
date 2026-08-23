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
  it("keeps only entries whose own text begins with the query", () => {
    expect(filterItemGroups(GROUPS, "jog")).toEqual([
      {
        categoryName: "Mliečne",
        categoryId: "cat-1",
        entries: [{ id: "2", item: { listItemText: "Jogurt" } }],
      },
    ]);
  });

  it("matches when the query only appears mid-word, not at the start", () => {
    expect(filterItemGroups(GROUPS, "gurt")).toEqual([
      {
        categoryName: "Mliečne",
        categoryId: "cat-1",
        entries: [{ id: "2", item: { listItemText: "Jogurt" } }],
      },
    ]);
  });

  it("no longer matches on the owning category's name alone", () => {
    expect(filterItemGroups(GROUPS, "mliec")).toEqual([]);
    expect(filterItemGroups(GROUPS, "pekaren")).toEqual([]);
  });

  it("is case- and diacritic-insensitive", () => {
    expect(filterItemGroups(GROUPS, "JOGURT")).toEqual([
      {
        categoryName: "Mliečne",
        categoryId: "cat-1",
        entries: [{ id: "2", item: { listItemText: "Jogurt" } }],
      },
    ]);
  });

  it("drops groups left with zero matching entries, keeping only the matching entry within a group", () => {
    expect(filterItemGroups(GROUPS, "mli")).toEqual([
      {
        categoryName: "Mliečne",
        categoryId: "cat-1",
        entries: [{ id: "1", item: { listItemText: "Mlieko" } }],
      },
    ]);
  });

  it("returns every group untouched for an empty query", () => {
    expect(filterItemGroups(GROUPS, "")).toEqual(GROUPS);
  });

  it("returns an empty array when no group matches at all", () => {
    expect(filterItemGroups(GROUPS, "neexistuje")).toEqual([]);
  });
});
