import * as store from "./mockStore";

export function subscribeToIncomingListSends(emailKey, onNext) {
  return store.subscribeToIncomingListSends(emailKey, onNext);
}

export async function createListSend(
  fromUid,
  fromNickname,
  toEmailKey,
  listName,
  items,
) {
  return store.createListSend(
    fromUid,
    fromNickname,
    toEmailKey,
    listName,
    items,
  );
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
