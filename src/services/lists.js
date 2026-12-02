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
  createCounterItem,
  updateCounterItem,
  adjustItemCount,
  setItemDayCount,
  resetItemCounts,
  updateItem,
  deleteItem,
  markItemDone,
  markItemUndone,
  subscribeToNotes,
  createNote,
  deleteNote,
  markNotesUnread,
  markNotesViewed,
  removeShare,
} = impl;
