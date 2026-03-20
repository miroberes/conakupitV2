import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  equalTo,
  get,
  limitToFirst,
  onValue,
  orderByChild,
  push,
  query,
  ref,
  remove,
  set,
  update,
} from 'firebase/database';
import { db } from '../firebase';
import { useAuth } from './AuthContext';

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
      ref(db, 'lists'),
      orderByChild('userId'),
      equalTo(user.uid)
    );

    const unsubscribe = onValue(listsQuery, snapshot => {
      const data = snapshot.val();
      setLists(data);
      setLoadingLists(false);

      // Auto-create userLists index entries for existing owned lists (migration)
      if (data) {
        const updates = {};
        Object.keys(data).forEach(listId => {
          updates[`userLists/${user.uid}/${listId}`] = true;
        });
        update(ref(db), updates).catch(() => {});
      }
    }, err => {
      setListsError(err.message);
      setLoadingLists(false);
    });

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
      ref(db, 'listItems'),
      orderByChild('listId'),
      equalTo(currentListId)
    );

    const unsubscribe = onValue(itemsQuery, snapshot => {
      setItems(snapshot.val());
      setLoadingItems(false);
    }, err => {
      setListsError(err.message);
      setLoadingItems(false);
    });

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

  const createList = async name => {
    if (!user) return;
    const newList = { listName: name, userId: user.uid };
    const listRef = await push(ref(db, 'lists'), newList);
    await set(ref(db, `userLists/${user.uid}/${listRef.key}`), true);
  };

  const updateList = async (listId, name) => {
    await update(ref(db, `lists/${listId}`), { listName: name });
    if (currentListId === listId) {
      setCurrentListName(name);
    }
  };

  const deleteList = async listId => {
    // Check list is empty first
    const itemsQuery = query(
      ref(db, 'listItems'),
      orderByChild('listId'),
      equalTo(listId)
    );
    const snapshot = await get(itemsQuery);
    if (snapshot.exists() && Object.keys(snapshot.val()).length > 0) {
      const listName = lists?.[listId]?.listName || listId;
      setListsError(`Zoznam "${listName}" nie je prázdny. Pred zmazaním zoznamu vymažte položky.`);
      return;
    }

    const updates = {};
    updates[`lists/${listId}`] = null;
    updates[`userLists/${user.uid}/${listId}`] = null;

    // Also remove from sharedWith users' userLists
    const listData = lists?.[listId];
    if (listData?.sharedWith) {
      Object.keys(listData.sharedWith).forEach(uid => {
        updates[`userLists/${uid}/${listId}`] = null;
      });
    }

    await update(ref(db), updates);

    if (currentListId === listId) {
      setCurrentListId(null);
      setCurrentListName(null);
      setItems(null);
    }
  };

  const createItem = async text => {
    if (!currentListId || !user) return;
    const item = {
      listItemText: text,
      listItemDone: false,
      listId: currentListId,
      userId: user.uid,
    };
    await push(ref(db, 'listItems'), item);
  };

  const updateItem = async (itemId, fields) => {
    await update(ref(db, `listItems/${itemId}`), fields);
  };

  const deleteItem = async itemId => {
    await remove(ref(db, `listItems/${itemId}`));
  };

  const shareList = async (listId, email) => {
    // Look up uid by email
    const usersQuery = query(
      ref(db, 'users'),
      orderByChild('email'),
      equalTo(email),
      limitToFirst(1)
    );
    const snapshot = await get(usersQuery);
    if (!snapshot.exists()) {
      setListsError('Používateľ s týmto e-mailom neexistuje.');
      return;
    }
    const inviteeUid = Object.keys(snapshot.val())[0];

    const updates = {};
    updates[`lists/${listId}/sharedWith/${inviteeUid}`] = true;
    updates[`userLists/${inviteeUid}/${listId}`] = true;
    await update(ref(db), updates);
  };

  const removeShare = async (listId, uid) => {
    const updates = {};
    updates[`lists/${listId}/sharedWith/${uid}`] = null;
    updates[`userLists/${uid}/${listId}`] = null;
    await update(ref(db), updates);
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

  return <ListsContext.Provider value={value}>{children}</ListsContext.Provider>;
}

export function useLists() {
  const context = useContext(ListsContext);
  if (!context) {
    throw new Error('useLists must be used within ListsProvider');
  }
  return context;
}
