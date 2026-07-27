import React, { createContext, useContext, useEffect, useState } from "react";
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
} from "firebase/auth";
import { doc, setDoc } from "firebase/firestore";
import { auth, db } from "../firebase";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState(null);
  const [passwordResetSent, setPasswordResetSent] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setLoading(false);
    });
    return unsubscribe;
  }, []);

  const saveUserProfile = async (firebaseUser) => {
    await setDoc(
      doc(db, "users", firebaseUser.uid),
      { email: firebaseUser.email },
      { merge: true },
    );
  };

  const login = async (email, password) => {
    setAuthError(null);
    try {
      const credential = await signInWithEmailAndPassword(
        auth,
        email,
        password,
      );
      await saveUserProfile(credential.user);
    } catch (err) {
      setAuthError(err.message);
    }
  };

  const signup = async (email, password) => {
    setAuthError(null);
    try {
      const credential = await createUserWithEmailAndPassword(
        auth,
        email,
        password,
      );
      await saveUserProfile(credential.user);
    } catch (err) {
      setAuthError(err.message);
    }
  };

  const logout = async () => {
    await signOut(auth);
  };

  const resetPassword = async (email) => {
    setAuthError(null);
    setPasswordResetSent(false);
    try {
      await sendPasswordResetEmail(auth, email);
      setPasswordResetSent(true);
    } catch (err) {
      setAuthError(err.message);
    }
  };

  const clearAuthError = () => setAuthError(null);

  const value = {
    user,
    loading,
    authError,
    passwordResetSent,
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
