import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import {
  EmailAuthProvider,
  deleteUser,
  reauthenticateWithCredential,
} from "firebase/auth";
import { getFirebaseAuth, getFirebaseDb } from "../firebase";
import { deleteCategory } from "./catalog.real";
import { normalizeNicknameKey } from "../utils/nickname";

export async function fetchOwnershipManifest(uid) {
  const db = getFirebaseDb();

  const listsSnap = await getDocs(
    query(collection(db, "lists"), where("members", "array-contains", uid)),
  );
  const ownedLists = [];
  const memberOnlyLists = [];
  listsSnap.forEach((d) => {
    const data = d.data();
    const entry = { id: d.id, listName: data.listName };
    if (data.ownerId === uid) {
      ownedLists.push(entry);
    } else {
      memberOnlyLists.push(entry);
    }
  });

  const categoriesSnap = await getDocs(
    query(
      collection(db, "catalogCategories"),
      where("createdBy", "==", uid),
      where("isSystem", "==", false),
    ),
  );
  const ownCategories = [];
  categoriesSnap.forEach((d) => {
    ownCategories.push({ id: d.id, name: d.data().name });
  });

  return { ownedLists, memberOnlyLists, ownCategories };
}

export async function deleteOwnCategory(categoryId) {
  const db = getFirebaseDb();
  const itemsSnap = await getDocs(
    query(
      collection(db, "catalogItems"),
      where("categoryId", "==", categoryId),
    ),
  );
  const itemIds = [];
  itemsSnap.forEach((d) => itemIds.push(d.id));
  await deleteCategory(categoryId, itemIds);
}

export async function deleteUserProfile(uid) {
  await deleteDoc(doc(getFirebaseDb(), "users", uid));
}

export async function markAccountDeletionRequested(uid) {
  await setDoc(
    doc(getFirebaseDb(), "users", uid),
    { accountDeletionRequestedAt: serverTimestamp() },
    { merge: true },
  );
}

export async function cancelAccountDeletion(uid) {
  await updateDoc(doc(getFirebaseDb(), "users", uid), {
    accountDeletionRequestedAt: deleteField(),
  });
}

export async function markAccountDataDeleted(uid) {
  await setDoc(doc(getFirebaseDb(), "users", uid), {
    accountDeletionRequestedAt: serverTimestamp(),
    allDataDeleted: true,
    dataDeletedAt: serverTimestamp(),
  });
}

export async function reauthenticate(email, password) {
  const auth = getFirebaseAuth();
  const credential = EmailAuthProvider.credential(email, password);
  await reauthenticateWithCredential(auth.currentUser, credential);
}

export async function deleteAuthUser() {
  await deleteUser(getFirebaseAuth().currentUser);
}

export async function releaseNickname(nickname) {
  await deleteDoc(
    doc(getFirebaseDb(), "nicknames", normalizeNicknameKey(nickname)),
  );
}
