import * as real from "./account.real";
import * as mock from "./account.mock";

const impl = import.meta.env.MODE === "mock" ? mock : real;

export const {
  fetchOwnershipManifest,
  deleteOwnCategory,
  deleteUserProfile,
  markAccountDeletionRequested,
  cancelAccountDeletion,
  markAccountDataDeleted,
  reauthenticate,
  deleteAuthUser,
  releaseNickname,
} = impl;
