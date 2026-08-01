import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import { getFirebaseDb } from "../firebase";

export function subscribeToCatalog(onNext, onError) {
  return onSnapshot(
    collection(getFirebaseDb(), "catalogItems"),
    (snapshot) => {
      onNext(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })));
    },
    onError,
  );
}

export function subscribeToCategories(onNext, onError) {
  return onSnapshot(
    collection(getFirebaseDb(), "catalogCategories"),
    (snapshot) => {
      onNext(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })));
    },
    onError,
  );
}

export async function createCategory(name, createdBy, isSystem) {
  const ref = await addDoc(collection(getFirebaseDb(), "catalogCategories"), {
    name: name.trim(),
    createdBy,
    isSystem,
    createdAt: serverTimestamp(),
  });
  return ref.id;
}

export async function renameCategory(categoryId, newName) {
  await updateDoc(doc(getFirebaseDb(), "catalogCategories", categoryId), {
    name: newName.trim(),
  });
}

export async function deleteCategory(categoryId, itemIds) {
  const db = getFirebaseDb();
  const batch = writeBatch(db);
  itemIds.forEach((id) => {
    batch.delete(doc(db, "catalogItems", id));
  });
  batch.delete(doc(db, "catalogCategories", categoryId));
  await batch.commit();
}

export async function saveToCatalog(text, categoryId, uid) {
  await addDoc(collection(getFirebaseDb(), "catalogItems"), {
    text: text.trim(),
    categoryId,
    createdAt: serverTimestamp(),
    createdBy: uid,
  });
}

export async function updateCatalogItem(id, { text }) {
  await updateDoc(doc(getFirebaseDb(), "catalogItems", id), {
    text: text.trim(),
  });
}

export async function moveCatalogItemToCategory(id, categoryId) {
  await updateDoc(doc(getFirebaseDb(), "catalogItems", id), { categoryId });
}

export async function deleteCatalogItem(id) {
  await deleteDoc(doc(getFirebaseDb(), "catalogItems", id));
}
