export function toMillis(value) {
  if (value && typeof value.toMillis === "function") {
    return value.toMillis();
  }
  return value ?? 0;
}

export default function hasUnreadNotes(item, uid) {
  if (!item?.lastNoteAt) return false;
  return toMillis(item.lastNoteAt) > toMillis(item.notesViewedBy?.[uid]);
}
