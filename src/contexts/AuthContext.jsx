import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  login as authLogin,
  logout as authLogout,
  resetPassword as authResetPassword,
  signup as authSignup,
  subscribeToAuthState,
  subscribeToUserProfile,
  updateListMateUids,
  upsertUserProfile,
} from "../services/auth";
import { subscribeToLists } from "../services/lists";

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
  const [listMateUids, setListMateUids] = useState([]);
  const listMateUidsRef = useRef([]);

  useEffect(() => {
    const unsubscribe = subscribeToAuthState((currentUser) => {
      setUser(currentUser);
      setLoading(false);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!user) {
      setProfile(null);
      return undefined;
    }
    const unsubscribe = subscribeToUserProfile(user.uid, setProfile);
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

  const signup = async (email, password) => {
    setAuthError(null);
    setShowMigrationNotice(false);
    try {
      const signedUpUser = await authSignup(email, password);
      await upsertUserProfile(signedUpUser.uid, signedUpUser.email);
    } catch (err) {
      setAuthError(err.message);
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
    login,
    signup,
    logout,
    resetPassword,
    clearAuthError,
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
