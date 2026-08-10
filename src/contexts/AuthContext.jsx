import { createContext, useContext, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  login as authLogin,
  logout as authLogout,
  resetPassword as authResetPassword,
  signup as authSignup,
  subscribeToAuthState,
  subscribeToUserProfile,
  updateListMateUids,
  upsertUserProfile,
  checkNicknameAvailable,
  claimNickname,
} from "../services/auth";
import { deleteList, removeShare, subscribeToLists } from "../services/lists";
import {
  cancelAccountDeletion,
  deleteAuthUser,
  deleteOwnCategory,
  deleteUserProfile,
  fetchOwnershipManifest,
  markAccountDataDeleted,
  markAccountDeletionRequested,
  reauthenticate,
  releaseNickname,
} from "../services/account";
import { isValidNickname, normalizeNicknameKey } from "../utils/nickname";

const MIGRATION_HINT_ERROR_CODES = [
  "auth/invalid-credential",
  "auth/wrong-password",
  "auth/user-not-found",
];

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState(null);
  const [showMigrationNotice, setShowMigrationNotice] = useState(false);
  const [passwordResetSent, setPasswordResetSent] = useState(false);
  const [profile, setProfile] = useState(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [listMateUids, setListMateUids] = useState([]);
  const listMateUidsRef = useRef([]);
  const { t } = useTranslation();
  const [deletionManifest, setDeletionManifest] = useState(null);
  const [loadingDeletionManifest, setLoadingDeletionManifest] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteAccountError, setDeleteAccountError] = useState(null);

  useEffect(() => {
    const unsubscribe = subscribeToAuthState((currentUser) => {
      setUser(currentUser);
      setLoading(false);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    // Deletion state is per-account and must not survive a user switch on
    // the same device/session (e.g. A's failed-deletion error or manifest
    // showing up for B after A logs out and B logs in).
    setDeletionManifest(null);
    setDeleteAccountError(null);
    setDeletingAccount(false);
    setProfileLoaded(false);
    if (!user) {
      setProfile(null);
      return undefined;
    }
    const unsubscribe = subscribeToUserProfile(user.uid, (nextProfile) => {
      setProfile(nextProfile);
      setProfileLoaded(true);
    });
    return unsubscribe;
  }, [user]);

  useEffect(() => {
    if (!user) {
      setListMateUids([]);
      listMateUidsRef.current = [];
      return undefined;
    }
    const unsubscribe = subscribeToLists(
      user.uid,
      (lists) => {
        const mateUids = [
          ...new Set(Object.values(lists).flatMap((l) => l.members)),
        ].filter((uid) => uid !== user.uid);
        const prev = listMateUidsRef.current;
        const changed =
          prev.length !== mateUids.length ||
          !prev.every((uid) => mateUids.includes(uid));
        if (changed) {
          listMateUidsRef.current = mateUids;
          setListMateUids(mateUids);
          updateListMateUids(user.uid, mateUids).catch((err) =>
            console.error("Failed to persist list memberships:", err),
          );
        }
      },
      (err) => console.error("Failed to sync list memberships:", err),
    );
    return unsubscribe;
  }, [user]);

  const login = async (email, password) => {
    setAuthError(null);
    setShowMigrationNotice(false);
    try {
      const loggedInUser = await authLogin(email, password);
      await upsertUserProfile(loggedInUser.uid, loggedInUser.email);
    } catch (err) {
      if (MIGRATION_HINT_ERROR_CODES.includes(err.code)) {
        setShowMigrationNotice(true);
      } else {
        setAuthError(err.message);
      }
    }
  };

  const signup = async (email, password, nickname) => {
    setAuthError(null);
    setShowMigrationNotice(false);
    if (!isValidNickname(nickname)) {
      setAuthError(t("nickname.invalid"));
      return;
    }
    try {
      const available = await checkNicknameAvailable(nickname);
      if (!available) {
        setAuthError(t("nickname.taken"));
        return;
      }
      const signedUpUser = await authSignup(email, password);
      try {
        await claimNickname(signedUpUser.uid, nickname, {
          email: signedUpUser.email,
        });
      } catch (err) {
        setAuthError(
          err.code === "nickname/taken" ? t("nickname.taken") : err.message,
        );
      }
    } catch (err) {
      setAuthError(err.message);
    }
  };

  // Allows changing only the casing/diacritics of your own current
  // nickname (e.g. "Miro" -> "míro") without a false "already taken"
  // rejection: normalizeNicknameKey treats them as the same reservation,
  // which the pre-check's getDoc can't distinguish from "taken by someone
  // else" — so skip it entirely when the normalized key hasn't changed.
  const updateNickname = async (nickname) => {
    if (!user) return;
    if (nickname === profile?.nickname) return;
    if (!isValidNickname(nickname)) {
      throw new Error(t("nickname.invalid"));
    }
    const sameKey =
      profile?.nickname &&
      normalizeNicknameKey(nickname) === normalizeNicknameKey(profile.nickname);
    if (!sameKey) {
      const available = await checkNicknameAvailable(nickname);
      if (!available) {
        throw new Error(t("nickname.taken"));
      }
    }
    try {
      await claimNickname(user.uid, nickname, {
        previousNickname: profile?.nickname,
      });
    } catch (err) {
      if (err.code === "nickname/taken") {
        throw new Error(t("nickname.taken"));
      }
      throw err;
    }
  };

  const logout = async () => {
    await authLogout();
  };

  const resetPassword = async (email) => {
    setAuthError(null);
    setPasswordResetSent(false);
    try {
      await authResetPassword(email);
      setPasswordResetSent(true);
    } catch (err) {
      setAuthError(err.message);
    }
  };

  const loadDeletionManifest = async () => {
    if (!user) return;
    setLoadingDeletionManifest(true);
    try {
      setDeletionManifest(await fetchOwnershipManifest(user.uid));
    } catch (err) {
      setDeleteAccountError(err.message);
    } finally {
      setLoadingDeletionManifest(false);
    }
  };

  const deleteAccount = async (password) => {
    if (!user) return;
    setDeleteAccountError(null);
    setDeletingAccount(true);
    try {
      try {
        await reauthenticate(user.email, password);
      } catch (reauthErr) {
        setDeleteAccountError(reauthErr.message);
        return;
      }
      if (!profile?.allDataDeleted) {
        if (!profile?.accountDeletionRequestedAt) {
          await markAccountDeletionRequested(user.uid);
        }
        const manifest = await fetchOwnershipManifest(user.uid);
        const results = await Promise.allSettled([
          ...manifest.ownedLists.map((l) => deleteList(l.id)),
          ...manifest.memberOnlyLists.map((l) => removeShare(l.id, user.uid)),
          ...manifest.ownCategories.map((c) => deleteOwnCategory(c.id)),
        ]);
        const failed = results.filter((r) => r.status === "rejected");
        if (failed.length > 0) {
          setDeletionManifest(await fetchOwnershipManifest(user.uid));
          setDeleteAccountError(
            t("profile.deleteAccountPartialFailure", { count: failed.length }),
          );
          return;
        }
        // Best-effort: fires unconditionally right before deleting the
        // profile doc (rather than inside the allSettled cascade above) so a
        // retry after a partial-failure never re-runs it against an
        // already-released reservation — profile.nickname only becomes
        // available again once markAccountDataDeleted/deleteUserProfile
        // rewrites the doc, so on retry it would still hold the OLD
        // (already-released) value, and Firestore's delete rule denies a
        // delete on a nonexistent doc. A stray dangling reservation is a far
        // cheaper failure mode than a permanently bricked deletion.
        if (profile?.nickname) {
          await releaseNickname(profile.nickname).catch(() => {});
        }
        await deleteUserProfile(user.uid);
      }
      await deleteAuthUser();
    } catch (err) {
      if (err.code && err.code.startsWith("auth/")) {
        await markAccountDataDeleted(user.uid).catch(() => {});
        setDeleteAccountError(t("profile.deleteAccountAuthFailure"));
      } else {
        setDeleteAccountError(err.message);
      }
    } finally {
      setDeletingAccount(false);
    }
  };

  const cancelDeletion = async () => {
    if (!user) return;
    setDeleteAccountError(null);
    setDeletingAccount(true);
    try {
      await cancelAccountDeletion(user.uid);
    } catch (err) {
      setDeleteAccountError(err.message);
    } finally {
      setDeletingAccount(false);
    }
  };

  const clearAuthError = () => {
    setAuthError(null);
    setShowMigrationNotice(false);
  };

  const isAdmin = profile?.role === "admin";

  const value = {
    user,
    loading,
    authError,
    showMigrationNotice,
    passwordResetSent,
    isAdmin,
    listMateUids,
    profile,
    profileLoaded,
    login,
    signup,
    logout,
    resetPassword,
    updateNickname,
    clearAuthError,
    deletionManifest,
    loadingDeletionManifest,
    loadDeletionManifest,
    deletingAccount,
    deleteAccountError,
    deleteAccount,
    cancelDeletion,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return context;
}
