import * as real from "./lists.real";
import * as mock from "./lists.mock";

const impl = import.meta.env.MODE === "mock" ? mock : real;

export const {
  subscribeToLists,
  subscribeToItems,
  createList,
  updateList,
  hasItems,
  deleteList,
  createItem,
  updateItem,
  deleteItem,
  markItemDone,
  markItemUndone,
  subscribeToNotes,
  createNote,
  deleteNote,
  findUserByEmail,
  shareList,
  removeShare,
} = impl;
