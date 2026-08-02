export default function groupListItemsByCategory(
  items,
  categories,
  uncategorizedLabel,
) {
  const categoryById = new Map(categories.map((c) => [c.id, c]));
  const groups = new Map();

  Object.entries(items).forEach(([id, item]) => {
    const category = item.categoryId && categoryById.get(item.categoryId);
    const categoryName = category ? category.name : uncategorizedLabel;

    if (!groups.has(categoryName)) groups.set(categoryName, []);
    groups.get(categoryName).push({ id, item });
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
