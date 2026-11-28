// A list without a `listType` field is a regular shopping list (every list
// created before counter lists existed), so no data migration is needed.
export const LIST_TYPE_SHOPPING = "shopping";
export const LIST_TYPE_COUNTER = "counter";

export function isCounterList(list) {
  return list?.listType === LIST_TYPE_COUNTER;
}
