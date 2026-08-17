import { describe, expect, it } from "vitest";
import groupSendItemsByCategoryName from "./groupSendItemsByCategoryName";

describe("groupSendItemsByCategoryName", () => {
  it("groups an item under its categoryName", () => {
    const items = [{ text: "Mlieko", categoryName: "Mliečne" }];

    const groups = groupSendItemsByCategoryName(items, "Nezaradené");

    expect(groups).toEqual([{ categoryName: "Mliečne", entries: ["Mlieko"] }]);
  });

  it("buckets an item with categoryName null under the uncategorized label", () => {
    const items = [{ text: "Banán", categoryName: null }];

    const groups = groupSendItemsByCategoryName(items, "Nezaradené");

    expect(groups).toEqual([
      { categoryName: "Nezaradené", entries: ["Banán"] },
    ]);
  });

  it("sorts categories alphabetically and items within a category alphabetically", () => {
    const items = [
      { text: "Chlieb", categoryName: "Pekáreň" },
      { text: "Mlieko", categoryName: "Mliečne" },
      { text: "Maslo", categoryName: "Mliečne" },
    ];

    const groups = groupSendItemsByCategoryName(items, "Nezaradené");

    expect(groups.map((g) => g.categoryName)).toEqual(["Mliečne", "Pekáreň"]);
    expect(groups[0].entries).toEqual(["Maslo", "Mlieko"]);
  });

  it("groups multiple items under the same category together, preserving neither original order", () => {
    const items = [
      { text: "Mlieko", categoryName: "Mliečne" },
      { text: "Jogurt", categoryName: "Mliečne" },
    ];

    const groups = groupSendItemsByCategoryName(items, "Nezaradené");

    expect(groups).toEqual([
      { categoryName: "Mliečne", entries: ["Jogurt", "Mlieko"] },
    ]);
  });

  it("returns an empty array for no items", () => {
    expect(groupSendItemsByCategoryName([], "Nezaradené")).toEqual([]);
  });

  it("coerces a non-string text and buckets a non-string categoryName under the uncategorized label", () => {
    const items = [{ text: 42, categoryName: { weird: true } }];

    const groups = groupSendItemsByCategoryName(items, "Nezaradené");

    expect(groups).toEqual([{ categoryName: "Nezaradené", entries: ["42"] }]);
  });
});
