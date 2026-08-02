import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import {
  createItem as serviceCreateItem,
  createList as serviceCreateList,
  deleteItem as serviceDeleteItem,
  deleteList as serviceDeleteList,
  findUserByEmail,
  hasItems,
  markItemDone as serviceMarkItemDone,
  markItemUndone as serviceMarkItemUndone,
  removeShare as serviceRemoveShare,
  shareList as serviceShareList,
  subscribeToItems,
  subscribeToLists,
  updateItem as serviceUpdateItem,
  updateList as serviceUpdateList,
} from "../services/lists";
import { slugify } from "../utils/slug";
import { useAuth } from "./AuthContext";

const ListsContext = createContext(null);

export function ListsProvider({ children }) {
  const { user } = useAuth();
  const { t } = useTranslation();
  const [lists, setLists] = useState(null);
  const [loadingLists, setLoadingLists] = useState(false);
  const [currentListId, setCurrentListId] = useState(null);
  const [currentListName, setCurrentListName] = useState(null);
  const [items, setItems] = useState(null);
  const [loadingItems, setLoadingItems] = useState(false);
  const [listsError, setListsError] = useState(null);

  const itemsUnsubRef = useRef(null);

  useEffect(() => {
    if (!user) {
      setLists(null);
      setCurrentListId(null);
      setCurrentListName(null);
      setItems(null);
      return undefined;
    }

    setLoadingLists(true);
    const unsubscribe = subscribeToLists(
      user.uid,
      (data) => {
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

  useEffect(() => {
    if (itemsUnsubRef.current) {
      itemsUnsubRef.current();
      itemsUnsubRef.current = null;
    }

    if (!currentListId || !user) {
      setItems(null);
      return undefined;
    }

    setLoadingItems(true);
    const unsubscribe = subscribeToItems(
      currentListId,
      (data) => {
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

  const createList = async (name, listSlug) => {
    if (!user) return;
    await serviceCreateList(user.uid, user.email, name, listSlug);
  };

  const updateList = async (listId, name, listSlug) => {
    await serviceUpdateList(listId, name, listSlug);
    if (currentListId === listId) {
      setCurrentListName(name);
    }
  };

  const findListBySlug = (userId, listSlug) => {
    const entry = Object.entries(lists || {}).find(
      ([, l]) =>
        l.ownerId === userId &&
        (l.listSlug || slugify(l.listName)) === listSlug,
    );
    return entry ? { id: entry[0], ...entry[1] } : null;
  };

  const deleteList = async (listId) => {
    const listHasItems = await hasItems(listId);
    if (listHasItems) {
      const listName = lists?.[listId]?.listName || listId;
      setListsError(t("list.notEmpty", { name: listName }));
      return;
    }

    await serviceDeleteList(listId);

    if (currentListId === listId) {
      setCurrentListId(null);
      setCurrentListName(null);
      setItems(null);
    }
  };

  const canDeleteList = (listId) => {
    const listHasItems = !!items && Object.keys(items).length > 0;
    if (listHasItems) {
      const listName = lists?.[listId]?.listName || listId;
      setListsError(t("list.notEmpty", { name: listName }));
      return false;
    }
    return true;
  };

  const createItem = async (text, categoryId) => {
    if (!currentListId || !user) return;
    await serviceCreateItem(currentListId, text, user.uid, categoryId);
  };

  const updateItem = async (itemId, fields) => {
    await serviceUpdateItem(currentListId, itemId, fields);
  };

  const deleteItem = async (itemId) => {
    await serviceDeleteItem(currentListId, itemId);
  };

  const markItemDone = async (itemId) => {
    await serviceMarkItemDone(currentListId, itemId, user.uid, user.email);
  };

  const markItemUndone = async (itemId) => {
    await serviceMarkItemUndone(currentListId, itemId, user.uid, user.email);
  };

  const shareList = async (listId, email) => {
    const invitee = await findUserByEmail(email);
    if (!invitee) {
      setListsError(t("share.userNotFound"));
      return;
    }
    await serviceShareList(listId, invitee.uid, invitee.email);
  };

  const removeShare = async (listId, uid) => {
    await serviceRemoveShare(listId, uid);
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
    findListBySlug,
    deleteList,
    canDeleteList,
    createItem,
    updateItem,
    deleteItem,
    markItemDone,
    markItemUndone,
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
