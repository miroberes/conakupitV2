import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import {
  createItem as serviceCreateItem,
  createList as serviceCreateList,
  createNote as serviceCreateNote,
  deleteItem as serviceDeleteItem,
  deleteList as serviceDeleteList,
  deleteNote as serviceDeleteNote,
  findUserByEmail,
  hasItems,
  markItemDone as serviceMarkItemDone,
  markItemUndone as serviceMarkItemUndone,
  markNotesUnread as serviceMarkNotesUnread,
  markNotesViewed as serviceMarkNotesViewed,
  removeShare as serviceRemoveShare,
  shareList as serviceShareList,
  subscribeToItems,
  subscribeToLists,
  subscribeToNotes,
  updateItem as serviceUpdateItem,
  updateList as serviceUpdateList,
} from "../services/lists";
import computeUnreadNoteItems from "../utils/computeUnreadNoteItems";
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
  const [itemsListId, setItemsListId] = useState(null);
  const [loadingItems, setLoadingItems] = useState(false);
  const [listsError, setListsError] = useState(null);

  const itemsUnsubRef = useRef(null);
  const [otherListsItems, setOtherListsItems] = useState({});
  const otherListsUnsubsRef = useRef({});

  const [openNotesItemId, setOpenNotesItemId] = useState(null);
  const [notes, setNotes] = useState(null);
  const [loadingNotes, setLoadingNotes] = useState(false);

  const notesUnsubRef = useRef(null);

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
        setItemsListId(currentListId);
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

  useEffect(() => {
    if (!user || !lists) {
      Object.values(otherListsUnsubsRef.current).forEach((unsub) => unsub());
      otherListsUnsubsRef.current = {};
      setOtherListsItems((prev) =>
        Object.keys(prev).length === 0 ? prev : {},
      );
      return undefined;
    }

    const desiredIds = new Set(
      Object.keys(lists).filter((id) => id !== currentListId),
    );

    Object.keys(otherListsUnsubsRef.current).forEach((listId) => {
      if (desiredIds.has(listId)) return;
      otherListsUnsubsRef.current[listId]();
      delete otherListsUnsubsRef.current[listId];
      setOtherListsItems((prev) => {
        const next = { ...prev };
        delete next[listId];
        return next;
      });
    });

    desiredIds.forEach((listId) => {
      if (otherListsUnsubsRef.current[listId]) return;
      otherListsUnsubsRef.current[listId] = subscribeToItems(
        listId,
        (data) => setOtherListsItems((prev) => ({ ...prev, [listId]: data })),
        (err) => setListsError(err.message),
      );
    });

    return undefined;
  }, [lists, currentListId, user]);

  useEffect(
    () => () => {
      Object.values(otherListsUnsubsRef.current).forEach((unsub) => unsub());
      otherListsUnsubsRef.current = {};
    },
    [],
  );

  useEffect(
    () => () => {
      if (notesUnsubRef.current) {
        notesUnsubRef.current();
        notesUnsubRef.current = null;
      }
    },
    [],
  );

  const selectList = useCallback((listId, listName) => {
    setCurrentListId(listId);
    setCurrentListName(listName);
    setListsError(null);
  }, []);

  const createList = async (name, listSlug) => {
    if (!user) return;
    await serviceCreateList(user.uid, user.email, name, listSlug);
  };

  const updateList = async (listId, name, listSlug, notesEnabled) => {
    await serviceUpdateList(listId, name, listSlug, notesEnabled);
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

  const setItemNotesEnabled = async (itemId, enabled) => {
    await serviceUpdateItem(currentListId, itemId, { notesEnabled: enabled });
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

  const openNotes = (itemId) => {
    if (notesUnsubRef.current) {
      notesUnsubRef.current();
      notesUnsubRef.current = null;
    }
    setOpenNotesItemId(itemId);
    setNotes(null);
    setLoadingNotes(true);
    notesUnsubRef.current = subscribeToNotes(
      currentListId,
      itemId,
      (data) => {
        setNotes(data);
        setLoadingNotes(false);
      },
      (err) => {
        setListsError(err.message);
        setLoadingNotes(false);
      },
    );
  };

  const closeNotes = () => {
    if (
      currentListId &&
      openNotesItemId &&
      user &&
      notes &&
      Object.keys(notes).length > 0
    ) {
      serviceMarkNotesViewed(currentListId, openNotesItemId, user.uid).catch(
        (err) => setListsError(err.message),
      );
    }
    if (notesUnsubRef.current) {
      notesUnsubRef.current();
      notesUnsubRef.current = null;
    }
    setOpenNotesItemId(null);
    setNotes(null);
    setLoadingNotes(false);
  };

  const addNote = async (text) => {
    if (!currentListId || !openNotesItemId || !user) return;
    await serviceCreateNote(
      currentListId,
      openNotesItemId,
      text,
      user.uid,
      user.email,
    );
  };

  const removeNote = async (noteId) => {
    if (!currentListId || !openNotesItemId) return;
    await serviceDeleteNote(currentListId, openNotesItemId, noteId);
  };

  const markNotesUnreadAndClose = () => {
    if (!currentListId || !openNotesItemId || !user) return;
    serviceMarkNotesUnread(currentListId, openNotesItemId, user.uid).catch(
      (err) => setListsError(err.message),
    );
    if (notesUnsubRef.current) {
      notesUnsubRef.current();
      notesUnsubRef.current = null;
    }
    setOpenNotesItemId(null);
    setNotes(null);
    setLoadingNotes(false);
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

  const unreadNoteItems = useMemo(
    () =>
      computeUnreadNoteItems({
        lists,
        // `items` can transiently belong to a list other than
        // `currentListId` while a list switch is in flight (Firestore's
        // onSnapshot is async). Only treat it as the current list's items
        // once `itemsListId` confirms it actually matches; otherwise pass
        // through as "not yet loaded", which computeUnreadNoteItems already
        // handles by skipping that list for this pass.
        items: itemsListId === currentListId ? items : null,
        otherListsItems,
        currentListId,
        uid: user?.uid,
      }),
    [lists, items, itemsListId, otherListsItems, currentListId, user],
  );

  const value = {
    lists,
    loadingLists,
    currentListId,
    currentListName,
    items,
    itemsListId,
    loadingItems,
    otherListsItems,
    unreadNoteItems,
    listsError,
    selectList,
    createList,
    updateList,
    findListBySlug,
    deleteList,
    canDeleteList,
    createItem,
    updateItem,
    setItemNotesEnabled,
    deleteItem,
    markItemDone,
    markItemUndone,
    shareList,
    removeShare,
    clearListsError,
    openNotesItemId,
    notes,
    loadingNotes,
    openNotes,
    closeNotes,
    addNote,
    removeNote,
    markNotesUnreadAndClose,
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
