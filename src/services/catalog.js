import * as real from "./catalog.real";
import * as mock from "./catalog.mock";

const impl = import.meta.env.MODE === "mock" ? mock : real;

export const {
  subscribeToCatalog,
  saveToCatalog,
  updateCatalogItem,
  renameCategory,
  deleteCatalogItem,
} = impl;
