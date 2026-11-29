import { describe, expect, it } from "vitest";
import { getDayCount, sanitizeHistory } from "./counterHistory";

describe("getDayCount", () => {
  const item = { history: { "2026-11-28": 3, "2026-11-29": 1 } };

  it("returns the count for a given day", () => {
    expect(getDayCount(item, "2026-11-28")).toBe(3);
    expect(getDayCount(item, "2026-11-29")).toBe(1);
  });

  it("returns 0 for a day with no entry (a new day starts at 0)", () => {
    expect(getDayCount(item, "2026-11-30")).toBe(0);
  });

  it("returns 0 when the item has no history at all", () => {
    expect(getDayCount({}, "2026-11-29")).toBe(0);
    expect(getDayCount(undefined, "2026-11-29")).toBe(0);
  });

  it("ignores the pre-history running `count` field", () => {
    expect(getDayCount({ count: 9 }, "2026-11-29")).toBe(0);
  });

  it("never reports a negative or non-integer count", () => {
    expect(getDayCount({ history: { d: -2 } }, "d")).toBe(0);
    expect(getDayCount({ history: { d: 1.5 } }, "d")).toBe(0);
    expect(getDayCount({ history: { d: "3" } }, "d")).toBe(0);
  });
});

describe("sanitizeHistory", () => {
  it("keeps well-formed entries", () => {
    expect(sanitizeHistory({ "2026-11-28": 2, "2026-11-29": 1 })).toEqual({
      "2026-11-28": 2,
      "2026-11-29": 1,
    });
  });

  it("drops bad dates, non-integers, negatives and zeros", () => {
    expect(
      sanitizeHistory({
        "2026-11-29": 3,
        nope: 1,
        "2026-02-30": 1,
        "2026-11-28": -1,
        "2026-11-27": 2.5,
        "2026-11-26": "4",
        "2026-11-25": 0,
      }),
    ).toEqual({ "2026-11-29": 3 });
  });

  it("returns an empty history for missing or non-object input", () => {
    expect(sanitizeHistory(undefined)).toEqual({});
    expect(sanitizeHistory(null)).toEqual({});
    expect(sanitizeHistory([1, 2])).toEqual({});
    expect(sanitizeHistory("x")).toEqual({});
  });

  it("carries a legacy running count over as today's count when there is no history", () => {
    expect(
      sanitizeHistory(undefined, { legacyCount: 5, today: "2026-11-29" }),
    ).toEqual({ "2026-11-29": 5 });
  });

  it("prefers real history over a legacy count", () => {
    expect(
      sanitizeHistory(
        { "2026-11-28": 2 },
        { legacyCount: 5, today: "2026-11-29" },
      ),
    ).toEqual({ "2026-11-28": 2 });
  });

  it("ignores a legacy count that is zero, negative, fractional or non-numeric", () => {
    [0, -1, 1.5, "5", null].forEach((legacyCount) => {
      expect(
        sanitizeHistory(undefined, { legacyCount, today: "2026-11-29" }),
      ).toEqual({});
    });
  });
});
