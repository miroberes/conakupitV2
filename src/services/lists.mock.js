import * as store from "./mockStore";

export function subscribeToLists(uid, onNext) {
  return store.subscribeToLists(uid, onNext);
}

export function subscribeToItems(listId, onNext) {
  return store.subscribeToItems(listId, onNext);
}

export async function createList(uid, name, listSlug) {
  store.createList(uid, name, listSlug);
}

export async function updateList(listId, name, listSlug, notesEnabled) {
  store.updateListName(listId, name, listSlug, notesEnabled);
}

export async function deleteList(listId) {
  store.deleteList(listId);
}

export async function createItem(listId, text, createdBy, categoryId) {
  store.createItem(listId, text, createdBy, categoryId);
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

export async function findUserByEmail(email) {
  return store.findUserByEmail(email);
}

export async function shareList(listId, inviteeUid) {
  store.shareList(listId, inviteeUid);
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

export async function createListWithItems(uid, listName, listSlug, items) {
  return store.createListWithItems(uid, listName, listSlug, items);
}
