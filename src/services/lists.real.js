import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  updateDoc,
  where,
  serverTimestamp,
  writeBatch,
} from "firebase/firestore";
import { getFirebaseDb } from "../firebase";

export function subscribeToLists(uid, onNext, onError) {
  const db = getFirebaseDb();
  const listsQuery = query(
    collection(db, "lists"),
    where("members", "array-contains", uid),
  );

  return onSnapshot(
    listsQuery,
    async (snapshot) => {
      const data = {};
      const ownerIdsToFetch = new Set();
      snapshot.forEach((d) => {
        const listData = d.data();
        data[d.id] = listData;
        if (listData.ownerId !== uid && !listData.ownerEmail) {
          ownerIdsToFetch.add(listData.ownerId);
        }
      });
      if (ownerIdsToFetch.size > 0) {
        await Promise.all(
          [...ownerIdsToFetch].map(async (ownerId) => {
            const userDoc = await getDoc(doc(db, "users", ownerId));
            if (userDoc.exists()) {
              Object.entries(data).forEach(([id, listData]) => {
                if (listData.ownerId === ownerId) {
                  data[id] = { ...listData, ownerEmail: userDoc.data().email };
                }
              });
            }
          }),
        );
      }
      onNext(data);
    },
    onError,
  );
}

export function subscribeToItems(listId, onNext, onError) {
  const db = getFirebaseDb();
  const itemsQuery = query(
    collection(db, "lists", listId, "items"),
    orderBy("createdAt"),
  );

  return onSnapshot(
    itemsQuery,
    (snapshot) => {
      const data = {};
      snapshot.forEach((d) => {
        data[d.id] = d.data();
      });
      onNext(data);
    },
    onError,
  );
}

export async function createList(uid, ownerEmail, name, listSlug) {
  const db = getFirebaseDb();
  await addDoc(collection(db, "lists"), {
    listName: name,
    listSlug,
    ownerId: uid,
    ownerEmail,
    members: [uid],
    sharedWith: {},
    createdAt: serverTimestamp(),
  });
}

export async function updateList(listId, name, listSlug, notesEnabled) {
  const fields = { listName: name, listSlug };
  if (notesEnabled === false) {
    fields.notesEnabled = false;
  } else {
    fields.notesEnabled = deleteField();
  }
  await updateDoc(doc(getFirebaseDb(), "lists", listId), fields);
}

const FIRESTORE_BATCH_LIMIT = 500;

async function deleteRefsInChunks(db, refs) {
  for (let i = 0; i < refs.length; i += FIRESTORE_BATCH_LIMIT) {
    const batch = writeBatch(db);
    refs
      .slice(i, i + FIRESTORE_BATCH_LIMIT)
      .forEach((ref) => batch.delete(ref));
    // eslint-disable-next-line no-await-in-loop
    await batch.commit();
  }
}

export async function deleteList(listId) {
  const db = getFirebaseDb();
  const itemsSnap = await getDocs(collection(db, "lists", listId, "items"));

  const itemRefs = [];
  const itemIds = [];
  itemsSnap.forEach((itemDoc) => {
    itemRefs.push(itemDoc.ref);
    itemIds.push(itemDoc.id);
  });

  const noteRefs = [];
  await Promise.all(
    itemIds.map(async (itemId) => {
      const notesSnap = await getDocs(
        collection(db, "lists", listId, "items", itemId, "notes"),
      );
      notesSnap.forEach((noteDoc) => noteRefs.push(noteDoc.ref));
    }),
  );

  await deleteRefsInChunks(db, noteRefs);
  await deleteRefsInChunks(db, itemRefs);
  await deleteDoc(doc(db, "lists", listId));
}

export async function createItem(listId, text, createdBy, categoryId) {
  const fields = {
    listItemText: text,
    listItemDone: false,
    createdAt: serverTimestamp(),
    createdBy,
  };
  if (categoryId) fields.categoryId = categoryId;
  await addDoc(collection(getFirebaseDb(), "lists", listId, "items"), fields);
}

export async function updateItem(listId, itemId, fields) {
  await updateDoc(
    doc(getFirebaseDb(), "lists", listId, "items", itemId),
    fields,
  );
}

export function subscribeToNotes(listId, itemId, onNext, onError) {
  const db = getFirebaseDb();
  const notesQuery = query(
    collection(db, "lists", listId, "items", itemId, "notes"),
    orderBy("createdAt"),
  );

  return onSnapshot(
    notesQuery,
    (snapshot) => {
      const data = {};
      snapshot.forEach((d) => {
        data[d.id] = d.data();
      });
      onNext(data);
    },
    onError,
  );
}

export async function createNote(listId, itemId, noteText, uid, email) {
  const db = getFirebaseDb();
  const batch = writeBatch(db);
  const noteRef = doc(
    collection(db, "lists", listId, "items", itemId, "notes"),
  );
  batch.set(noteRef, {
    noteText,
    createdBy: uid,
    createdByEmail: email,
    createdAt: serverTimestamp(),
  });
  batch.update(doc(db, "lists", listId, "items", itemId), {
    lastNoteAt: serverTimestamp(),
    [`notesViewedBy.${uid}`]: serverTimestamp(),
  });
  await batch.commit();
}

export async function deleteNote(listId, itemId, noteId) {
  await deleteDoc(
    doc(getFirebaseDb(), "lists", listId, "items", itemId, "notes", noteId),
  );
}

export async function markNotesViewed(listId, itemId, uid) {
  await updateDoc(doc(getFirebaseDb(), "lists", listId, "items", itemId), {
    [`notesViewedBy.${uid}`]: serverTimestamp(),
  });
}

export async function markNotesUnread(listId, itemId, uid) {
  await updateDoc(doc(getFirebaseDb(), "lists", listId, "items", itemId), {
    [`notesViewedBy.${uid}`]: deleteField(),
  });
}

export async function markItemDone(listId, itemId, uid, email) {
  await updateDoc(doc(getFirebaseDb(), "lists", listId, "items", itemId), {
    listItemDone: true,
    doneBy: arrayUnion({ uid, email, at: Date.now() }),
  });
}

export async function markItemUndone(listId, itemId, uid, email) {
  await updateDoc(doc(getFirebaseDb(), "lists", listId, "items", itemId), {
    listItemDone: false,
    undoneBy: arrayUnion({ uid, email, at: Date.now() }),
  });
}

export async function deleteItem(listId, itemId) {
  const db = getFirebaseDb();
  const notesSnap = await getDocs(
    collection(db, "lists", listId, "items", itemId, "notes"),
  );
  const batch = writeBatch(db);
  notesSnap.forEach((noteDoc) => batch.delete(noteDoc.ref));
  batch.delete(doc(db, "lists", listId, "items", itemId));
  await batch.commit();
}

export async function findUserByEmail(email) {
  const usersQuery = query(
    collection(getFirebaseDb(), "users"),
    where("email", "==", email),
    limit(1),
  );
  const snapshot = await getDocs(usersQuery);
  if (snapshot.empty) return null;
  const userDoc = snapshot.docs[0];
  return { uid: userDoc.id, email: userDoc.data().email };
}

export async function shareList(listId, inviteeUid, inviteeEmail) {
  await updateDoc(doc(getFirebaseDb(), "lists", listId), {
    [`sharedWith.${inviteeUid}`]: inviteeEmail,
    members: arrayUnion(inviteeUid),
  });
}

export async function removeShare(listId, uid) {
  await updateDoc(doc(getFirebaseDb(), "lists", listId), {
    [`sharedWith.${uid}`]: deleteField(),
    members: arrayRemove(uid),
  });
}
