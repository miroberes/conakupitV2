import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  FieldPath,
  getDocs,
  increment,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
  serverTimestamp,
  writeBatch,
} from "firebase/firestore";
import { getFirebaseDb } from "../firebase";
import { LIST_TYPE_COUNTER } from "../utils/listType";

const FIRESTORE_BATCH_LIMIT = 500;

export function subscribeToLists(uid, onNext, onError) {
  const db = getFirebaseDb();
  const listsQuery = query(
    collection(db, "lists"),
    where("members", "array-contains", uid),
  );

  return onSnapshot(
    listsQuery,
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

// `includeMetadata` makes the listener also fire when only the snapshot's
// metadata changes, which is how a caller learns that a write has been
// acknowledged by the server (hasPendingWrites flips to false) or that the
// server cannot be reached (fromCache stays true). Off by default: most callers
// only care about the data. onNext always gets that metadata as a 2nd argument.
export function subscribeToItems(
  listId,
  onNext,
  onError,
  { includeMetadata = false } = {},
) {
  const db = getFirebaseDb();
  const itemsQuery = query(
    collection(db, "lists", listId, "items"),
    orderBy("createdAt"),
  );
  const handleSnapshot = (snapshot) => {
    const data = {};
    snapshot.forEach((d) => {
      data[d.id] = d.data();
    });
    onNext(data, {
      hasPendingWrites: snapshot.metadata.hasPendingWrites,
      fromCache: snapshot.metadata.fromCache,
    });
  };

  return includeMetadata
    ? onSnapshot(
        itemsQuery,
        { includeMetadataChanges: true },
        handleSnapshot,
        onError,
      )
    : onSnapshot(itemsQuery, handleSnapshot, onError);
}

export async function createList(uid, name, listSlug, listType) {
  const db = getFirebaseDb();
  const fields = {
    listName: name,
    listSlug,
    ownerId: uid,
    members: [uid],
    sharedWith: {},
    createdAt: serverTimestamp(),
  };
  // Only counter lists carry the field; its absence means "shopping list".
  if (listType === LIST_TYPE_COUNTER) fields.listType = LIST_TYPE_COUNTER;
  await addDoc(collection(db, "lists"), fields);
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

async function deleteRefsInChunks(db, refs) {
  for (let i = 0; i < refs.length; i += FIRESTORE_BATCH_LIMIT) {
    const batch = writeBatch(db);
    refs
      .slice(i, i + FIRESTORE_BATCH_LIMIT)
      .forEach((ref) => batch.delete(ref));
    await batch.commit();
  }
}

export async function deleteList(listId, ownerUid) {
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

  // Must filter by fromUid too: the listInvites read rule only permits the
  // sender (or the addressee) to see a doc, so a where("listId") query alone is
  // rejected outright by Firestore. Every invite for this list has
  // fromUid == the list owner (enforced on create), and only the owner reaches
  // deleteList, so scoping to ownerUid returns the full set.
  const invitesSnap = await getDocs(
    query(
      collection(db, "listInvites"),
      where("listId", "==", listId),
      where("fromUid", "==", ownerUid),
    ),
  );
  const inviteRefs = [];
  invitesSnap.forEach((inviteDoc) => inviteRefs.push(inviteDoc.ref));
  await deleteRefsInChunks(db, inviteRefs);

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

export async function createCounterItem(listId, text, createdBy, categoryId) {
  const fields = {
    listItemText: text,
    listItemDone: false,
    createdAt: serverTimestamp(),
    createdBy,
    history: {},
  };
  // Same optional field shopping items use, so both kinds share one pool of
  // categories. Absent means "uncategorised".
  if (categoryId) fields.categoryId = categoryId;
  await addDoc(collection(getFirebaseDb(), "lists", listId, "items"), fields);
}

// One atomic edit of a supplement's name and/or category. `categoryId: null`
// clears the category (the field is removed, not stored as null).
export async function updateCounterItem(listId, itemId, fields) {
  const update = {};
  if ("listItemText" in fields) update.listItemText = fields.listItemText;
  if ("categoryId" in fields) {
    update.categoryId = fields.categoryId ?? deleteField();
  }
  await updateDoc(
    doc(getFirebaseDb(), "lists", listId, "items", itemId),
    update,
  );
}

// Doses are stored per day as `history.<YYYY-MM-DD>`. FieldPath keeps the date
// key a single path segment (its dashes are not treated as syntax).
const historyField = (dateKey) => new FieldPath("history", dateKey);

// Atomic server-side increment of ONE day's field, so taps from two devices
// (or an offline queue replaying) add up instead of overwriting each other,
// and never touch any other day.
export async function adjustItemCount(listId, itemId, dateKey, delta) {
  await updateDoc(
    doc(getFirebaseDb(), "lists", listId, "items", itemId),
    historyField(dateKey),
    increment(delta),
  );
}

export async function setItemDayCount(listId, itemId, dateKey, count) {
  await updateDoc(
    doc(getFirebaseDb(), "lists", listId, "items", itemId),
    historyField(dateKey),
    count,
  );
}

// Sets one day's count to 0 on every given item. Batched (and chunked under the
// 500-write limit) so a general reset is a handful of round trips rather than
// one write per supplement. Only that day is written; other days are untouched.
export async function resetItemCounts(listId, itemIds, dateKey) {
  const db = getFirebaseDb();
  for (let i = 0; i < itemIds.length; i += FIRESTORE_BATCH_LIMIT) {
    const batch = writeBatch(db);
    itemIds.slice(i, i + FIRESTORE_BATCH_LIMIT).forEach((itemId) => {
      batch.update(
        doc(db, "lists", listId, "items", itemId),
        historyField(dateKey),
        0,
      );
    });
    await batch.commit();
  }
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

export async function createNote(listId, itemId, noteText, uid, nickname) {
  const db = getFirebaseDb();
  const batch = writeBatch(db);
  const noteRef = doc(
    collection(db, "lists", listId, "items", itemId, "notes"),
  );
  batch.set(noteRef, {
    noteText,
    createdBy: uid,
    createdByNickname: nickname,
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

export async function markItemDone(listId, itemId, uid, nickname) {
  await updateDoc(doc(getFirebaseDb(), "lists", listId, "items", itemId), {
    listItemDone: true,
    doneBy: arrayUnion({ uid, nickname, at: Date.now() }),
  });
}

export async function markItemUndone(listId, itemId, uid, nickname) {
  await updateDoc(doc(getFirebaseDb(), "lists", listId, "items", itemId), {
    listItemDone: false,
    undoneBy: arrayUnion({ uid, nickname, at: Date.now() }),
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

export async function removeShare(listId, uid) {
  await updateDoc(doc(getFirebaseDb(), "lists", listId), {
    [`sharedWith.${uid}`]: deleteField(),
    members: arrayRemove(uid),
  });
}

export async function createListWithItems(
  uid,
  listName,
  listSlug,
  items,
  listType,
) {
  const db = getFirebaseDb();
  const listRef = doc(collection(db, "lists"));
  // Two-phase, not a single batch across the list doc and its items: the
  // items' create rule calls isMember() on the parent list doc via get(),
  // and get() inside security rules only sees already-committed state, not
  // other writes pending in the same batch — same reasoning documented on
  // listSends.real.js's acceptListSend. Creating the list first (its own
  // create rule needs no get() at all) guarantees it's visible before the
  // items batch runs.
  const isCounter = listType === LIST_TYPE_COUNTER;
  const listFields = {
    listName,
    listSlug,
    ownerId: uid,
    members: [uid],
    sharedWith: {},
    createdAt: serverTimestamp(),
  };
  if (isCounter) listFields.listType = LIST_TYPE_COUNTER;
  await setDoc(listRef, listFields);

  const batch = writeBatch(db);
  items.forEach(({ text, categoryId, done, history }) => {
    const itemRef = doc(collection(db, "lists", listRef.id, "items"));
    const fields = {
      listItemText: text,
      listItemDone: done,
      createdAt: serverTimestamp(),
      createdBy: uid,
    };
    if (categoryId) fields.categoryId = categoryId;
    if (isCounter) fields.history = history ?? {};
    batch.set(itemRef, fields);
  });
  await batch.commit();

  return listRef.id;
}
