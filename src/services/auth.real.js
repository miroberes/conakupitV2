import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
} from "firebase/auth";
import {
  doc,
  getDoc,
  onSnapshot,
  setDoc,
  writeBatch,
} from "firebase/firestore";
import { getFirebaseAuth, getFirebaseDb } from "../firebase";
import { normalizeNicknameKey } from "../utils/nickname";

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
  const ref = doc(getFirebaseDb(), "users", uid);
  // On a client with no local cache entry for this doc yet (a fresh
  // browser/device), a merge write's optimistic local view is computed
  // against an unknown base — it shows ONLY the fields just written,
  // silently dropping pre-existing ones like `nickname` until the
  // server round-trip completes moments later. Any profile listener
  // already attached (e.g. AuthContext's nickname-gate check) sees that
  // incomplete snapshot first, so the gate flashes for an account that
  // already has a nickname. Reading the doc first warms the local cache
  // with the full document, so the merge write's local view — and any
  // listener watching the same path — always reflects existing fields.
  await getDoc(ref);
  await setDoc(ref, { email }, { merge: true });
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

export async function checkNicknameAvailable(nickname) {
  const key = normalizeNicknameKey(nickname);
  const snap = await getDoc(doc(getFirebaseDb(), "nicknames", key));
  return !snap.exists();
}

export async function claimNickname(
  uid,
  nickname,
  { email, previousNickname } = {},
) {
  const db = getFirebaseDb();
  const key = normalizeNicknameKey(nickname);
  const previousKey = previousNickname
    ? normalizeNicknameKey(previousNickname)
    : null;
  const batch = writeBatch(db);
  if (previousKey !== key) {
    batch.set(doc(db, "nicknames", key), { uid });
    if (previousKey) {
      batch.delete(doc(db, "nicknames", previousKey));
    }
  }
  const userFields = { nickname };
  if (email) userFields.email = email;
  batch.set(doc(db, "users", uid), userFields, { merge: true });
  try {
    await batch.commit();
  } catch (err) {
    if (err.code === "permission-denied") {
      const takenError = new Error("Nickname already taken");
      takenError.code = "nickname/taken";
      throw takenError;
    }
    throw err;
  }
}

export async function fetchNicknames(uids) {
  const db = getFirebaseDb();
  const entries = await Promise.all(
    uids.map(async (uid) => {
      const snap = await getDoc(doc(db, "users", uid));
      return [uid, snap.exists() ? snap.data().nickname : undefined];
    }),
  );
  return Object.fromEntries(entries);
}
