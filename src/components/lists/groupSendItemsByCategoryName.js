export default function groupSendItemsByCategoryName(
  items,
  uncategorizedLabel,
) {
  const groups = new Map();

  items.forEach(({ text, categoryName }) => {
    const key =
      typeof categoryName === "string" && categoryName
        ? categoryName
        : uncategorizedLabel;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(String(text));
  });

  return [...groups.entries()]
    .sort(([a], [b]) =>
      a.localeCompare(b, "sk", { numeric: true, sensitivity: "accent" }),
    )
    .map(([categoryName, entries]) => ({
      categoryName,
      entries: [...entries].sort((a, b) =>
        a.localeCompare(b, "sk", { numeric: true, sensitivity: "accent" }),
      ),
    }));
}
