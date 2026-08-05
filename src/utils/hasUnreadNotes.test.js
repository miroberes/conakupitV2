import { describe, expect, it } from "vitest";
import hasUnreadNotes from "./hasUnreadNotes";

describe("hasUnreadNotes", () => {
  it("is false when the item has no lastNoteAt (never had a note)", () => {
    expect(hasUnreadNotes({}, "alice-uid")).toBe(false);
    expect(hasUnreadNotes(null, "alice-uid")).toBe(false);
  });

  it("is true when lastNoteAt is set and the user has never viewed", () => {
    const item = { lastNoteAt: 100 };
    expect(hasUnreadNotes(item, "alice-uid")).toBe(true);
  });

  it("is false when the user viewed at or after the last note", () => {
    const item = { lastNoteAt: 100, notesViewedBy: { "alice-uid": 100 } };
    expect(hasUnreadNotes(item, "alice-uid")).toBe(false);

    const itemViewedLater = {
      lastNoteAt: 100,
      notesViewedBy: { "alice-uid": 150 },
    };
    expect(hasUnreadNotes(itemViewedLater, "alice-uid")).toBe(false);
  });

  it("is true when the user viewed before the last note", () => {
    const item = { lastNoteAt: 200, notesViewedBy: { "alice-uid": 100 } };
    expect(hasUnreadNotes(item, "alice-uid")).toBe(true);
  });

  it("ignores another user's viewed stamp", () => {
    const item = { lastNoteAt: 200, notesViewedBy: { "bob-uid": 999 } };
    expect(hasUnreadNotes(item, "alice-uid")).toBe(true);
  });

  it("handles Firestore Timestamp-like values via toMillis()", () => {
    const item = {
      lastNoteAt: { toMillis: () => 200 },
      notesViewedBy: { "alice-uid": { toMillis: () => 100 } },
    };
    expect(hasUnreadNotes(item, "alice-uid")).toBe(true);

    const viewedItem = {
      lastNoteAt: { toMillis: () => 200 },
      notesViewedBy: { "alice-uid": { toMillis: () => 300 } },
    };
    expect(hasUnreadNotes(viewedItem, "alice-uid")).toBe(false);
  });
});
