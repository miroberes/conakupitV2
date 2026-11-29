// Alphabetical by name, using the same Slovak-aware comparison as ListOfLists:
// diacritics sort as Slovak readers expect and numbers sort numerically
// ("B2" before "B12"). Shared by the on-screen list and the text export so
// the two can never disagree on order.
export function compareNames(a, b) {
  return a.localeCompare(b, "sk", { numeric: true, sensitivity: "accent" });
}

// Plain-text version of a counter list: just the supplement names, one per
// line, in display order. No counts: it says what is taken, not how often.
export function buildCounterListText(items) {
  return Object.values(items || {})
    .map((item) => item.listItemText)
    .sort(compareNames)
    .join("\n");
}
