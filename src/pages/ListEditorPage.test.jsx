import { describe, expect, it } from "vitest";
import { isDuplicateListItem, isNameTooShort } from "./ListEditorPage";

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
