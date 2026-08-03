import * as store from "./mockStore";

export function subscribeToCatalog(categoryIds, onNext) {
  return store.subscribeToCatalog(categoryIds, onNext);
}

export function subscribeToCategories(uid, listMateUids, onNext) {
  return store.subscribeToCategories(uid, onNext);
}

export async function createCategory(name, createdBy, isSystem) {
  return store.createCategory(name.trim(), createdBy, isSystem);
}

export async function renameCategory(categoryId, newName) {
  store.renameCategory(categoryId, newName.trim());
}

export async function deleteCategory(categoryId, itemIds) {
  store.deleteCategory(categoryId, itemIds);
}

export async function saveToCatalog(text, categoryId, uid) {
  store.saveToCatalog(text.trim(), categoryId, uid);
}

export async function updateCatalogItem(id, { text }) {
  store.updateCatalogItem(id, { text: text.trim() });
}

export async function moveCatalogItemToCategory(id, categoryId) {
  store.updateCatalogItem(id, { categoryId });
}

export async function deleteCatalogItem(id) {
  store.deleteCatalogItem(id);
}
