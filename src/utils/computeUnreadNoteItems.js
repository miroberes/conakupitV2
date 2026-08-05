import hasUnreadNotes, { toMillis } from "./hasUnreadNotes";
import { slugify } from "./slug";

export default function computeUnreadNoteItems({
  lists,
  items,
  otherListsItems,
  currentListId,
  uid,
}) {
  if (!lists || !uid) return [];

  // Check if any non-current list is owned by a different user and has items available
  let hasOtherOwnersItems = false;
  Object.entries(lists).forEach(([listId, list]) => {
    if (listId !== currentListId && list.ownerId !== uid && otherListsItems[listId]) {
      hasOtherOwnersItems = true;
    }
  });

  const entries = [];
  Object.entries(lists).forEach(([listId, list]) => {
    // Skip current list if there are items from other owners available
    if (listId === currentListId && hasOtherOwnersItems) return;

    const listItems = listId === currentListId ? items : otherListsItems[listId];
    if (!listItems) return;

    Object.entries(listItems).forEach(([itemId, item]) => {
      if (!hasUnreadNotes(item, uid)) return;
      entries.push({
        listId,
        ownerId: list.ownerId,
        listSlug: list.listSlug || slugify(list.listName),
        listName: list.listName,
        itemId,
        itemText: item.listItemText,
        lastNoteAt: item.lastNoteAt,
      });
    });
  });

  return entries.sort((a, b) => toMillis(b.lastNoteAt) - toMillis(a.lastNoteAt));
}
