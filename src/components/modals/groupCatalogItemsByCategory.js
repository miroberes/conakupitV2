export default function groupCatalogItemsByCategory(categories, items) {
  return [...categories]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((category) => ({
      category,
      items: items
        .filter((item) => item.categoryId === category.id)
        .sort((a, b) => a.text.localeCompare(b.text)),
    }));
}
