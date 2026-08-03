import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { getFirebaseDb } from "../firebase";

export function subscribeToCatalog(categoryIds, onNext, onError) {
  if (categoryIds.length === 0) {
    onNext([]);
    return () => {};
  }

  const db = getFirebaseDb();
  const col = collection(db, "catalogItems");
  const chunks = [];
  // Firestore's IN-query rules-evaluation budget, not the "in" operator's own 30-value limit —
  // the currentCategory() get() join in firestore.rules costs one document-access per id in the
  // clause, and that budget caps out well below 30.
  for (let i = 0; i < categoryIds.length; i += 10) {
    chunks.push(categoryIds.slice(i, i + 10));
  }

  const perChunkDocs = chunks.map(() => null);
  const emit = () => {
    if (perChunkDocs.some((docs) => docs === null)) return;
    onNext(perChunkDocs.flat());
  };

  const unsubs = chunks.map((chunk, i) =>
    onSnapshot(
      query(col, where("categoryId", "in", chunk)),
      (snapshot) => {
        perChunkDocs[i] = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
        emit();
      },
      onError,
    ),
  );

  return () => unsubs.forEach((unsub) => unsub());
}

export function subscribeToCategories(uid, listMateUids, onNext, onError) {
  const db = getFirebaseDb();
  const col = collection(db, "catalogCategories");
  const ownQuery = query(col, where("createdBy", "==", uid));
  const systemQuery = query(col, where("isSystem", "==", true));

  let ownDocs = null;
  let systemDocs = null;
  // One query per listmate, not a batched `in` chunk: Firestore denies an
  // entire query's snapshot if ANY matched document fails the security
  // rule, so batching several listmates together means one listmate who
  // hasn't self-reported their own listMateUids yet (e.g. hasn't opened
  // the app since this feature deployed) silently blocks every OTHER,
  // fully-authorized listmate bundled into that same query too. Querying
  // each listmate individually isolates a denial to just that one uid.
  const mateDocs = listMateUids.map(() => null);
  const emit = () => {
    if (ownDocs === null || systemDocs === null) return;
    if (mateDocs.some((docs) => docs === null)) return;
    const byId = new Map();
    [...ownDocs, ...systemDocs, ...mateDocs.flat()].forEach((d) =>
      byId.set(d.id, d),
    );
    onNext([...byId.values()]);
  };

  const unsubOwn = onSnapshot(
    ownQuery,
    (snapshot) => {
      ownDocs = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
      emit();
    },
    onError,
  );
  const unsubSystem = onSnapshot(
    systemQuery,
    (snapshot) => {
      systemDocs = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
      emit();
    },
    onError,
  );
  const unsubMates = listMateUids.map((mateUid, i) =>
    onSnapshot(
      query(col, where("createdBy", "==", mateUid)),
      (snapshot) => {
        mateDocs[i] = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
        emit();
      },
      () => {
        // A denied/failed mate query (e.g. this listmate's own
        // listMateUids hasn't synced yet) must not take down the whole
        // subscription, or any OTHER listmate's data — degrade just this
        // one uid's contribution to "no categories from them yet".
        mateDocs[i] = [];
        emit();
      },
    ),
  );

  return () => {
    unsubOwn();
    unsubSystem();
    unsubMates.forEach((unsub) => unsub());
  };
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
