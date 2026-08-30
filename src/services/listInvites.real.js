import {
  arrayUnion,
  collection,
  doc,
  getDocs,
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
  const db = getFirebaseDb();
  const id = inviteId(listId, toEmailKey);
  const ref = doc(db, "listInvites", id);

  // The id is deterministic, so a declined/accepted invite from an earlier
  // round still occupies this path. setDoc over it is an update, which the
  // rules only allow the addressee to perform — the owner would get
  // permission-denied and could never re-invite. Clear the stale doc first
  // (the owner has delete rights on their own invite); a still-pending invite
  // needs no action. A plain get on a maybe-absent doc is itself denied by the
  // read rule, so look via the owner-scoped query the rules do permit.
  const prior = await getDocs(
    query(
      collection(db, "listInvites"),
      where("listId", "==", listId),
      where("fromUid", "==", fromUid),
    ),
  );
  const stale = prior.docs.find((d) => d.data().toEmailKey === toEmailKey);
  if (stale) {
    if (stale.data().status === "pending") return id;
    await deleteDoc(ref);
  }

  await setDoc(ref, {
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

export async function acceptListInvite(id, listId, uid, alreadyMember = false) {
  const db = getFirebaseDb();
  const closeInvite = { status: "accepted", respondedAt: serverTimestamp() };

  // The self-join rule (isSelfJoinViaInvite) forbids re-adding a uid that is
  // already in members, so a plain accept would fail the whole write. If the
  // caller is already on the list (manual add, or a double accept), just close
  // the invite.
  if (alreadyMember) {
    await updateDoc(doc(db, "listInvites", id), closeInvite);
    return;
  }

  const batch = writeBatch(db);
  batch.update(doc(db, "lists", listId), {
    members: arrayUnion(uid),
    [`sharedWith.${uid}`]: true,
  });
  batch.update(doc(db, "listInvites", id), closeInvite);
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
