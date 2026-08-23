import * as real from "./lists.real";
import * as mock from "./lists.mock";

const impl = import.meta.env.MODE === "mock" ? mock : real;

export const {
  subscribeToLists,
  subscribeToItems,
  createList,
  createListWithItems,
  updateList,
  deleteList,
  createItem,
  updateItem,
  deleteItem,
  markItemDone,
  markItemUndone,
  subscribeToNotes,
  createNote,
  deleteNote,
  markNotesUnread,
  markNotesViewed,
  findUserByEmail,
  shareList,
  removeShare,
} = impl;
