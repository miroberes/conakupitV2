import {
  addDoc,
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { getFirebaseDb } from "../firebase";

export function subscribeToIncomingListSends(uid, onNext, onError) {
  const db = getFirebaseDb();
  const sendsQuery = query(
    collection(db, "listSends"),
    where("toUid", "==", uid),
    where("status", "==", "pending"),
    orderBy("createdAt"),
  );

  return onSnapshot(
    sendsQuery,
    (snapshot) => {
      onNext(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })));
    },
    onError,
  );
}

export async function createListSend(
  fromUid,
  fromNickname,
  toUid,
  listName,
  items,
) {
  const ref = await addDoc(collection(getFirebaseDb(), "listSends"), {
    fromUid,
    fromNickname,
    toUid,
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
