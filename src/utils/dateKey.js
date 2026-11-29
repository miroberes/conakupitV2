// Day keys are the user's LOCAL calendar date as "YYYY-MM-DD". A "day" of
// supplement doses is what the person experiences as a day, wherever they are,
// so these deliberately use local time, never UTC.
const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const pad = (n) => String(n).padStart(2, "0");

export function toDateKey(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function fromDateKey(key) {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year, month - 1, day);
}

// True only for real calendar dates ("2026-02-30" and "2026-13-01" are not).
export function isDateKey(value) {
  if (typeof value !== "string" || !DATE_KEY_PATTERN.test(value)) return false;
  return toDateKey(fromDateKey(value)) === value;
}

export function shiftDateKey(key, days) {
  const date = fromDateKey(key);
  date.setDate(date.getDate() + days);
  return toDateKey(date);
}

// Locale-aware label for a day key, e.g. "Sun, 29 Nov 2026".
export function formatDateKey(key, locale) {
  return fromDateKey(key).toLocaleDateString(locale, {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}
