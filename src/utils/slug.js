export function slugify(name) {
  const base = name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return base || "list";
}

export function hasSlugCollision(lists, ownerId, slug, excludeListId = null) {
  return Object.entries(lists || {}).some(
    ([id, list]) =>
      id !== excludeListId &&
      list.ownerId === ownerId &&
      list.listSlug === slug,
  );
}
