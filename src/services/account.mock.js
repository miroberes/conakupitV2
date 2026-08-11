import * as store from "./mockStore";

export async function fetchOwnershipManifest(uid) {
  return store.getAccountOwnershipManifest(uid);
}

export async function deleteOwnCategory(categoryId) {
  store.deleteOwnCategory(categoryId);
}

export async function deleteUserProfile(uid) {
  store.deleteUserProfile(uid);
}

export async function markAccountDeletionRequested(uid) {
  store.markAccountDeletionRequested(uid);
}

export async function markAccountDataDeleted(uid) {
  store.markAccountDataDeleted(uid);
}

export async function cancelAccountDeletion(uid) {
  store.cancelAccountDeletion(uid);
}

export async function reauthenticate(email, password) {
  store.reauthenticateCurrentUser(email, password);
}

export async function deleteAuthUser() {
  store.deleteCurrentUserAccount();
}

export async function releaseNickname(nickname) {
  store.releaseNickname(nickname);
}
