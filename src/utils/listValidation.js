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
