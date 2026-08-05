export default function unreadNoteItemUrl({ ownerId, listSlug, itemId }) {
  return `/list-editor/${ownerId}/${listSlug}?openNotes=${itemId}`;
}
