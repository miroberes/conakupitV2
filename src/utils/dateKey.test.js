import { describe, expect, it } from "vitest";
import { formatDateKey, isDateKey, shiftDateKey, toDateKey } from "./dateKey";

describe("toDateKey", () => {
  it("formats a local date as YYYY-MM-DD with zero padding", () => {
    expect(toDateKey(new Date(2026, 0, 5))).toBe("2026-01-05");
    expect(toDateKey(new Date(2026, 10, 29))).toBe("2026-11-29");
  });

  it("uses the LOCAL calendar day, even just before local midnight", () => {
    // 23:59 local on the 29th is still the 29th, whatever UTC says
    expect(toDateKey(new Date(2026, 10, 29, 23, 59, 59))).toBe("2026-11-29");
    expect(toDateKey(new Date(2026, 10, 30, 0, 0, 1))).toBe("2026-11-30");
  });
});

describe("isDateKey", () => {
  it("accepts real calendar dates, including a leap day", () => {
    expect(isDateKey("2026-11-29")).toBe(true);
    expect(isDateKey("2028-02-29")).toBe(true);
  });

  it("rejects impossible dates and malformed values", () => {
    expect(isDateKey("2026-02-30")).toBe(false);
    expect(isDateKey("2027-02-29")).toBe(false);
    expect(isDateKey("2026-13-01")).toBe(false);
    expect(isDateKey("2026-11-31")).toBe(false);
    expect(isDateKey("2026-1-5")).toBe(false);
    expect(isDateKey("29-11-2026")).toBe(false);
    expect(isDateKey("")).toBe(false);
    expect(isDateKey(null)).toBe(false);
    expect(isDateKey(20261129)).toBe(false);
  });
});

describe("shiftDateKey", () => {
  it("moves by whole days, crossing month and year boundaries", () => {
    expect(shiftDateKey("2026-11-29", -1)).toBe("2026-11-28");
    expect(shiftDateKey("2026-11-30", 1)).toBe("2026-12-01");
    expect(shiftDateKey("2026-03-01", -1)).toBe("2026-02-28");
    expect(shiftDateKey("2028-03-01", -1)).toBe("2028-02-29");
    expect(shiftDateKey("2026-12-31", 1)).toBe("2027-01-01");
    expect(shiftDateKey("2027-01-01", -1)).toBe("2026-12-31");
  });

  it("moves correctly across a daylight-saving change", () => {
    // 2026-03-29 is the EU spring-forward day (a 23-hour day)
    expect(shiftDateKey("2026-03-28", 1)).toBe("2026-03-29");
    expect(shiftDateKey("2026-03-29", 1)).toBe("2026-03-30");
    expect(shiftDateKey("2026-10-25", -1)).toBe("2026-10-24");
    expect(shiftDateKey("2026-10-24", 1)).toBe("2026-10-25");
    expect(shiftDateKey("2026-10-25", 1)).toBe("2026-10-26");
  });
});

describe("formatDateKey", () => {
  it("formats in the requested locale", () => {
    expect(formatDateKey("2026-11-29", "en")).toContain("2026");
    expect(formatDateKey("2026-11-29", "en")).toContain("29");
  });
});
