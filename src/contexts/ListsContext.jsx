import {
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
  adjustItemCount as serviceAdjustItemCount,
  resetItemCounts as serviceResetItemCounts,
  setItemDayCount as serviceSetItemDayCount,
  createCounterItem as serviceCreateCounterItem,
  updateCounterItem as serviceUpdateCounterItem,
  createItem as serviceCreateItem,
  createList as serviceCreateList,
  createListWithItems as serviceCreateListWithItems,
  createNote as serviceCreateNote,
  deleteItem as serviceDeleteItem,
  deleteList as serviceDeleteList,
  deleteNote as serviceDeleteNote,
  markItemDone as serviceMarkItemDone,
  markItemUndone as serviceMarkItemUndone,
  markNotesUnread as serviceMarkNotesUnread,
  markNotesViewed as serviceMarkNotesViewed,
  removeShare as serviceRemoveShare,
  subscribeToItems,
  subscribeToLists,
  subscribeToNotes,
  updateItem as serviceUpdateItem,
  updateList as serviceUpdateList,
} from "../services/lists";
import {
  acceptListSend as serviceAcceptListSend,
  createListSend as serviceCreateListSend,
  declineListSend as serviceDeclineListSend,
  subscribeToIncomingListSends,
} from "../services/listSends";
import {
  acceptListInvite as serviceAcceptListInvite,
  createListInvite,
  declineListInvite as serviceDeclineListInvite,
  subscribeToIncomingListInvites,
} from "../services/listInvites";
import computeUnreadNoteItems from "../utils/computeUnreadNoteItems";
import { normalizeEmailKey } from "../utils/email";
import { slugify } from "../utils/slug";
import { useAuth } from "./AuthContext";

const ListsContext = createContext(null);

const SYNCED = { hasPendingWrites: false, fromCache: false };

export function ListsProvider({ children }) {
  const { user, profile } = useAuth();
  const { t } = useTranslation();
  const [lists, setLists] = useState(null);
  const [loadingLists, setLoadingLists] = useState(false);
  const [currentListId, setCurrentListId] = useState(null);
  const [currentListName, setCurrentListName] = useState(null);
  const [items, setItems] = useState(null);
  const [itemsListId, setItemsListId] = useState(null);
  const [loadingItems, setLoadingItems] = useState(false);
  // Whether the current list's items are confirmed by the server. Firestore
  // applies a tap to the local cache instantly (so the screen looks right) but
  // only sends it when the connection works; these flags expose that gap.
  const [itemsSync, setItemsSync] = useState(SYNCED);
  const [listsError, setListsError] = useState(null);
  const [incomingListSends, setIncomingListSends] = useState([]);
  const [incomingListInvites, setIncomingListInvites] = useState([]);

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
    if (!user?.email) {
      // Mirrors the existing `lists` subscription effect above: resetting
      // to empty on logout is synchronous by design, and this pattern is
      // already tolerated elsewhere in this file.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setIncomingListSends([]);
      return undefined;
    }
    const unsubscribe = subscribeToIncomingListSends(
      normalizeEmailKey(user.email),
      setIncomingListSends,
      (err) => setListsError(err.message),
    );
    return () => unsubscribe();
  }, [user]);

  useEffect(() => {
    if (!user?.email) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setIncomingListInvites([]);
      return undefined;
    }
    const unsubscribe = subscribeToIncomingListInvites(
      normalizeEmailKey(user.email),
      setIncomingListInvites,
      (err) => setListsError(err.message),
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
      (data, meta) => {
        setItems(data);
        setItemsListId(currentListId);
        setItemsSync(meta ?? SYNCED);
        setLoadingItems(false);
      },
      (err) => {
        setListsError(err.message);
        setLoadingItems(false);
      },
      { includeMetadata: true },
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
        // Deliberately swallowed, not surfaced via setListsError: this
        // subscription only feeds the cross-list unread-note badge, a
        // best-effort background feature, not anything the user is
        // actively doing. A brand-new list's items query can transiently
        // permission-deny once (isMember()'s get() on the parent list doc
        // racing the list write's consistency) before onSnapshot's own
        // automatic retry succeeds — surfacing that as a scary "Missing or
        // insufficient permissions" banner alarms the user over something
        // that fixes itself within moments and never affects anything they
        // can see or interact with.
        () => {},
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

  const createList = async (name, listSlug, listType) => {
    if (!user) return;
    await serviceCreateList(user.uid, name, listSlug, listType);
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
    await serviceDeleteList(listId, user?.uid);

    if (currentListId === listId) {
      setCurrentListId(null);
      setCurrentListName(null);
      setItems(null);
    }
  };

  const createItem = async (text, categoryId) => {
    if (!currentListId || !user) return;
    await serviceCreateItem(currentListId, text, user.uid, categoryId);
  };

  const updateItem = async (itemId, fields) => {
    await serviceUpdateItem(currentListId, itemId, fields);
  };

  const createCounterItem = async (text, categoryId) => {
    if (!currentListId || !user) return;
    await serviceCreateCounterItem(currentListId, text, user.uid, categoryId);
  };

  // fields: { listItemText?, categoryId?: string | null } (null clears it)
  const updateCounterItem = async (itemId, fields) => {
    await serviceUpdateCounterItem(currentListId, itemId, fields);
  };

  // Counter doses are per day: every call names the day (a local "YYYY-MM-DD"
  // key) it applies to, so the data layer never has to guess what "today" is.
  const adjustItemCount = async (itemId, dateKey, delta) => {
    await serviceAdjustItemCount(currentListId, itemId, dateKey, delta);
  };

  const resetItemCount = async (itemId, dateKey) => {
    await serviceSetItemDayCount(currentListId, itemId, dateKey, 0);
  };

  const resetAllItemCounts = async (itemIds, dateKey) => {
    if (!currentListId || itemIds.length === 0) return;
    await serviceResetItemCounts(currentListId, itemIds, dateKey);
  };

  const setItemNotesEnabled = async (itemId, enabled) => {
    await serviceUpdateItem(currentListId, itemId, { notesEnabled: enabled });
  };

  const deleteItem = async (itemId) => {
    await serviceDeleteItem(currentListId, itemId);
  };

  const copyItemToList = async (itemId, targetListId, categoryId) => {
    const item = items?.[itemId];
    if (!item || !user) return;
    await serviceCreateItem(
      targetListId,
      item.listItemText,
      user.uid,
      categoryId,
    );
  };

  const moveItemToList = async (itemId, targetListId, categoryId) => {
    await copyItemToList(itemId, targetListId, categoryId);
    await deleteItem(itemId);
  };

  const markItemDone = async (itemId) => {
    if (!user || !profile?.nickname) return;
    await serviceMarkItemDone(
      currentListId,
      itemId,
      user.uid,
      profile.nickname,
    );
  };

  const markItemUndone = async (itemId) => {
    if (!user || !profile?.nickname) return;
    await serviceMarkItemUndone(
      currentListId,
      itemId,
      user.uid,
      profile.nickname,
    );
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
    if (!currentListId || !openNotesItemId || !user || !profile?.nickname)
      return;
    await serviceCreateNote(
      currentListId,
      openNotesItemId,
      text,
      user.uid,
      profile.nickname,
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
    if (!user) return;
    if (!profile?.nickname) throw new Error(t("share.profileNotReady"));
    const toEmailKey = normalizeEmailKey(email);
    if (toEmailKey === normalizeEmailKey(user.email)) {
      throw new Error(t("share.cannotShareWithSelf"));
    }
    const listName = lists?.[listId]?.listName ?? currentListName ?? "";
    await createListInvite(
      listId,
      listName,
      user.uid,
      profile.nickname,
      toEmailKey,
    );
  };

  const removeShare = async (listId, uid) => {
    await serviceRemoveShare(listId, uid);
  };

  const sendList = async (listName, items, email) => {
    if (!user) return;
    if (!profile?.nickname) throw new Error(t("share.profileNotReady"));
    const toEmailKey = normalizeEmailKey(email);
    if (toEmailKey === normalizeEmailKey(user.email)) {
      throw new Error(t("share.cannotShareWithSelf"));
    }
    await serviceCreateListSend(
      user.uid,
      profile.nickname,
      toEmailKey,
      listName,
      items,
    );
  };

  const acceptListInvite = async (invite) => {
    if (!user) return;
    const alreadyMember = Boolean(lists?.[invite.listId]);
    await serviceAcceptListInvite(
      invite.id,
      invite.listId,
      user.uid,
      alreadyMember,
    );
  };

  const declineListInvite = async (inviteId) => {
    await serviceDeclineListInvite(inviteId);
  };

  const declineListSend = async (sendId) => {
    await serviceDeclineListSend(sendId);
  };

  const acceptListSend = async (sendId, resolvedItems, listName, listSlug) => {
    if (!user) return;
    await serviceAcceptListSend(
      sendId,
      resolvedItems,
      user.uid,
      listName,
      listSlug,
    );
  };

  const restoreList = async (listName, listSlug, items, listType) => {
    if (!user) return;
    await serviceCreateListWithItems(
      user.uid,
      listName,
      listSlug,
      items,
      listType,
    );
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
    itemsSync,
    loadingItems,
    otherListsItems,
    unreadNoteItems,
    listsError,
    selectList,
    createList,
    updateList,
    findListBySlug,
    deleteList,
    createItem,
    createCounterItem,
    updateCounterItem,
    adjustItemCount,
    resetItemCount,
    resetAllItemCounts,
    updateItem,
    setItemNotesEnabled,
    deleteItem,
    copyItemToList,
    moveItemToList,
    markItemDone,
    markItemUndone,
    shareList,
    removeShare,
    incomingListSends,
    incomingListInvites,
    sendList,
    acceptListInvite,
    declineListInvite,
    declineListSend,
    acceptListSend,
    restoreList,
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
