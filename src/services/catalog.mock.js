import * as store from "./mockStore";

export function subscribeToCatalog(onNext) {
  return store.subscribeToCatalog(onNext);
}

export async function saveToCatalog(text, category, uid) {
  store.saveToCatalog(text.trim(), category.trim(), uid);
}

export async function updateCatalogItem(id, { text, category }) {
  const fields = {};
  if (text !== undefined) fields.text = text.trim();
  if (category !== undefined) fields.category = category.trim();
  store.updateCatalogItem(id, fields);
}

export async function renameCategory(ids, newCategory) {
  store.renameCategory(ids, newCategory.trim());
}

export async function deleteCatalogItem(id) {
  store.deleteCatalogItem(id);
}
