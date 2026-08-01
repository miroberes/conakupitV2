import { describe, expect, it } from "vitest";
import { hasSlugCollision, slugify } from "./slug";

describe("slugify", () => {
  it("lowercases, hyphenates, and strips special characters", () => {
    expect(slugify("My Grocery's List!")).toBe("my-grocery-s-list");
  });

  it("strips diacritics so Slovak names stay URL-safe", () => {
    expect(slugify("Nákup")).toBe("nakup");
  });

  it("collapses repeated separators into a single hyphen", () => {
    expect(slugify("Foo   Bar--Baz")).toBe("foo-bar-baz");
  });

  it("trims leading and trailing hyphens", () => {
    expect(slugify("  !Hello!  ")).toBe("hello");
  });

  it("falls back to a stable placeholder when nothing survives cleaning", () => {
    expect(slugify("!!!???")).toBe("list");
  });
});

describe("hasSlugCollision", () => {
  const lists = {
    "list-1": { ownerId: "owner-a", listSlug: "groceries" },
    "list-2": { ownerId: "owner-b", listSlug: "groceries" },
  };

  it("returns true when another list owned by the same user has the slug", () => {
    expect(hasSlugCollision(lists, "owner-a", "groceries")).toBe(true);
  });

  it("returns false when the matching slug belongs to a different owner", () => {
    expect(hasSlugCollision(lists, "owner-c", "groceries")).toBe(false);
  });

  it("excludes the given list id from the check (for renames)", () => {
    expect(hasSlugCollision(lists, "owner-a", "groceries", "list-1")).toBe(
      false,
    );
  });

  it("returns false when lists is null", () => {
    expect(hasSlugCollision(null, "owner-a", "groceries")).toBe(false);
  });
});
