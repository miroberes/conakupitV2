import * as store from "./mockStore";

export function subscribeToLists(uid, onNext) {
  return store.subscribeToLists(uid, onNext);
}

// The in-memory store is always "synced", so the sync metadata the real
// service reports (and the includeMetadata option) do not apply here.
export function subscribeToItems(listId, onNext) {
  return store.subscribeToItems(listId, onNext);
}

export async function createList(uid, name, listSlug, listType) {
  store.createList(uid, name, listSlug, listType);
}

export async function updateList(listId, name, listSlug, notesEnabled) {
  store.updateListName(listId, name, listSlug, notesEnabled);
}

export async function deleteList(listId, ownerUid) {
  store.deleteList(listId, ownerUid);
}

export async function createItem(listId, text, createdBy, categoryId) {
  store.createItem(listId, text, createdBy, categoryId);
}

export async function createCounterItem(listId, text, createdBy, categoryId) {
  store.createCounterItem(listId, text, createdBy, categoryId);
}

export async function updateCounterItem(listId, itemId, fields) {
  store.updateCounterItem(listId, itemId, fields);
}

export async function adjustItemCount(listId, itemId, dateKey, delta) {
  store.adjustItemCount(listId, itemId, dateKey, delta);
}

export async function setItemDayCount(listId, itemId, dateKey, count) {
  store.setItemDayCount(listId, itemId, dateKey, count);
}

export async function resetItemCounts(listId, itemIds, dateKey) {
  store.resetItemCounts(listId, itemIds, dateKey);
}

export async function updateItem(listId, itemId, fields) {
  store.updateItem(listId, itemId, fields);
}

export async function markItemDone(listId, itemId, uid, nickname) {
  store.markItemDone(listId, itemId, uid, nickname);
}

export async function markItemUndone(listId, itemId, uid, nickname) {
  store.markItemUndone(listId, itemId, uid, nickname);
}

export async function deleteItem(listId, itemId) {
  store.deleteItem(listId, itemId);
}

export function subscribeToNotes(listId, itemId, onNext) {
  return store.subscribeToNotes(listId, itemId, onNext);
}

export async function createNote(listId, itemId, noteText, uid, nickname) {
  store.createNote(listId, itemId, noteText, uid, nickname);
}

export async function deleteNote(listId, itemId, noteId) {
  store.deleteNote(listId, itemId, noteId);
}

export async function removeShare(listId, uid) {
  store.removeShare(listId, uid);
}

export async function markNotesViewed(listId, itemId, uid) {
  store.markNotesViewed(listId, itemId, uid);
}

export async function markNotesUnread(listId, itemId, uid) {
  store.markNotesUnread(listId, itemId, uid);
}

export async function createListWithItems(
  uid,
  listName,
  listSlug,
  items,
  listType,
) {
  return store.createListWithItems(uid, listName, listSlug, items, listType);
}
