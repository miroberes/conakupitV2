import * as store from "./mockStore";

export function subscribeToIncomingListSends(uid, onNext) {
  return store.subscribeToIncomingListSends(uid, onNext);
}

export async function createListSend(
  fromUid,
  fromNickname,
  toUid,
  listName,
  items,
) {
  return store.createListSend(fromUid, fromNickname, toUid, listName, items);
}

export async function declineListSend(sendId) {
  store.declineListSend(sendId);
}

export async function acceptListSend(
  sendId,
  resolvedItems,
  uid,
  listName,
  listSlug,
) {
  return store.acceptListSend(sendId, resolvedItems, uid, listName, listSlug);
}
