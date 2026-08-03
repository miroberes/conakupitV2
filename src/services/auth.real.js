import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
} from "firebase/auth";
import { doc, onSnapshot, setDoc } from "firebase/firestore";
import { getFirebaseAuth, getFirebaseDb } from "../firebase";

export function subscribeToAuthState(onUserChanged) {
  return onAuthStateChanged(getFirebaseAuth(), (firebaseUser) => {
    onUserChanged(
      firebaseUser
        ? { uid: firebaseUser.uid, email: firebaseUser.email }
        : null,
    );
  });
}

export async function login(email, password) {
  const credential = await signInWithEmailAndPassword(
    getFirebaseAuth(),
    email,
    password,
  );
  return { uid: credential.user.uid, email: credential.user.email };
}

export async function signup(email, password) {
  const credential = await createUserWithEmailAndPassword(
    getFirebaseAuth(),
    email,
    password,
  );
  return { uid: credential.user.uid, email: credential.user.email };
}

export async function logout() {
  await signOut(getFirebaseAuth());
}

export async function resetPassword(email) {
  await sendPasswordResetEmail(getFirebaseAuth(), email);
}

export async function upsertUserProfile(uid, email) {
  await setDoc(doc(getFirebaseDb(), "users", uid), { email }, { merge: true });
}

export async function updateListMateUids(uid, listMateUids) {
  await setDoc(
    doc(getFirebaseDb(), "users", uid),
    { listMateUids },
    { merge: true },
  );
}

export function subscribeToUserProfile(uid, onNext) {
  return onSnapshot(doc(getFirebaseDb(), "users", uid), (snapshot) => {
    onNext(snapshot.exists() ? snapshot.data() : null);
  });
}
