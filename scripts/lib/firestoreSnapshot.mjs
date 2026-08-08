// Shared, pure helpers for scripts/backup-firestore.mjs and
// scripts/restore-firestore.mjs. No Firestore calls happen here — anything
// that touches a live project stays in the two script files, which have no
// automated test coverage (matches the backfill-list-slugs.mjs precedent).
// These helpers are plain data transforms, so they're safe and worth
// unit-testing on their own.
import { Timestamp } from "firebase-admin/firestore";

const ISO_TIMESTAMP_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

export function toPlainJSON(value) {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (Array.isArray(value)) return value.map(toPlainJSON);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, val]) => [key, toPlainJSON(val)]),
    );
  }
  return value;
}

export function fromPlainJSON(value) {
  if (typeof value === "string" && ISO_TIMESTAMP_RE.test(value)) {
    return Timestamp.fromDate(new Date(value));
  }
  if (Array.isArray(value)) return value.map(fromPlainJSON);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, val]) => [key, fromPlainJSON(val)]),
    );
  }
  return value;
}

export function toFilenameTimestamp(isoTimestamp) {
  return isoTimestamp.replace(/:/g, "").replace(/\.\d{3}Z$/, "Z");
}

const REQUIRED_SNAPSHOT_KEYS = [
  "users",
  "lists",
  "catalogItems",
  "catalogCategories",
];

export function validateSnapshotShape(snapshot) {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) {
    throw new Error("Snapshot file does not contain a JSON object.");
  }

  const missing = REQUIRED_SNAPSHOT_KEYS.filter((key) => {
    const val = snapshot[key];
    return !val || typeof val !== "object" || Array.isArray(val);
  });
  if (missing.length > 0) {
    throw new Error(
      `Snapshot is missing required top-level key(s): ${missing.join(", ")}`,
    );
  }

  if (
    typeof snapshot.exportedAt !== "string" ||
    Number.isNaN(Date.parse(snapshot.exportedAt))
  ) {
    throw new Error(
      `Snapshot "exportedAt" is missing or not a valid date: ${snapshot.exportedAt}`,
    );
  }
}

export function parseRestoreArgs(argv, projectId) {
  const [snapshotPath, confirmFlag, confirmProjectId] = argv;
  if (
    argv.length !== 3 ||
    !snapshotPath ||
    confirmFlag !== "--yes" ||
    confirmProjectId !== projectId
  ) {
    throw new Error(
      `Usage: node scripts/restore-firestore.mjs <snapshot-file> --yes ${projectId}\n` +
        `This wipes and replaces ALL data in the live "${projectId}" Firestore project — ` +
        "both confirmation arguments are required.",
    );
  }
  return snapshotPath;
}
