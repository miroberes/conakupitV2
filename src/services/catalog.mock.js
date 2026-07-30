import * as store from "./mockStore";

export function subscribeToCatalog(onNext) {
  return store.subscribeToCatalog(onNext);
}

export async function saveToCatalog(text, category, uid) {
  store.saveToCatalog(text.trim(), category.trim(), uid);
}

export async function updateCatalogItem(id, { text, category }) {
  store.updateCatalogItem(id, { text: text.trim(), category: category.trim() });
}

export async function deleteCatalogItem(id) {
  store.deleteCatalogItem(id);
}
