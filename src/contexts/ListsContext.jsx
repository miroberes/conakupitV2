import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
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
  writeBatch,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "../firebase";
import { useAuth } from "./AuthContext";

const ListsContext = createContext(null);

export function ListsProvider({ children }) {
  const { user } = useAuth();
  const [lists, setLists] = useState(null);
  const [loadingLists, setLoadingLists] = useState(false);
  const [currentListId, setCurrentListId] = useState(null);
  const [currentListName, setCurrentListName] = useState(null);
  const [items, setItems] = useState(null);
  const [loadingItems, setLoadingItems] = useState(false);
  const [listsError, setListsError] = useState(null);

  const itemsUnsubRef = useRef(null);

  // Subscribe to lists when user changes
  useEffect(() => {
    if (!user) {
      setLists(null);
      setCurrentListId(null);
      setCurrentListName(null);
      setItems(null);
      return;
    }

    setLoadingLists(true);
    const listsQuery = query(
      collection(db, "lists"),
      where("members", "array-contains", user.uid),
    );

    const unsubscribe = onSnapshot(
      listsQuery,
      async (snapshot) => {
        const data = {};
        const ownerIdsToFetch = new Set();
        snapshot.forEach((d) => {
          const listData = d.data();
          data[d.id] = listData;
          if (listData.ownerId !== user.uid && !listData.ownerEmail) {
            ownerIdsToFetch.add(listData.ownerId);
          }
        });
        if (ownerIdsToFetch.size > 0) {
          await Promise.all(
            [...ownerIdsToFetch].map(async (uid) => {
              const userDoc = await getDoc(doc(db, "users", uid));
              if (userDoc.exists()) {
                Object.entries(data).forEach(([id, listData]) => {
                  if (listData.ownerId === uid) {
                    data[id] = {
                      ...listData,
                      ownerEmail: userDoc.data().email,
                    };
                  }
                });
              }
            }),
          );
        }
        setLists(data);
        setLoadingLists(false);
      },
      (err) => {
        setListsError(err.message);
        setLoadingLists(false);
      },
    );

    return () => unsubscribe();
  }, [user]);

  // Subscribe to items when currentListId changes
  useEffect(() => {
    if (itemsUnsubRef.current) {
      itemsUnsubRef.current();
      itemsUnsubRef.current = null;
    }

    if (!currentListId || !user) {
      setItems(null);
      return;
    }

    setLoadingItems(true);
    const itemsQuery = query(
      collection(db, "lists", currentListId, "items"),
      orderBy("createdAt"),
    );

    const unsubscribe = onSnapshot(
      itemsQuery,
      (snapshot) => {
        const data = {};
        snapshot.forEach((d) => {
          data[d.id] = d.data();
        });
        setItems(data);
        setLoadingItems(false);
      },
      (err) => {
        setListsError(err.message);
        setLoadingItems(false);
      },
    );

    itemsUnsubRef.current = unsubscribe;

    return () => {
      if (itemsUnsubRef.current) {
        itemsUnsubRef.current();
        itemsUnsubRef.current = null;
      }
    };
  }, [currentListId, user]);

  const selectList = useCallback((listId, listName) => {
    setCurrentListId(listId);
    setCurrentListName(listName);
    setListsError(null);
  }, []);

  const createList = async (name) => {
    if (!user) return;
    await addDoc(collection(db, "lists"), {
      listName: name,
      ownerId: user.uid,
      ownerEmail: user.email,
      members: [user.uid],
      sharedWith: {},
      createdAt: serverTimestamp(),
    });
  };

  const updateList = async (listId, name) => {
    await updateDoc(doc(db, "lists", listId), { listName: name });
    if (currentListId === listId) {
      setCurrentListName(name);
    }
  };

  const deleteList = async (listId) => {
    // Check list is empty first
    const itemsSnap = await getDocs(collection(db, "lists", listId, "items"));
    if (!itemsSnap.empty) {
      const listName = lists?.[listId]?.listName || listId;
      setListsError(
        `Zoznam "${listName}" nie je prázdny. Pred zmazaním zoznamu vymažte položky.`,
      );
      return;
    }

    await deleteDoc(doc(db, "lists", listId));

    if (currentListId === listId) {
      setCurrentListId(null);
      setCurrentListName(null);
      setItems(null);
    }
  };

  const createItem = async (text) => {
    if (!currentListId || !user) return;
    await addDoc(collection(db, "lists", currentListId, "items"), {
      listItemText: text,
      listItemDone: false,
      createdAt: serverTimestamp(),
    });
  };

  const updateItem = async (itemId, fields) => {
    await updateDoc(doc(db, "lists", currentListId, "items", itemId), fields);
  };

  const deleteItem = async (itemId) => {
    await deleteDoc(doc(db, "lists", currentListId, "items", itemId));
  };

  const shareList = async (listId, email) => {
    // Look up uid by email
    const usersQuery = query(
      collection(db, "users"),
      where("email", "==", email),
      limit(1),
    );
    const snapshot = await getDocs(usersQuery);
    if (snapshot.empty) {
      setListsError("Používateľ s týmto e-mailom neexistuje.");
      return;
    }
    const inviteeDoc = snapshot.docs[0];
    const inviteeUid = inviteeDoc.id;
    const inviteeEmail = inviteeDoc.data().email;

    await updateDoc(doc(db, "lists", listId), {
      [`sharedWith.${inviteeUid}`]: inviteeEmail,
      members: arrayUnion(inviteeUid),
    });
  };

  const removeShare = async (listId, uid) => {
    await updateDoc(doc(db, "lists", listId), {
      [`sharedWith.${uid}`]: deleteField(),
      members: arrayRemove(uid),
    });
  };

  const clearListsError = () => setListsError(null);

  const value = {
    lists,
    loadingLists,
    currentListId,
    currentListName,
    items,
    loadingItems,
    listsError,
    selectList,
    createList,
    updateList,
    deleteList,
    createItem,
    updateItem,
    deleteItem,
    shareList,
    removeShare,
    clearListsError,
  };

  return (
    <ListsContext.Provider value={value}>{children}</ListsContext.Provider>
  );
}

export function useLists() {
  const context = useContext(ListsContext);
  if (!context) {
    throw new Error("useLists must be used within ListsProvider");
  }
  return context;
}
