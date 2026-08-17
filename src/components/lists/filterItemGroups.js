import { foldForSearch } from "../../utils/textNormalize";

export default function filterItemGroups(groups, query) {
  const normalizedQuery = foldForSearch(query);
  return groups
    .map(({ categoryName, categoryId, entries }) => ({
      categoryName,
      categoryId,
      entries: entries.filter(({ item }) =>
        foldForSearch(item.listItemText).startsWith(normalizedQuery),
      ),
    }))
    .filter((group) => group.entries.length > 0);
}
