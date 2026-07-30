import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  serverTimestamp,
  updateDoc,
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
  await updateDoc(doc(getFirebaseDb(), "catalogItems", id), {
    text: text.trim(),
    category: category.trim(),
  });
}

export async function deleteCatalogItem(id) {
  await deleteDoc(doc(getFirebaseDb(), "catalogItems", id));
}
