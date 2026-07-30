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

export async function saveToCatalog(text, category, uid) {
  await addDoc(collection(getFirebaseDb(), "catalogItems"), {
    text: text.trim(),
    category: category.trim(),
    createdAt: serverTimestamp(),
    createdBy: uid,
  });
}

export async function updateCatalogItem(id, { text, category }) {
  const fields = {};
  if (text !== undefined) fields.text = text.trim();
  if (category !== undefined) fields.category = category.trim();
  await updateDoc(doc(getFirebaseDb(), "catalogItems", id), fields);
}

export async function renameCategory(ids, newCategory) {
  const db = getFirebaseDb();
  const trimmed = newCategory.trim();
  const batch = writeBatch(db);
  ids.forEach((id) => {
    batch.update(doc(db, "catalogItems", id), { category: trimmed });
  });
  await batch.commit();
}

export async function deleteCatalogItem(id) {
  await deleteDoc(doc(getFirebaseDb(), "catalogItems", id));
}
