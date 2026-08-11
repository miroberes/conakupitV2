import {
  loginWithCredentials,
  logoutCurrentUser,
  signupWithCredentials,
  subscribeToAuthState as storeSubscribeToAuthState,
  subscribeToUserProfile as storeSubscribeToUserProfile,
  upsertUser,
  checkNicknameAvailable as storeCheckNicknameAvailable,
  claimNickname as storeClaimNickname,
  fetchNicknames as storeFetchNicknames,
} from "./mockStore";

export function subscribeToAuthState(onUserChanged) {
  return storeSubscribeToAuthState(onUserChanged);
}

export async function login(email, password) {
  return loginWithCredentials(email, password);
}

export async function signup(email, password) {
  return signupWithCredentials(email, password);
}

export async function logout() {
  logoutCurrentUser();
}

export async function resetPassword() {
  // No-op: simulates a successful "password reset email sent" confirmation.
}

export async function upsertUserProfile(uid, email) {
  upsertUser(uid, email);
}

export async function updateListMateUids() {
  // No-op: the mock derives listmates on the fly from listsById in
  // mockStore.subscribeToCategories (see Task 5), so there is nothing to
  // persist here.
}

export function subscribeToUserProfile(uid, onNext) {
  return storeSubscribeToUserProfile(uid, onNext);
}

export async function checkNicknameAvailable(nickname) {
  return storeCheckNicknameAvailable(nickname);
}

export async function claimNickname(uid, nickname, options) {
  storeClaimNickname(uid, nickname, options);
}

export async function fetchNicknames(uids) {
  return storeFetchNicknames(uids);
}
