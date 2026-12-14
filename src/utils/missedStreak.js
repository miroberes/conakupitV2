import { getDayCount } from "./counterHistory";
import { shiftDateKey, toDateKey } from "./dateKey";

// "Missed for more than 2 days in a row" = at least 3.
export const MISSED_FLAG_THRESHOLD = 3;

// Safety bound on the look-back, so a supplement that was never taken cannot
// make this walk an unbounded number of days.
const MAX_LOOKBACK_DAYS = 366;

// The local calendar day a supplement was added, or null when that is not
// known (not yet confirmed by the server, or a value that is not a date).
// Production stores a Firestore Timestamp; the in-memory mock backend only
// stores an ordering counter, which is not a date, so it yields null.
function creationDateKey(item) {
  const created = item?.createdAt;
  let date = null;
  if (created && typeof created.toDate === "function") {
    date = created.toDate();
  } else if (typeof created === "number" && created > 1e11) {
    date = new Date(created);
  }
  return date && !Number.isNaN(date.getTime()) ? toDateKey(date) : null;
}

// How many full days in a row, ending yesterday, this supplement was not taken.
//
// - Today is never counted as missed: it is still in progress, and taking the
//   supplement today ends the streak (returns 0).
// - Only days AFTER the day the supplement was added count, so a new
//   supplement is not blamed for days before it existed.
// - Unknown creation day: 0, rather than guessing and flagging wrongly.
export function getMissedStreak(item, today) {
  const created = creationDateKey(item);
  if (!created) return 0;
  if (getDayCount(item, today) > 0) return 0;

  let streak = 0;
  let day = shiftDateKey(today, -1);
  // "YYYY-MM-DD" keys compare correctly as strings
  while (
    streak < MAX_LOOKBACK_DAYS &&
    day > created &&
    getDayCount(item, day) === 0
  ) {
    streak += 1;
    day = shiftDateKey(day, -1);
  }
  return streak;
}

export function isMissedFlagged(streak) {
  return streak >= MISSED_FLAG_THRESHOLD;
}
