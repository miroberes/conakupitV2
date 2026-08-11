import * as real from "./auth.real";
import * as mock from "./auth.mock";

const impl = import.meta.env.MODE === "mock" ? mock : real;

export const {
  subscribeToAuthState,
  login,
  signup,
  logout,
  resetPassword,
  upsertUserProfile,
  subscribeToUserProfile,
  updateListMateUids,
  checkNicknameAvailable,
  claimNickname,
  fetchNicknames,
} = impl;
