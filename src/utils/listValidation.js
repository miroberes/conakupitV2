export function isDuplicateListItem(items, text) {
  if (!items) return false;
  const normalized = text.trim().toLowerCase();
  return Object.values(items).some(
    (item) => item.listItemText.trim().toLowerCase() === normalized,
  );
}

export function isNameTooShort(text) {
  return text.trim().length < 3;
}

export function splitBatchLines(text) {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

export function findInvalidBatchLine(items, lines) {
  const seen = new Set();
  for (const line of lines) {
    if (isNameTooShort(line)) return { line, reason: "tooShort" };
    if (isDuplicateListItem(items, line)) {
      return { line, reason: "duplicateExisting" };
    }
    const normalized = line.trim().toLowerCase();
    if (seen.has(normalized)) return { line, reason: "duplicateInBatch" };
    seen.add(normalized);
  }
  return null;
}
