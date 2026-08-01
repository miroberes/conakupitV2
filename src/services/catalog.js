import * as real from "./catalog.real";
import * as mock from "./catalog.mock";

const impl = import.meta.env.MODE === "mock" ? mock : real;

export const {
  subscribeToCatalog,
  subscribeToCategories,
  saveToCatalog,
  updateCatalogItem,
  createCategory,
  renameCategory,
  deleteCategory,
  deleteCatalogItem,
  moveCatalogItemToCategory,
} = impl;
