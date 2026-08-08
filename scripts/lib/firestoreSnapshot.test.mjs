import { describe, expect, it } from "vitest";
import { Timestamp } from "firebase-admin/firestore";
import {
  toPlainJSON,
  fromPlainJSON,
  toFilenameTimestamp,
  validateSnapshotShape,
  parseRestoreArgs,
} from "./firestoreSnapshot.mjs";

describe("toPlainJSON", () => {
  it("converts a Timestamp to an ISO string", () => {
    const ts = Timestamp.fromDate(new Date("2026-08-08T16:00:00.000Z"));
    expect(toPlainJSON(ts)).toBe("2026-08-08T16:00:00.000Z");
  });

  it("recurses through nested objects and arrays, converting any Timestamps it finds", () => {
    const ts = Timestamp.fromDate(new Date("2026-08-08T16:00:00.000Z"));
    const input = {
      listName: "Nákup",
      createdAt: ts,
      doneBy: [{ uid: "u1", email: "a@b.com", at: 1754668800000 }],
      notesViewedBy: { u1: ts },
    };

    expect(toPlainJSON(input)).toEqual({
      listName: "Nákup",
      createdAt: "2026-08-08T16:00:00.000Z",
      doneBy: [{ uid: "u1", email: "a@b.com", at: 1754668800000 }],
      notesViewedBy: { u1: "2026-08-08T16:00:00.000Z" },
    });
  });

  it("leaves plain values untouched", () => {
    expect(toPlainJSON("hello")).toBe("hello");
    expect(toPlainJSON(42)).toBe(42);
    expect(toPlainJSON(true)).toBe(true);
    expect(toPlainJSON(null)).toBe(null);
  });
});

describe("fromPlainJSON", () => {
  it("converts an ISO timestamp string back into a Timestamp", () => {
    const result = fromPlainJSON("2026-08-08T16:00:00.000Z");
    expect(result).toBeInstanceOf(Timestamp);
    expect(result.toDate().toISOString()).toBe("2026-08-08T16:00:00.000Z");
  });

  it("round-trips a Timestamp through toPlainJSON and back", () => {
    const original = Timestamp.fromDate(new Date("2026-08-08T16:00:00.000Z"));
    const roundTripped = fromPlainJSON(toPlainJSON(original));
    expect(roundTripped.isEqual(original)).toBe(true);
  });

  it("does not convert strings that only resemble a timestamp", () => {
    expect(fromPlainJSON("2026-08-08")).toBe("2026-08-08");
    expect(fromPlainJSON("Not a date at all")).toBe("Not a date at all");
    expect(fromPlainJSON("alice@example.com")).toBe("alice@example.com");
  });

  it("recurses through nested objects and arrays", () => {
    const input = {
      items: {
        item1: {
          createdAt: "2026-08-08T16:00:00.000Z",
          listItemText: "Mlieko",
        },
      },
    };
    const result = fromPlainJSON(input);
    expect(result.items.item1.createdAt).toBeInstanceOf(Timestamp);
    expect(result.items.item1.listItemText).toBe("Mlieko");
  });
});

describe("toFilenameTimestamp", () => {
  it("strips colons and milliseconds from an ISO timestamp", () => {
    expect(toFilenameTimestamp("2026-08-08T16:00:00.000Z")).toBe(
      "2026-08-08T160000Z",
    );
  });
});

describe("validateSnapshotShape", () => {
  function validSnapshot() {
    return {
      exportedAt: "2026-08-08T16:00:00.000Z",
      users: {},
      lists: {},
      catalogItems: {},
      catalogCategories: {},
    };
  }

  it("does not throw for a well-formed snapshot", () => {
    expect(() => validateSnapshotShape(validSnapshot())).not.toThrow();
  });

  it("throws when a required top-level key is missing", () => {
    const snapshot = validSnapshot();
    delete snapshot.catalogItems;
    expect(() => validateSnapshotShape(snapshot)).toThrow(/catalogItems/);
  });

  it("throws when exportedAt is not a valid date", () => {
    const snapshot = validSnapshot();
    snapshot.exportedAt = "not-a-date";
    expect(() => validateSnapshotShape(snapshot)).toThrow(/exportedAt/);
  });

  it("throws when the snapshot is not an object", () => {
    expect(() => validateSnapshotShape(null)).toThrow();
    expect(() => validateSnapshotShape([])).toThrow();
  });
});

describe("parseRestoreArgs", () => {
  const PROJECT_ID = "conakupit-v2";

  it("returns the snapshot path when both confirmation arguments match", () => {
    const path = parseRestoreArgs(
      ["backups/firestore-backup-2026-08-08T160000Z.json", "--yes", PROJECT_ID],
      PROJECT_ID,
    );
    expect(path).toBe("backups/firestore-backup-2026-08-08T160000Z.json");
  });

  it("throws when the snapshot path is missing", () => {
    expect(() =>
      parseRestoreArgs(["--yes", PROJECT_ID], PROJECT_ID),
    ).toThrow();
  });

  it("throws when --yes is missing", () => {
    expect(() =>
      parseRestoreArgs(["backup.json", PROJECT_ID], PROJECT_ID),
    ).toThrow();
  });

  it("throws when the project id does not match", () => {
    expect(() =>
      parseRestoreArgs(["backup.json", "--yes", "wrong-project"], PROJECT_ID),
    ).toThrow();
  });

  it("throws when there are extra trailing arguments", () => {
    expect(() =>
      parseRestoreArgs(
        ["backup.json", "--yes", PROJECT_ID, "extra"],
        PROJECT_ID,
      ),
    ).toThrow();
  });
});
