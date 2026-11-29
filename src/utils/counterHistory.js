import { isDateKey } from "./dateKey";

// A counter item stores its doses as `history: { "YYYY-MM-DD": count }`.
// Today's count is simply today's entry, so a new day starts at 0 with no
// rollover job, and past days are never touched by today's taps.
export function getDayCount(item, dateKey) {
  const value = item?.history?.[dateKey];
  return Number.isInteger(value) && value > 0 ? value : 0;
}

// Backup files are user-supplied and end up written to Firestore, so only
// well-formed entries (real date -> positive whole number) are kept.
// `legacyCount` is the single running `count` that counter items had before
// daily history existed (older backups); it carries over as today's count
// rather than being silently dropped.
export function sanitizeHistory(history, { legacyCount, today } = {}) {
  const clean = {};
  if (history && typeof history === "object" && !Array.isArray(history)) {
    Object.entries(history).forEach(([date, count]) => {
      if (isDateKey(date) && Number.isInteger(count) && count > 0) {
        clean[date] = count;
      }
    });
  }
  if (
    Object.keys(clean).length === 0 &&
    today &&
    Number.isInteger(legacyCount) &&
    legacyCount > 0
  ) {
    clean[today] = legacyCount;
  }
  return clean;
}
