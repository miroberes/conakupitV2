import React, { createContext, useContext, useEffect, useState } from "react";
import {
  login as authLogin,
  logout as authLogout,
  resetPassword as authResetPassword,
  signup as authSignup,
  subscribeToAuthState,
  subscribeToUserProfile,
  upsertUserProfile,
} from "../services/auth";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState(null);
  const [passwordResetSent, setPasswordResetSent] = useState(false);
  const [profile, setProfile] = useState(null);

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

  const login = async (email, password) => {
    setAuthError(null);
    try {
      const loggedInUser = await authLogin(email, password);
      await upsertUserProfile(loggedInUser.uid, loggedInUser.email);
    } catch (err) {
      setAuthError(err.message);
    }
  };

  const signup = async (email, password) => {
    setAuthError(null);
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

  const clearAuthError = () => setAuthError(null);

  const isAdmin = profile?.role === "admin";
  const canEditCatalog = profile?.catalogEnabled !== false;

  const value = {
    user,
    loading,
    authError,
    passwordResetSent,
    isAdmin,
    canEditCatalog,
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
