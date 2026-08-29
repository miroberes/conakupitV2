import {
  arrayUnion,
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  deleteDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { getFirebaseDb } from "../firebase";

const inviteId = (listId, toEmailKey) => `${listId}_${toEmailKey}`;

function sortByCreatedAtAsc(docs) {
  return [...docs].sort((a, b) => {
    const at = a.createdAt?.toMillis?.() ?? 0;
    const bt = b.createdAt?.toMillis?.() ?? 0;
    return at - bt;
  });
}

export async function createListInvite(
  listId,
  listName,
  fromUid,
  fromNickname,
  toEmailKey,
) {
  const id = inviteId(listId, toEmailKey);
  await setDoc(doc(getFirebaseDb(), "listInvites", id), {
    listId,
    listName,
    fromUid,
    fromNickname,
    toEmailKey,
    status: "pending",
    createdAt: serverTimestamp(),
    respondedAt: null,
  });
  return id;
}

export function subscribeToIncomingListInvites(emailKey, onNext, onError) {
  const q = query(
    collection(getFirebaseDb(), "listInvites"),
    where("toEmailKey", "==", emailKey),
    where("status", "==", "pending"),
  );
  return onSnapshot(
    q,
    (snap) =>
      onNext(
        sortByCreatedAtAsc(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
      ),
    onError,
  );
}

export function subscribeToOutgoingListInvites(
  listId,
  fromUid,
  onNext,
  onError,
) {
  const q = query(
    collection(getFirebaseDb(), "listInvites"),
    where("listId", "==", listId),
    where("fromUid", "==", fromUid),
    where("status", "==", "pending"),
  );
  return onSnapshot(
    q,
    (snap) =>
      onNext(
        sortByCreatedAtAsc(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
      ),
    onError,
  );
}

export async function acceptListInvite(id, listId, uid) {
  const db = getFirebaseDb();
  const batch = writeBatch(db);
  batch.update(doc(db, "lists", listId), {
    members: arrayUnion(uid),
    [`sharedWith.${uid}`]: true,
  });
  batch.update(doc(db, "listInvites", id), {
    status: "accepted",
    respondedAt: serverTimestamp(),
  });
  await batch.commit();
}

export async function declineListInvite(id) {
  await updateDoc(doc(getFirebaseDb(), "listInvites", id), {
    status: "declined",
    respondedAt: serverTimestamp(),
  });
}

export async function revokeListInvite(id) {
  await deleteDoc(doc(getFirebaseDb(), "listInvites", id));
}
