export default function groupCatalogItemsByCategory(catalogItems) {
  const groups = {};
  catalogItems.forEach((item) => {
    if (!groups[item.category]) groups[item.category] = [];
    groups[item.category].push(item);
  });
  return Object.keys(groups)
    .sort((a, b) => a.localeCompare(b))
    .map((category) => ({
      category,
      items: [...groups[category]].sort((a, b) =>
        a.text.localeCompare(b.text),
      ),
    }));
}
