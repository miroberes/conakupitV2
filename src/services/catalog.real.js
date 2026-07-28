import {
  addDoc,
  collection,
  onSnapshot,
  serverTimestamp,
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

export async function saveToCatalog(text, category) {
  await addDoc(collection(getFirebaseDb(), "catalogItems"), {
    text: text.trim(),
    category: category.trim(),
    createdAt: serverTimestamp(),
  });
}
