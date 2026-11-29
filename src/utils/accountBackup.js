import { sanitizeHistory } from "./counterHistory";
import { isCounterList, LIST_TYPE_COUNTER } from "./listType";

export class InvalidBackupFileError extends Error {
  constructor(code) {
    super(`Invalid backup file: ${code}`);
    this.name = "InvalidBackupFileError";
    this.code = code;
  }
}

export function buildBackupPayload({ lists, items, categories, ownerId }) {
  const categoryNameById = new Map(
    (categories || []).map((category) => [category.id, category.name]),
  );

  const ownCategoryNames = (categories || [])
    .filter((category) => !category.isSystem && category.createdBy === ownerId)
    .map((category) => category.name);

  const ownedLists = Object.entries(lists || {})
    .filter(([, list]) => list.ownerId === ownerId)
    .map(([listId, list]) => {
      const listItems = Object.values((items || {})[listId] || {});
      const isCounter = isCounterList(list);
      return {
        listName: list.listName,
        // Counter fields are only written for counter lists, so backups of
        // shopping-only accounts stay byte-identical to the original format
        // and old backup files (which lack them) keep restoring unchanged.
        ...(isCounter && { listType: LIST_TYPE_COUNTER }),
        items: listItems.map((item) => ({
          text: item.listItemText,
          categoryName: item.categoryId
            ? (categoryNameById.get(item.categoryId) ?? null)
            : null,
          done: !!item.listItemDone,
          ...(isCounter && { history: sanitizeHistory(item.history) }),
        })),
      };
    });

  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    categories: ownCategoryNames,
    lists: ownedLists,
  };
}

export function parseBackupFile(rawText) {
  let data;
  try {
    data = JSON.parse(rawText);
  } catch {
    throw new InvalidBackupFileError("not-json");
  }

  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new InvalidBackupFileError("not-an-object");
  }
  if (data.version !== 1) {
    throw new InvalidBackupFileError("unsupported-version");
  }
  if (!Array.isArray(data.categories)) {
    throw new InvalidBackupFileError("invalid-categories");
  }
  if (!Array.isArray(data.lists)) {
    throw new InvalidBackupFileError("invalid-lists");
  }

  return data;
}
