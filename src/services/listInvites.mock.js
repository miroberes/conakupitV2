import * as store from "./mockStore";

export function createListInvite(
  listId,
  listName,
  fromUid,
  fromNickname,
  toEmailKey,
) {
  return Promise.resolve(
    store.createListInvite(listId, listName, fromUid, fromNickname, toEmailKey),
  );
}

export function subscribeToIncomingListInvites(emailKey, onNext) {
  return store.subscribeToIncomingListInvites(emailKey, onNext);
}

export async function acceptListInvite(id, listId, uid) {
  // store.acceptListInvite already skips the member add when uid is present,
  // so the real path's `alreadyMember` arg needs no mock equivalent.
  store.acceptListInvite(id, listId, uid);
}

export async function declineListInvite(id) {
  store.declineListInvite(id);
}
