export default function notesDisabledScope(listNotesEnabled, itemNotesEnabled) {
  if (listNotesEnabled === false) return "list";
  if (itemNotesEnabled === false) return "item";
  return null;
}
