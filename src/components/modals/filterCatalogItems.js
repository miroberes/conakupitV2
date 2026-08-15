import { foldForSearch } from "../../utils/textNormalize";

export default function filterCatalogItems(items, categories, query) {
  const normalizedQuery = foldForSearch(query);
  const categoryById = new Map(
    categories.map((category) => [category.id, category]),
  );

  return items
    .map((item) => ({ item, category: categoryById.get(item.categoryId) }))
    .filter(({ category }) => category)
    .filter(
      ({ item, category }) =>
        foldForSearch(item.text).includes(normalizedQuery) ||
        foldForSearch(category.name).includes(normalizedQuery),
    )
    .map(({ item }) => item)
    .sort((a, b) => a.text.localeCompare(b.text));
}
