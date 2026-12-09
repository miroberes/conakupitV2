import { describe, expect, it } from "vitest";
import {
  MISSED_FLAG_THRESHOLD,
  getMissedStreak,
  isMissedFlagged,
} from "./missedStreak";

const TODAY = "2026-12-10";
// a Firestore-Timestamp-like value for a given local day
const created = (year, month, day, hour = 10) => ({
  toDate: () => new Date(year, month - 1, day, hour, 0, 0),
});

// created on 1 Dec: every day from 2 Dec on can be judged
const item = (history = {}, createdAt = created(2026, 12, 1)) => ({
  listItemText: "Vitamín D",
  createdAt,
  history,
});

describe("MISSED_FLAG_THRESHOLD", () => {
  it('is 3: "more than 2 days in a row"', () => {
    expect(MISSED_FLAG_THRESHOLD).toBe(3);
  });
});

describe("getMissedStreak", () => {
  it("counts the full days in a row, ending yesterday, with no dose", () => {
    // taken on the 6th; not on the 7th, 8th, 9th
    expect(getMissedStreak(item({ "2026-12-06": 1 }), TODAY)).toBe(3);
  });

  it("is 0 when taken yesterday", () => {
    expect(getMissedStreak(item({ "2026-12-09": 1 }), TODAY)).toBe(0);
  });

  it("stops at the most recent day it was taken", () => {
    expect(getMissedStreak(item({ "2026-12-08": 2 }), TODAY)).toBe(1);
    expect(getMissedStreak(item({ "2026-12-07": 1 }), TODAY)).toBe(2);
  });

  it("does not count today, which is still in progress", () => {
    // nothing today and nothing yesterday: the streak is 1 day, not 2
    expect(
      getMissedStreak(item({ "2026-12-08": 1 }, created(2026, 12, 1)), TODAY),
    ).toBe(1);
  });

  it("is cleared by taking it today, whatever came before", () => {
    const longMiss = item({ "2026-12-10": 1 });

    expect(getMissedStreak(longMiss, TODAY)).toBe(0);
  });

  it("treats a day that was reset to 0 as missed", () => {
    expect(
      getMissedStreak(
        item({ "2026-12-06": 1, "2026-12-07": 0, "2026-12-08": 0 }),
        TODAY,
      ),
    ).toBe(3);
  });

  it("ignores the pre-history running count", () => {
    expect(getMissedStreak({ ...item(), count: 9 }, TODAY)).toBe(8);
  });

  describe("days before the supplement existed", () => {
    it("does not count the day it was added (it only existed for part of it)", () => {
      // added on the 8th: only the 9th can be judged
      expect(getMissedStreak(item({}, created(2026, 12, 8)), TODAY)).toBe(1);
    });

    it("does not count days before it was added", () => {
      expect(getMissedStreak(item({}, created(2026, 12, 9)), TODAY)).toBe(0);
      expect(getMissedStreak(item({}, created(2026, 12, 10)), TODAY)).toBe(0);
    });

    it("never reports more days than it has existed", () => {
      // added on the 5th: the 6th..9th = 4 judgeable days
      expect(getMissedStreak(item({}, created(2026, 12, 5)), TODAY)).toBe(4);
    });

    it("uses the LOCAL day it was added, even late in the evening", () => {
      expect(getMissedStreak(item({}, created(2026, 12, 7, 23)), TODAY)).toBe(
        2,
      );
    });
  });

  describe("when the creation time is unknown", () => {
    it("returns 0 rather than guessing: still pending on the server", () => {
      expect(getMissedStreak(item({}, null), TODAY)).toBe(0);
      // genuinely absent (not the helper's default): no createdAt field at all
      expect(getMissedStreak({ listItemText: "X", history: {} }, TODAY)).toBe(
        0,
      );
    });

    it("returns 0 for the mock backend's ordering counter, which is not a date", () => {
      expect(getMissedStreak(item({}, 7), TODAY)).toBe(0);
    });

    it("returns 0 for a value that is not a valid date", () => {
      expect(
        getMissedStreak(item({}, { toDate: () => new Date("nope") }), TODAY),
      ).toBe(0);
    });

    it("accepts a plain millisecond timestamp", () => {
      const ms = new Date(2026, 11, 1, 10).getTime();

      expect(getMissedStreak(item({}, ms), TODAY)).toBe(8);
    });
  });

  it("handles month and year boundaries", () => {
    const old = item({}, created(2026, 12, 20));
    expect(getMissedStreak(old, "2027-01-02")).toBe(12);

    expect(
      getMissedStreak(
        item({ "2026-12-30": 1 }, created(2026, 12, 1)),
        "2027-01-03",
      ),
    ).toBe(3);
  });

  it("is bounded, so a supplement that was never taken cannot loop forever", () => {
    const ancient = item({}, created(2020, 1, 1));

    expect(getMissedStreak(ancient, TODAY)).toBe(366);
  });

  it("handles an item with no history at all", () => {
    expect(
      getMissedStreak(
        { listItemText: "X", createdAt: created(2026, 12, 1) },
        TODAY,
      ),
    ).toBe(8);
  });
});

describe("isMissedFlagged", () => {
  it("flags 3 or more days in a row, not fewer", () => {
    expect(isMissedFlagged(0)).toBe(false);
    expect(isMissedFlagged(1)).toBe(false);
    expect(isMissedFlagged(2)).toBe(false);
    expect(isMissedFlagged(3)).toBe(true);
    expect(isMissedFlagged(10)).toBe(true);
  });
});
