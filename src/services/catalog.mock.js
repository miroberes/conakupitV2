import * as store from "./mockStore";

export function subscribeToCatalog(onNext) {
  return store.subscribeToCatalog(onNext);
}

export async function saveToCatalog(text, category) {
  store.saveToCatalog(text.trim(), category.trim());
}
