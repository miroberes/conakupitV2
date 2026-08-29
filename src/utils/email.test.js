import { describe, it, expect } from "vitest";
import { normalizeEmailKey } from "./email";

describe("normalizeEmailKey", () => {
  it("lowercases", () => {
    expect(normalizeEmailKey("Alice@Example.COM")).toBe("alice@example.com");
  });

  it("trims surrounding whitespace", () => {
    expect(normalizeEmailKey("  bob@example.com \n")).toBe("bob@example.com");
  });

  it("is idempotent", () => {
    const once = normalizeEmailKey("  Bob@Example.com ");
    expect(normalizeEmailKey(once)).toBe(once);
  });
});
