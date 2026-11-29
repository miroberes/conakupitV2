import { describe, expect, it } from "vitest";
import {
  findInvalidBatchLine,
  isDuplicateListItem,
  isNameTooShort,
  splitBatchLines,
} from "./listValidation";

const ITEMS = {
  item1: { listItemText: "Mlieko", listItemDone: false },
  item2: { listItemText: "Chlieb", listItemDone: true },
};

describe("isDuplicateListItem", () => {
  it("returns true for an exact match", () => {
    expect(isDuplicateListItem(ITEMS, "Mlieko")).toBe(true);
  });

  it("returns true for a case-insensitive match", () => {
    expect(isDuplicateListItem(ITEMS, "mlieko")).toBe(true);
  });

  it("returns true for a whitespace-trimmed match", () => {
    expect(isDuplicateListItem(ITEMS, "  Mlieko  ")).toBe(true);
  });

  it("returns false when there is no match", () => {
    expect(isDuplicateListItem(ITEMS, "Maslo")).toBe(false);
  });

  it("returns false when there are no items yet", () => {
    expect(isDuplicateListItem(null, "Mlieko")).toBe(false);
  });
});

describe("isDuplicateListItem with excludeId", () => {
  const items = {
    a: { listItemText: "Mlieko" },
    b: { listItemText: "Maslo" },
  };

  it("does not flag an item as a duplicate of itself", () => {
    expect(isDuplicateListItem(items, "Mlieko", "a")).toBe(false);
    expect(isDuplicateListItem(items, "MLIEKO", "a")).toBe(false);
  });

  it("still flags a clash with a different item", () => {
    expect(isDuplicateListItem(items, "maslo", "a")).toBe(true);
  });

  it("behaves as before when no id is excluded", () => {
    expect(isDuplicateListItem(items, "Mlieko")).toBe(true);
  });
});

describe("isNameTooShort", () => {
  it("returns true for a 1-character string", () => {
    expect(isNameTooShort("a")).toBe(true);
  });

  it("returns true for a 2-character string", () => {
    expect(isNameTooShort("ab")).toBe(true);
  });

  it("returns false for a 3-character string", () => {
    expect(isNameTooShort("abc")).toBe(false);
  });

  it("returns true when trimming brings it under 3 characters", () => {
    expect(isNameTooShort("  ab  ")).toBe(true);
  });
});

describe("splitBatchLines", () => {
  it("splits on newlines, trimming each line and dropping blank ones", () => {
    expect(splitBatchLines("Mlieko\n  Chlieb  \n\nMaslo\n")).toEqual([
      "Mlieko",
      "Chlieb",
      "Maslo",
    ]);
  });

  it("returns a single-element array for a single line", () => {
    expect(splitBatchLines("Mlieko")).toEqual(["Mlieko"]);
  });

  it("returns an empty array for blank/whitespace-only input", () => {
    expect(splitBatchLines("   \n  \n")).toEqual([]);
  });
});

describe("findInvalidBatchLine", () => {
  it("returns null when every line is valid and unique", () => {
    expect(findInvalidBatchLine(ITEMS, ["Maslo", "Vajcia"])).toBeNull();
  });

  it("returns the too-short reason for a line under 3 characters", () => {
    expect(findInvalidBatchLine(ITEMS, ["Maslo", "ab"])).toEqual({
      line: "ab",
      reason: "tooShort",
    });
  });

  it("returns the duplicateExisting reason for a line matching an existing item", () => {
    expect(findInvalidBatchLine(ITEMS, ["Maslo", "Mlieko"])).toEqual({
      line: "Mlieko",
      reason: "duplicateExisting",
    });
  });

  it("returns the duplicateInBatch reason for a line repeated within the batch, case-insensitively", () => {
    expect(findInvalidBatchLine(ITEMS, ["Maslo", "maslo"])).toEqual({
      line: "maslo",
      reason: "duplicateInBatch",
    });
  });

  it("checks lines in order, returning the first invalid one", () => {
    expect(findInvalidBatchLine(ITEMS, ["ab", "Mlieko"])).toEqual({
      line: "ab",
      reason: "tooShort",
    });
  });
});
