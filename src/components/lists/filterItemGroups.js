import { foldForSearch } from "../../utils/textNormalize";

export default function filterItemGroups(groups, query) {
  const normalizedQuery = foldForSearch(query);
  return groups
    .map(({ categoryName, categoryId, entries }) => {
      const categoryMatches = foldForSearch(categoryName).includes(
        normalizedQuery,
      );
      const filteredEntries = categoryMatches
        ? entries
        : entries.filter(({ item }) =>
            foldForSearch(item.listItemText).includes(normalizedQuery),
          );
      return { categoryName, categoryId, entries: filteredEntries };
    })
    .filter((group) => group.entries.length > 0);
}
