import { describe, expect, it } from "vitest";
import notesDisabledScope from "./notesDisabledScope";

describe("notesDisabledScope", () => {
  it("is null when both list and item are enabled (or unset)", () => {
    expect(notesDisabledScope(undefined, undefined)).toBeNull();
    expect(notesDisabledScope(true, true)).toBeNull();
  });

  it("is 'item' when only the item is disabled", () => {
    expect(notesDisabledScope(undefined, false)).toBe("item");
    expect(notesDisabledScope(true, false)).toBe("item");
  });

  it("is 'list' when the list is disabled, regardless of the item's own flag", () => {
    expect(notesDisabledScope(false, undefined)).toBe("list");
    expect(notesDisabledScope(false, true)).toBe("list");
  });

  it("is 'list' (not 'item') when both list and item are disabled — list takes precedence", () => {
    expect(notesDisabledScope(false, false)).toBe("list");
  });
});
