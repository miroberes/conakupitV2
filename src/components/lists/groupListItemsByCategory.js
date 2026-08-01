function normalize(text) {
  return text.trim().toLowerCase();
}

function findMatchingCatalogItem(
  text,
  catalogItems,
  categoryById,
  currentUserId,
) {
  const normalized = normalize(text);
  const candidates = catalogItems.filter((catalogItem) => {
    const category = categoryById.get(catalogItem.categoryId);
    return (
      category &&
      (category.isSystem || category.createdBy === currentUserId) &&
      normalize(catalogItem.text) === normalized
    );
  });
  if (candidates.length === 0) return null;
  return (
    candidates.find(
      (catalogItem) => !categoryById.get(catalogItem.categoryId).isSystem,
    ) ?? candidates[0]
  );
}

export default function groupListItemsByCategory(
  items,
  catalogItems,
  categories,
  currentUserId,
  uncategorizedLabel,
) {
  const categoryById = new Map(
    categories.map((category) => [category.id, category]),
  );
  const groups = new Map();

  Object.entries(items).forEach(([id, item]) => {
    const matchedCatalogItem = findMatchingCatalogItem(
      item.listItemText,
      catalogItems,
      categoryById,
      currentUserId,
    );
    const categoryName = matchedCatalogItem
      ? categoryById.get(matchedCatalogItem.categoryId).name
      : uncategorizedLabel;

    if (!groups.has(categoryName)) groups.set(categoryName, []);
    groups.get(categoryName).push({ id, item, matchedCatalogItem });
  });

  return [...groups.entries()]
    .sort(([a], [b]) =>
      a.localeCompare(b, "sk", { numeric: true, sensitivity: "accent" }),
    )
    .map(([categoryName, entries]) => ({
      categoryName,
      entries: entries.sort((a, b) =>
        a.item.listItemText.localeCompare(b.item.listItemText, "sk", {
          numeric: true,
          sensitivity: "accent",
        }),
      ),
    }));
}
