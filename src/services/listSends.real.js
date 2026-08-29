import {
  addDoc,
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { getFirebaseDb } from "../firebase";

export function subscribeToIncomingListSends(emailKey, onNext, onError) {
  const db = getFirebaseDb();
  const sendsQuery = query(
    collection(db, "listSends"),
    where("toEmailKey", "==", emailKey),
    where("status", "==", "pending"),
  );

  return onSnapshot(
    sendsQuery,
    (snapshot) => {
      const sends = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
      // Sort by createdAt ascending, client-side. Handles Timestamp objects
      // by calling .toMillis() for safe comparison; filters out null/undefined
      // createdAt (shouldn't occur in practice, but defensive against incomplete
      // server writes or pending writes).
      sends.sort((a, b) => {
        const aTime = a.createdAt?.toMillis?.() ?? 0;
        const bTime = b.createdAt?.toMillis?.() ?? 0;
        return aTime - bTime;
      });
      onNext(sends);
    },
    onError,
  );
}

export async function createListSend(
  fromUid,
  fromNickname,
  toEmailKey,
  listName,
  items,
) {
  const ref = await addDoc(collection(getFirebaseDb(), "listSends"), {
    fromUid,
    fromNickname,
    toEmailKey,
    listName,
    items,
    status: "pending",
    createdAt: serverTimestamp(),
    respondedAt: null,
  });
  return ref.id;
}

export async function declineListSend(sendId) {
  await updateDoc(doc(getFirebaseDb(), "listSends", sendId), {
    status: "declined",
    respondedAt: serverTimestamp(),
  });
}

// Not a single writeBatch across list + items + the send-status update: the
// items' create rule calls isMember() on the parent list doc via get(), and
// relying on that get() seeing an as-yet-uncommitted write earlier in the
// same batch is an unverified assumption about Firestore's rule-evaluation
// semantics. Creating the list first (its own create rule needs no get() at
// all) guarantees the list is visible before the items batch runs.
export async function acceptListSend(
  sendId,
  resolvedItems,
  uid,
  listName,
  listSlug,
) {
  const db = getFirebaseDb();
  const listRef = doc(collection(db, "lists"));
  await setDoc(listRef, {
    listName,
    listSlug,
    ownerId: uid,
    members: [uid],
    sharedWith: {},
    createdAt: serverTimestamp(),
  });

  const batch = writeBatch(db);
  resolvedItems.forEach(({ text, categoryId }) => {
    const itemRef = doc(collection(db, "lists", listRef.id, "items"));
    const fields = {
      listItemText: text,
      listItemDone: false,
      createdAt: serverTimestamp(),
      createdBy: uid,
    };
    if (categoryId) fields.categoryId = categoryId;
    batch.set(itemRef, fields);
  });
  batch.update(doc(db, "listSends", sendId), {
    status: "accepted",
    respondedAt: serverTimestamp(),
  });
  await batch.commit();

  return listRef.id;
}
