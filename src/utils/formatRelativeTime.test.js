import { describe, expect, it } from "vitest";
import formatRelativeTime from "./formatRelativeTime";

describe("formatRelativeTime", () => {
  const now = new Date("2026-08-02T12:00:00.000Z").getTime();

  it("formats a couple of minutes ago in English", () => {
    const twoMinutesAgo = now - 2 * 60 * 1000;
    expect(formatRelativeTime(twoMinutesAgo, "en", now)).toBe(
      "2 minutes ago",
    );
  });

  it("formats a couple of minutes ago in Slovak", () => {
    const twoMinutesAgo = now - 2 * 60 * 1000;
    expect(formatRelativeTime(twoMinutesAgo, "sk", now)).toBe(
      "pred 2 minútami",
    );
  });

  it("formats a time under a minute as 'now'-ish (0 seconds, rounds to seconds unit)", () => {
    const fiveSecondsAgo = now - 5 * 1000;
    expect(formatRelativeTime(fiveSecondsAgo, "en", now)).toBe(
      "5 seconds ago",
    );
  });

  it("formats a couple of hours ago", () => {
    const twoHoursAgo = now - 2 * 60 * 60 * 1000;
    expect(formatRelativeTime(twoHoursAgo, "en", now)).toBe("2 hours ago");
  });
});
