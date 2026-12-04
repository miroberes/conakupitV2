import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import { useLists } from "../contexts/ListsContext";
import { useAuth } from "../contexts/AuthContext";
import { useCatalog } from "../contexts/CatalogContext";
import { useUserNicknames } from "../hooks/useUserNicknames";
import ListOfItems from "../components/lists/ListOfItems";
import ListOfCounters from "../components/lists/ListOfCounters";
import ListEditorForm from "../components/ListEditorForm/ListEditorForm";
import Modal from "../components/ui/Modal";
import ListModal from "../components/modals/ListModal";
import ShareListModal from "../components/modals/ShareListModal";
import SendListModal from "../components/modals/SendListModal";
import AssignItemCategoryModal from "../components/modals/AssignItemCategoryModal";
import AssignBatchCategoryModal from "../components/modals/AssignBatchCategoryModal";
import SaveItemToCatalogModal from "../components/modals/SaveItemToCatalogModal";
import MoveItemCategoryForm from "../components/modals/MoveItemCategoryForm";
import MoveOrCopyItemToListForm from "../components/modals/MoveOrCopyItemToListForm";
import CatalogPickerModal from "../components/modals/CatalogPickerModal";
import CatalogManageModal from "../components/modals/CatalogManageModal";
import NotesModal from "../components/modals/NotesModal";
import DeleteModal from "../components/modals/DeleteModal";
import DeleteListWarningModal from "../components/modals/DeleteListWarningModal";
import IconButton from "../components/ui/IconButton";
import Input from "../components/ui/Input";
import Spinner from "../components/ui/Spinner";
import {
  BackIcon,
  DeleteIcon,
  EditIcon,
  SearchIcon,
  SendIcon,
  ShareIcon,
} from "../components/ui/icons";
import {
  findInvalidBatchLine,
  isDuplicateListItem,
  isNameTooShort,
  splitBatchLines,
} from "../utils/listValidation";
import { hasSlugCollision, slugify } from "../utils/slug";
import { isCounterList } from "../utils/listType";
import { toUserMessage } from "../utils/errorMessage";

const BATCH_ERROR_KEYS = {
  tooShort: "item.batchTextTooShort",
  duplicateExisting: "item.batchDuplicateExisting",
  duplicateInBatch: "item.batchDuplicateInBatch",
};

const ErrorText = styled.p`
  font-size: 0.85rem;
  font-weight: 600;
  color: ${(props) => props.theme.colors.danger};
  padding: 8px 12px 0;
  margin: 0;
`;

const HeaderRow = styled.div`
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 6px 6px 6px 12px;
  border-bottom: 1px solid ${(props) => props.theme.colors.border};
`;

const ListNameHeading = styled.h1`
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: ${(props) => props.theme.font.display};
  font-size: 1.05rem;
  font-weight: 700;
  color: ${(props) => props.theme.colors.text};
  margin: 0;
`;

const OwnerTag = styled.span`
  font-size: 0.78rem;
  font-weight: 400;
  color: ${(props) => props.theme.colors.textMuted};
  margin-left: 4px;
`;

const SearchInputWrapper = styled.div`
  flex: 1;
  min-width: 0;
`;

const ItemFormTitle = styled.h3`
  font-family: ${(props) => props.theme.font.display};
  margin: 0 0 12px;
  font-size: 1.05rem;
  color: ${(props) => props.theme.colors.text};
`;

const NotFoundMessage = styled.div`
  padding: 40px 20px;
  text-align: center;
  color: ${(props) => props.theme.colors.textMuted};
`;

function ListDetailsPage() {
  const { userId, listSlug } = useParams();
  const navigate = useNavigate();
  const { user, isAdmin } = useAuth();
  const { t } = useTranslation();
  const {
    lists,
    loadingLists,
    items,
    itemsListId,
    itemsSync,
    loadingItems,
    listsError,
    selectList,
    findListBySlug,
    updateList,
    deleteList,
    createItem,
    createCounterItem,
    updateCounterItem,
    adjustItemCount,
    resetItemCount,
    resetAllItemCounts,
    updateItem,
    deleteItem,
    copyItemToList,
    moveItemToList,
    markItemDone,
    markItemUndone,
    shareList,
    sendList,
    removeShare,
    clearListsError,
    openNotesItemId,
    notes,
    loadingNotes,
    openNotes,
    closeNotes,
    addNote,
    removeNote,
    setItemNotesEnabled,
    markNotesUnreadAndClose,
  } = useLists();
  const {
    catalogItems,
    categories,
    categorySuggestionNames,
    isInCatalog,
    saveToCatalog,
    resolveCategoryId,
    resolveOwnCategoryId,
    findOwnCatalogItemByText,
    updateCatalogItem: updateCatalogItemInContext,
    deleteCatalogItem: deleteCatalogItemInContext,
    createCategory,
    renameCategory,
    deleteCategory,
    canDeleteCategory,
    moveCatalogItemToCategory,
    addItemToCategory,
    canManageCatalogItem,
    canManageCategory,
    catalogError,
    clearCatalogError,
  } = useCatalog();

  const list = useMemo(
    () => findListBySlug(userId, listSlug),
    [findListBySlug, userId, listSlug],
  );

  const ownerNicknames = useUserNicknames(
    list && list.ownerId !== user.uid ? [list.ownerId] : [],
  );

  const otherLists = Object.entries(lists || {})
    .filter(([id]) => id !== list?.id)
    .map(([id, l]) => ({ id, listName: l.listName, ownerId: l.ownerId }));

  const otherListsOwnerNicknames = useUserNicknames(
    otherLists.filter((l) => l.ownerId !== user.uid).map((l) => l.ownerId),
  );

  useEffect(() => {
    if (!list) return undefined;
    selectList(list.id, list.listName);
    return () => selectList(null, null);
    // Deliberately depends on list.id only, not list.listName: this effect's
    // job is the items-subscription lifecycle (select/deselect the current
    // list), which only cares about identity, not display name. Including
    // listName here caused a spurious deselect/reselect cycle on every
    // rename, which transiently unsubscribed the items listener in
    // ListsContext (see its effect at ListsContext.jsx, deps
    // [currentListId, user]) and produced a flash of the empty-list state.
    // currentListName in ListsContext is not read anywhere outside that
    // file itself, so a stale copy there after a rename is harmless — this
    // page always renders list.listName directly, not the context copy.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list?.id]);

  // Known, deliberately-deferred limitation: `list` (and therefore the
  // not-found detection below, and the selectList effect above) can
  // resolve to null for one transient render during a rename — the
  // renamed list's data (new listSlug) can land, via ListsContext's
  // subscription, before navigate() finishes swapping the URL's slug
  // segment to match (see listUpdateSubmitHandler's `await
  // updateList(...)` followed by `navigate(...)`). findListBySlug then
  // briefly finds no match against the still-old URL slug. This is not
  // the same issue the selectList effect's dependency array was fixed
  // for above; that fix (list.id-only deps) narrowed but did not close
  // this window, since list?.id genuinely changes to undefined for that
  // one render. Not fixed here — see e2e/route-to-list-details.spec.js's
  // rename test for how the transient is tolerated in test coverage.
  useEffect(() => {
    if (loadingLists || list) return undefined;
    const timer = setTimeout(
      () => navigate("/list-editor", { replace: true }),
      3000,
    );
    return () => clearTimeout(timer);
  }, [loadingLists, list, navigate]);

  const [searchParams, setSearchParams] = useSearchParams();

  useEffect(() => {
    const openNotesItemIdParam = searchParams.get("openNotes");
    if (!openNotesItemIdParam || !items || !list) return;
    // `items` can transiently belong to a *previous* list for one or more
    // renders after navigating here with a different list's slug in the
    // URL — ListsContext's onSnapshot subscription for the new list hasn't
    // delivered yet. If we trusted a "not found" result in that window,
    // we'd strip the param before the correct items ever arrive, and the
    // notes modal would never open. Bail out without touching the URL;
    // once `itemsListId` catches up to `list.id`, `items`/`itemsListId`
    // change and this effect naturally re-fires with the right data.
    if (itemsListId !== list.id) return;
    if (items[openNotesItemIdParam]) {
      openNotes(openNotesItemIdParam);
    }
    const next = new URLSearchParams(searchParams);
    next.delete("openNotes");
    setSearchParams(next, { replace: true });
    // Deliberately omits `openNotes`/`setSearchParams`/`list` from deps:
    // `openNotes` is a plain function redefined every ListsContext render
    // (not memoized), and including it here would re-run this effect (and
    // re-subscribe notes) on every unrelated context update. `list` is a
    // fresh object each render (from a useMemo keyed on lists/userId/slug)
    // and its identity isn't what this effect cares about — only its `id`,
    // which is compared inline against `itemsListId` above. The effect's
    // own param-stripping re-triggers it safely once `searchParams`
    // changes, at which point `openNotesItemIdParam` is gone and it
    // no-ops. `items`/`itemsListId` ARE included: they're exactly the
    // signal this effect needs to know when it's safe to trust a
    // "not found" result instead of stale data from the previous list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, items, itemsListId]);

  const [listItemText, setListItemText] = useState("");
  const [isCreatingListItem, setIsCreatingListItem] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [isReassigningCategory, setIsReassigningCategory] = useState(false);
  const [isMovingToList, setIsMovingToList] = useState(false);
  const [deletingItemId, setDeletingItemId] = useState(null);
  const [newListName, setNewListName] = useState("");
  const [newListNotesEnabled, setNewListNotesEnabled] = useState(true);
  const [isListModalVisible, setIsListModalVisible] = useState(false);
  const [listDeleteStep, setListDeleteStep] = useState(null); // null | "warning" | "confirm"
  const [isSharing, setIsSharing] = useState(false);
  const [isSendingList, setIsSendingList] = useState(false);
  const [localError, setLocalError] = useState(null);
  const [pendingCategoryAssignment, setPendingCategoryAssignment] =
    useState(null);
  const [pendingCatalogSave, setPendingCatalogSave] = useState(null);
  const [pendingBatchAssignment, setPendingBatchAssignment] = useState(null);
  const [presetCategory, setPresetCategory] = useState(null);
  const [skipCatalogSave, setSkipCatalogSave] = useState(false);
  const [catalogCategoryName, setCatalogCategoryName] = useState("");
  const [isCatalogPickerVisible, setIsCatalogPickerVisible] = useState(false);
  const [isCatalogManageVisible, setIsCatalogManageVisible] = useState(false);
  const [clearingDoneIds, setClearingDoneIds] = useState(null);
  const [isSearchingList, setIsSearchingList] = useState(false);
  const [listSearchQuery, setListSearchQuery] = useState("");

  const editingItemCreatorNicknames = useUserNicknames(
    editingItem && editingItem.createdBy !== user.uid
      ? [editingItem.createdBy]
      : [],
  );

  if (loadingLists) return <Spinner />;

  if (!list) {
    return <NotFoundMessage>{t("list.notFound")}</NotFoundMessage>;
  }

  const isCurrentListOwner = list.ownerId === user.uid;
  const isCounter = isCounterList(list);

  // ---- Counter-list handlers ----
  // Counter lists (dose tracking) skip the catalog/category/notes machinery
  // entirely, so they have their own small set of handlers.

  const runCounterAction = async (action) => {
    setLocalError(null);
    clearListsError();
    try {
      await action();
      return true;
    } catch (err) {
      setLocalError(toUserMessage(err, t));
      return false;
    }
  };

  // Turns a typed/picked category NAME into an id the way the shopping flow
  // does (reuse an own or system category, else create a personal one).
  // Returns undefined for "no category", null on failure (error already set).
  const resolveCounterCategory = async (categoryName) => {
    const trimmed = categoryName.trim();
    if (!trimmed) return undefined;
    if (trimmed.length < 3) {
      setLocalError(t("catalog.categoryTooShort"));
      return null;
    }
    const categoryId = await resolveCategoryId(trimmed);
    if (!categoryId) {
      setLocalError(t("counter.categoryFailed"));
      return null;
    }
    return categoryId;
  };

  const counterAddHandler = async (text, categoryName = "") => {
    if (isNameTooShort(text)) {
      setLocalError(t("item.textTooShort"));
      return false;
    }
    if (isDuplicateListItem(items, text)) {
      setLocalError(t("item.duplicate"));
      return false;
    }
    setLocalError(null);
    const categoryId = await resolveCounterCategory(categoryName);
    if (categoryId === null) return false;
    return runCounterAction(() => createCounterItem(text.trim(), categoryId));
  };

  // changes: { name?, categoryName? }. categoryName "" clears the category.
  const counterEditHandler = async (itemId, { name, categoryName }) => {
    const fields = {};
    if (name !== undefined) fields.listItemText = name;
    if (categoryName !== undefined) {
      const categoryId = await resolveCounterCategory(categoryName);
      if (categoryId === null) return false;
      fields.categoryId = categoryId ?? null;
    }
    return runCounterAction(() => updateCounterItem(itemId, fields));
  };

  // ---- Item handlers ----

  const groupBatchLinesByCatalog = (lines) =>
    lines.reduce(
      (acc, text) => {
        const catalogItem = findOwnCatalogItemByText(text);
        if (catalogItem) acc.matched.push({ text, catalogItem });
        else acc.unmatched.push(text);
        return acc;
      },
      { matched: [], unmatched: [] },
    );

  const createItemUnderPresetCategory = async (text) => {
    const { categoryId: presetCategoryId, categoryName } = presetCategory;
    let categoryId = presetCategoryId;
    if (presetCategoryId) {
      if (!isInCatalog(text) && !skipCatalogSave) {
        categoryId = await saveToCatalog(text, categoryName);
        if (!categoryId) return false;
      }
    } else {
      const trimmedCatalogCategoryName = catalogCategoryName.trim();
      if (trimmedCatalogCategoryName) {
        categoryId = await saveToCatalog(text, trimmedCatalogCategoryName);
        if (!categoryId) return false;
      }
    }
    await createItem(text, categoryId);
    return true;
  };

  const listItemFormSubmitHandler = async (event) => {
    event.preventDefault();
    setLocalError(null);

    if (editingItem) {
      if (!editingItem.listItemText.trim()) {
        setLocalError(t("item.textRequired"));
        return;
      }
      if (isNameTooShort(editingItem.listItemText)) {
        setLocalError(t("item.textTooShort"));
        return;
      }
      await updateItem(editingItem.id, {
        listItemText: editingItem.listItemText,
      });
      setEditingItem(null);
      setIsCreatingListItem(false);
    } else {
      if (!listItemText.trim()) {
        setLocalError(t("item.textRequired"));
        return;
      }
      const lines = splitBatchLines(listItemText);
      if (lines.length > 1) {
        const invalid = findInvalidBatchLine(items, lines);
        if (invalid) {
          setLocalError(
            t(BATCH_ERROR_KEYS[invalid.reason], { line: invalid.line }),
          );
          return;
        }
        if (presetCategory) {
          const { categoryId: presetCategoryId, categoryName } = presetCategory;
          if (presetCategoryId) {
            const needsCatalogWrite = lines.some(
              (line) => !isInCatalog(line) && !skipCatalogSave,
            );
            let resolvedOwnCategoryId;
            if (needsCatalogWrite) {
              resolvedOwnCategoryId = await resolveOwnCategoryId(categoryName);
              if (!resolvedOwnCategoryId) return;
            }
            for (const line of lines) {
              if (!isInCatalog(line) && !skipCatalogSave) {
                const saved = await addItemToCategory(
                  resolvedOwnCategoryId,
                  line,
                );
                if (!saved) return;
                await createItem(line, resolvedOwnCategoryId);
              } else {
                await createItem(line, presetCategoryId);
              }
            }
          } else {
            const trimmedCatalogCategoryName = catalogCategoryName.trim();
            let categoryId;
            if (trimmedCatalogCategoryName) {
              categoryId = await resolveOwnCategoryId(
                trimmedCatalogCategoryName,
              );
              if (!categoryId) return;
            }
            for (const line of lines) {
              if (categoryId) {
                const saved = await addItemToCategory(categoryId, line);
                if (!saved) return;
              }
              await createItem(line, categoryId);
            }
          }
          setPresetCategory(null);
          setSkipCatalogSave(false);
          setCatalogCategoryName("");
          setListItemText("");
          setIsCreatingListItem(false);
          return;
        }
        setPendingBatchAssignment(groupBatchLinesByCatalog(lines));
        setListItemText("");
        setIsCreatingListItem(false);
        return;
      }
      if (isNameTooShort(listItemText)) {
        setLocalError(t("item.textTooShort"));
        return;
      }
      if (isDuplicateListItem(items, listItemText)) {
        setLocalError(t("item.duplicate"));
        return;
      }
      if (presetCategory) {
        const ok = await createItemUnderPresetCategory(listItemText);
        if (!ok) return;
        setPresetCategory(null);
        setSkipCatalogSave(false);
        setCatalogCategoryName("");
        setListItemText("");
        setIsCreatingListItem(false);
        return;
      }
      setPendingCategoryAssignment({
        text: listItemText,
        alsoSaveToCatalog: !isInCatalog(listItemText),
        mode: "create",
      });
      setListItemText("");
      setIsCreatingListItem(false);
    }
  };

  const cancelListItemEditingHandler = (event) => {
    event.preventDefault();
    setIsCreatingListItem(false);
    setListItemText("");
    setEditingItem(null);
    setIsReassigningCategory(false);
    setIsMovingToList(false);
    setPresetCategory(null);
    setSkipCatalogSave(false);
    setCatalogCategoryName("");
    setLocalError(null);
  };

  const handleAddItemToCategoryClick = (categoryId, categoryName) => {
    setPresetCategory({ categoryId, categoryName });
    setSkipCatalogSave(false);
    setCatalogCategoryName("");
    setIsCreatingListItem(true);
    setEditingItem(null);
    setDeletingItemId(null);
    setLocalError(null);
  };

  const listItemClickHandler = (id) => {
    setEditingItem({ ...items[id], id });
    setIsCreatingListItem(true);
    setIsReassigningCategory(false);
    setIsMovingToList(false);
    setDeletingItemId(null);
    setLocalError(null);
  };

  const listItemMarkDoneClickHandler = async (id) => {
    const item = items[id];
    if (item.listItemDone) {
      await markItemUndone(id);
    } else {
      await markItemDone(id);
      if (!isCataloguedInCategory(item)) {
        const categoryName = categories.find(
          (c) => c.id === item.categoryId,
        )?.name;
        if (item.categoryId) {
          setPendingCatalogSave({
            text: item.listItemText,
            categoryId: item.categoryId,
            categoryName,
          });
        } else {
          setPendingCategoryAssignment({
            text: item.listItemText,
            alsoSaveToCatalog: true,
            mode: "markDone",
            itemId: id,
          });
        }
      }
    }
    setDeletingItemId(null);
    setIsCreatingListItem(false);
    setLocalError(null);
  };

  const listItemDeleteClickHandler = (id) => {
    setDeletingItemId(id);
    setIsCreatingListItem(false);
    clearListsError();
  };

  const listItemDeleteConfirmedHandler = async () => {
    const deletedItem = items[deletingItemId];
    try {
      await deleteItem(deletingItemId);
      if (deletedItem && !isCataloguedInCategory(deletedItem)) {
        setPendingCatalogSave({
          text: deletedItem.listItemText,
          categoryId: deletedItem.categoryId,
          categoryName: categories.find((c) => c.id === deletedItem.categoryId)
            ?.name,
        });
      }
    } catch (err) {
      setLocalError(toUserMessage(err, t));
    }
    setDeletingItemId(null);
  };

  const listItemDeleteCanceledHandler = () => setDeletingItemId(null);

  const clearDoneClickHandler = (ids) => {
    setClearingDoneIds(ids);
    setLocalError(null);
    clearListsError();
  };

  const confirmClearDoneHandler = async () => {
    const ids = clearingDoneIds;
    const results = await Promise.allSettled(ids.map((id) => deleteItem(id)));
    const failedCount = results.filter((r) => r.status === "rejected").length;
    if (failedCount > 0) {
      setLocalError(
        t("item.clearDonePartialFailure", {
          succeeded: ids.length - failedCount,
          total: ids.length,
        }),
      );
    } else {
      setLocalError(null);
    }
    setClearingDoneIds(null);
  };

  const cancelClearDoneHandler = () => setClearingDoneIds(null);

  const isCataloguedInCategory = (item) => {
    const catalogItem = findOwnCatalogItemByText(item.listItemText);
    return Boolean(catalogItem && catalogItem.categoryId === item.categoryId);
  };

  const handleConfirmCategoryAssignment = async (text, categoryName) => {
    const {
      alsoSaveToCatalog: canSaveToCatalog,
      mode,
      itemId,
    } = pendingCategoryAssignment;
    const categoryId = await resolveCategoryId(categoryName);
    if (!categoryId) return false;
    if (mode === "markDone") {
      // Only the list owner or the item's own creator may set categoryId on
      // it (firestore.rules); a non-owner, non-creator member can still
      // pick a category here to save the item into their own catalog, but
      // must not attempt to persist it onto someone else's list item.
      const canEditItem =
        isCurrentListOwner || items[itemId]?.createdBy === user.uid;
      if (canEditItem) {
        await updateItem(itemId, { categoryId });
      }
      if (canSaveToCatalog) {
        setPendingCatalogSave({ text, categoryName, categoryId });
      }
    } else if (mode === "create") {
      await createItem(text, categoryId);
      if (canSaveToCatalog) {
        setPendingCatalogSave({ text, categoryName, categoryId });
      }
    } else if (mode === "delete" && canSaveToCatalog) {
      setPendingCatalogSave({ text, categoryName, categoryId });
    }
    setPendingCategoryAssignment(null);
    return true;
  };

  const handleSkipCategoryAssignment = async () => {
    if (pendingCategoryAssignment.mode === "create") {
      await createItem(pendingCategoryAssignment.text, undefined);
    }
    setPendingCategoryAssignment(null);
    clearCatalogError();
  };

  const handleConfirmBatchAssignment = async (
    newCategoryName,
    moveMatched,
    skipBatchCatalogSave,
  ) => {
    const { matched, unmatched } = pendingBatchAssignment;
    let newCategoryId;
    if (newCategoryName && (unmatched.length > 0 || moveMatched)) {
      newCategoryId = await resolveCategoryId(newCategoryName);
      if (!newCategoryId) return false;
    }
    for (const { text, catalogItem } of matched) {
      if (moveMatched && newCategoryId) {
        await moveCatalogItemToCategory(catalogItem.id, newCategoryId);
        await createItem(text, newCategoryId);
      } else {
        await createItem(text, catalogItem.categoryId);
      }
    }
    for (const text of unmatched) {
      if (newCategoryId && !skipBatchCatalogSave) {
        const saved = await addItemToCategory(newCategoryId, text);
        if (!saved) return false;
      }
      await createItem(text, newCategoryId);
    }
    setPendingBatchAssignment(null);
    return true;
  };

  const handleSkipBatchAssignment = async () => {
    const { matched, unmatched } = pendingBatchAssignment;
    for (const { text, catalogItem } of matched) {
      await createItem(text, catalogItem.categoryId);
    }
    for (const text of unmatched) {
      await createItem(text, undefined);
    }
    setPendingBatchAssignment(null);
    clearCatalogError();
  };

  const handleReassignItemCategory = async (itemId, itemText, categoryName) => {
    const categoryId = await resolveOwnCategoryId(categoryName);
    if (!categoryId) return false;
    await updateItem(itemId, { categoryId });
    setEditingItem((prev) =>
      prev && prev.id === itemId ? { ...prev, categoryId } : prev,
    );
    const matchingCatalogItem = findOwnCatalogItemByText(itemText);
    if (matchingCatalogItem) {
      await moveCatalogItemToCategory(matchingCatalogItem.id, categoryId);
    }
    return true;
  };

  const resolveCategoryIdForOwnCatalog = async (item) => {
    if (!item.categoryId) return undefined;
    const categoryName = categories.find((c) => c.id === item.categoryId)?.name;
    return categoryName ? resolveOwnCategoryId(categoryName) : undefined;
  };

  const handleCopyItemToList = async (itemId, targetListId) => {
    const categoryId = await resolveCategoryIdForOwnCatalog(items[itemId]);
    await copyItemToList(itemId, targetListId, categoryId);
  };

  const handleMoveItemToList = async (itemId, targetListId) => {
    const categoryId = await resolveCategoryIdForOwnCatalog(items[itemId]);
    await moveItemToList(itemId, targetListId, categoryId);
  };

  const handleOpenCatalogPicker = () => {
    setLocalError(null);
    setIsCatalogPickerVisible(true);
    setIsCreatingListItem(false);
  };

  const handleCloseCatalogPicker = () => {
    setIsCatalogPickerVisible(false);
    setLocalError(null);
  };

  const handleOpenCatalogManage = () => {
    setIsCatalogPickerVisible(false);
    setIsCatalogManageVisible(true);
    clearCatalogError();
  };

  const handleCloseCatalogManage = () => {
    setIsCatalogManageVisible(false);
    clearCatalogError();
  };

  const handlePickCatalogItemFromPicker = async (catalogItem) => {
    if (isDuplicateListItem(items, catalogItem.text)) {
      setLocalError(t("item.duplicate"));
      return;
    }
    await createItem(catalogItem.text, catalogItem.categoryId);
    setIsCatalogPickerVisible(false);
  };

  const handlePickCatalogItemFromAutocomplete = (text) => {
    if (isDuplicateListItem(items, text)) {
      setLocalError(t("item.duplicate"));
      return;
    }
    setPendingCategoryAssignment({
      text,
      alsoSaveToCatalog: false,
      mode: "create",
    });
    setListItemText("");
    setIsCreatingListItem(false);
  };

  // ---- List-level handlers (rename / share / delete) ----

  const listUpdateClickHandler = () => {
    setNewListName(list.listName);
    setNewListNotesEnabled(list.notesEnabled !== false);
    setIsListModalVisible(true);
    setLocalError(null);
  };

  const listUpdateSubmitHandler = async () => {
    if (!newListName.trim()) {
      setLocalError(t("list.nameRequired"));
      return;
    }
    if (isNameTooShort(newListName)) {
      setLocalError(t("list.nameTooShort"));
      return;
    }
    if (
      Object.entries(lists).some(
        ([id, l]) => id !== list.id && l.listName === newListName,
      )
    ) {
      setLocalError(t("list.duplicateName", { name: newListName }));
      return;
    }
    const slug = slugify(newListName);
    if (hasSlugCollision(lists, list.ownerId, slug, list.id)) {
      setLocalError(t("list.slugDuplicate"));
      return;
    }
    await updateList(list.id, newListName, slug, newListNotesEnabled);
    setIsListModalVisible(false);
    setLocalError(null);
    // the URL's slug segment is now stale; move to the new one so the page
    // doesn't 404 against its own rename.
    navigate(`/list-editor/${list.ownerId}/${slug}`, { replace: true });
  };

  const listModalCancelHandler = () => {
    setNewListName("");
    setIsListModalVisible(false);
    setLocalError(null);
    clearListsError();
  };

  const listDeleteClickHandler = () => {
    setLocalError(null);
    clearListsError();
    const itemCount = items ? Object.keys(items).length : 0;
    setListDeleteStep(itemCount > 0 ? "warning" : "confirm");
  };

  const listDeleteWarningContinueHandler = () => setListDeleteStep("confirm");

  const listDeleteConfirmedHandler = async () => {
    try {
      await deleteList(list.id);
      navigate("/list-editor");
    } catch (err) {
      setLocalError(toUserMessage(err, t));
    }
    setListDeleteStep(null);
  };

  const listDeleteCanceledHandler = () => setListDeleteStep(null);

  const handleShare = (listId, email) => shareList(listId, email);

  const handleRemoveShare = (listId, uid) => removeShare(listId, uid);

  const buildListSendSnapshot = () => {
    const itemsArray = items ? Object.values(items) : [];
    return itemsArray.map((item) => ({
      text: item.listItemText,
      categoryName:
        categories.find((c) => c.id === item.categoryId)?.name ?? null,
    }));
  };

  const handleSendList = (email) =>
    sendList(list.listName, buildListSendSnapshot(), email);

  // ---- List search ----

  const toggleListSearch = () => {
    if (isSearchingList) {
      setIsSearchingList(false);
      setListSearchQuery("");
    } else {
      setIsSearchingList(true);
    }
  };

  // ---- Render ----

  const error = listsError || localError;
  const isUpdating = !!editingItem;
  const isItemFormVisible = isCreatingListItem || isUpdating;
  const submitButtonCaption = isUpdating
    ? t("item.editSubmit")
    : t("item.addSubmit");
  // Only the list owner or the item's own creator may write to it
  // (firestore.rules) - a non-owner, non-creator member can still open the
  // edit modal to reach copy/move-to-list, but text/category edits and
  // submit must stay locked, since those calls would be rejected server-side.
  const canEditEditingItem =
    isUpdating && (isCurrentListOwner || editingItem.createdBy === user.uid);
  const isSubmitDisabled = isUpdating && !canEditEditingItem;
  const listItemsArray = items ? Object.values(items) : [];
  const listDoneCount = listItemsArray.filter((i) => i.listItemDone).length;
  const listUndoneCount = listItemsArray.length - listDoneCount;
  return (
    <div>
      <HeaderRow>
        <IconButton
          icon={BackIcon}
          altName={t("list.backToAll")}
          clicked={() => navigate("/list-editor")}
        />
        {isSearchingList ? (
          <SearchInputWrapper>
            <Input
              type="search"
              placeholder={t("list.searchPlaceholder")}
              value={listSearchQuery}
              inputChanged={(e) => setListSearchQuery(e.target.value)}
              // eslint-disable-next-line jsx-a11y/no-autofocus
              autoFocus
            />
          </SearchInputWrapper>
        ) : (
          <ListNameHeading>
            {list.listName}
            {!isCurrentListOwner && ownerNicknames[list.ownerId] && (
              <OwnerTag>({ownerNicknames[list.ownerId]})</OwnerTag>
            )}
          </ListNameHeading>
        )}
        {!isCounter && (
          <IconButton
            icon={SearchIcon}
            altName={t("list.search")}
            clicked={toggleListSearch}
          />
        )}
        {!isSearchingList && isCurrentListOwner && (
          <IconButton
            icon={EditIcon}
            altName={t("list.renameTitle")}
            clicked={listUpdateClickHandler}
          />
        )}
        {!isSearchingList && isCurrentListOwner && !isCounter && (
          <IconButton
            icon={ShareIcon}
            altName={t("list.share")}
            clicked={() => setIsSharing(true)}
          />
        )}
        {!isSearchingList && isCurrentListOwner && !isCounter && (
          <IconButton
            icon={SendIcon}
            altName={t("list.send")}
            clicked={() => setIsSendingList(true)}
          />
        )}
        {!isSearchingList && isCurrentListOwner && (
          <IconButton
            icon={DeleteIcon}
            altName={t("list.delete")}
            clicked={listDeleteClickHandler}
          />
        )}
      </HeaderRow>

      {error && !isCatalogPickerVisible && !isItemFormVisible && (
        <ErrorText>{t("common.errorPrefix", { message: error })}</ErrorText>
      )}

      <DeleteListWarningModal
        visible={listDeleteStep === "warning"}
        listName={list.listName}
        itemCount={listItemsArray.length}
        doneCount={listDoneCount}
        undoneCount={listUndoneCount}
        cancel={listDeleteCanceledHandler}
        onContinue={listDeleteWarningContinueHandler}
      />

      <DeleteModal
        visible={listDeleteStep === "confirm"}
        confirm={listDeleteConfirmedHandler}
        cancel={listDeleteCanceledHandler}
        listDeleting={list.listName}
      />

      <ListModal
        isListModalVisible={isListModalVisible}
        listModalAction="updateList"
        onListModalCancel={listModalCancelHandler}
        listModalInputChangeHandler={(e) => setNewListName(e.target.value)}
        listNameModalInputValue={newListName}
        onListSubmit={listUpdateSubmitHandler}
        notesEnabled={newListNotesEnabled}
        onNotesEnabledChange={setNewListNotesEnabled}
        showNotesOption={!isCounter}
        isSubmitDisabled={
          newListName.trim() === list.listName &&
          newListNotesEnabled === (list.notesEnabled !== false)
        }
      />

      <AssignItemCategoryModal
        visible={!!pendingCategoryAssignment}
        itemText={pendingCategoryAssignment?.text}
        categories={categorySuggestionNames}
        catalogError={catalogError}
        onConfirm={handleConfirmCategoryAssignment}
        onSkip={handleSkipCategoryAssignment}
        onClose={() => setPendingCategoryAssignment(null)}
      />

      <AssignBatchCategoryModal
        visible={!!pendingBatchAssignment}
        matched={
          pendingBatchAssignment?.matched.map(({ text, catalogItem }) => ({
            text,
            categoryName:
              categories.find((c) => c.id === catalogItem.categoryId)?.name ??
              t("catalog.uncategorized"),
          })) ?? []
        }
        unmatched={pendingBatchAssignment?.unmatched ?? []}
        categories={categorySuggestionNames}
        catalogError={catalogError}
        onConfirm={handleConfirmBatchAssignment}
        onSkip={handleSkipBatchAssignment}
      />

      <SaveItemToCatalogModal
        visible={!!pendingCatalogSave}
        itemText={pendingCatalogSave?.text}
        categoryName={pendingCatalogSave?.categoryName}
        categories={categorySuggestionNames}
        onSave={async (categoryName) => {
          const { text } = pendingCatalogSave;
          const categoryId = await resolveCategoryId(categoryName);
          const existingCatalogItem = findOwnCatalogItemByText(text);
          if (existingCatalogItem) {
            await moveCatalogItemToCategory(existingCatalogItem.id, categoryId);
          } else {
            await saveToCatalog(text, categoryName);
          }
          setPendingCatalogSave(null);
        }}
        onSkip={() => setPendingCatalogSave(null)}
      />

      {(isCreatingListItem || isUpdating) && (
        <Modal onClose={cancelListItemEditingHandler}>
          <ItemFormTitle>
            {isUpdating
              ? t("item.editTitle")
              : presetCategory
                ? t("item.addTitleInCategory", {
                    category: presetCategory.categoryName,
                  })
                : t("item.addTitle")}
            {isUpdating &&
              editingItemCreatorNicknames[editingItem.createdBy] && (
                <OwnerTag>
                  ({editingItemCreatorNicknames[editingItem.createdBy]})
                </OwnerTag>
              )}
          </ItemFormTitle>
          <ListEditorForm
            onSubmit={listItemFormSubmitHandler}
            updating={isUpdating}
            listItemUpdating={editingItem}
            listItemText={listItemText}
            onChange={(e) => {
              if (isUpdating) {
                setEditingItem((prev) => ({
                  ...prev,
                  listItemText: e.target.value,
                }));
              } else {
                setListItemText(e.target.value);
              }
            }}
            readOnly={isUpdating && !canEditEditingItem}
            submitButtonCaption={submitButtonCaption}
            isSubmitDisabled={isSubmitDisabled}
            onCancel={cancelListItemEditingHandler}
            catalogItems={presetCategory ? [] : catalogItems}
            onPickCatalogItem={
              isUpdating || presetCategory
                ? undefined
                : handlePickCatalogItemFromAutocomplete
            }
            onOpenCatalogPicker={
              isUpdating || presetCategory ? undefined : handleOpenCatalogPicker
            }
            onOpenMoveCategory={
              isUpdating && canEditEditingItem
                ? () => {
                    setIsMovingToList(false);
                    setIsReassigningCategory(true);
                  }
                : undefined
            }
            onOpenMoveToList={
              isUpdating
                ? () => {
                    setIsReassigningCategory(false);
                    setIsMovingToList(true);
                  }
                : undefined
            }
            currentCategory={
              isUpdating
                ? categories.find((c) => c.id === editingItem.categoryId)?.name
                : undefined
            }
            catalogCheckbox={
              presetCategory?.categoryId && !isInCatalog(listItemText)
                ? {
                    checked: skipCatalogSave,
                    onChange: () => setSkipCatalogSave((v) => !v),
                  }
                : null
            }
            catalogCategoryField={
              presetCategory && !presetCategory.categoryId
                ? {
                    value: catalogCategoryName,
                    onChange: setCatalogCategoryName,
                    categories: categorySuggestionNames,
                  }
                : null
            }
            errorMessage={
              isCatalogPickerVisible
                ? null
                : error || (presetCategory ? catalogError : null)
            }
          />
          {isUpdating && isReassigningCategory && (
            <MoveItemCategoryForm
              itemText={editingItem.listItemText}
              categories={categorySuggestionNames}
              currentCategory={
                categories.find((c) => c.id === editingItem.categoryId)?.name
              }
              catalogError={catalogError}
              onSave={(categoryName) =>
                handleReassignItemCategory(
                  editingItem.id,
                  editingItem.listItemText,
                  categoryName,
                ).then((success) => {
                  if (success) setIsReassigningCategory(false);
                  return success;
                })
              }
              onCancel={() => setIsReassigningCategory(false)}
            />
          )}
          {isUpdating && isMovingToList && (
            <MoveOrCopyItemToListForm
              itemText={editingItem.listItemText}
              lists={otherLists}
              currentUserId={user.uid}
              ownerNicknames={otherListsOwnerNicknames}
              canMove={canEditEditingItem}
              onCopy={(targetListId) =>
                handleCopyItemToList(editingItem.id, targetListId)
              }
              onMove={(targetListId) =>
                handleMoveItemToList(editingItem.id, targetListId)
              }
              onCancel={() => setIsMovingToList(false)}
              onDone={cancelListItemEditingHandler}
            />
          )}
        </Modal>
      )}

      {isCounter ? (
        <ListOfCounters
          listName={list.listName}
          items={itemsListId === list.id ? items : null}
          loading={loadingItems}
          onAdd={counterAddHandler}
          onIncrement={(id, dateKey) =>
            runCounterAction(() => adjustItemCount(id, dateKey, 1))
          }
          onDecrement={(id, dateKey) =>
            runCounterAction(() => adjustItemCount(id, dateKey, -1))
          }
          onReset={(id, dateKey) =>
            runCounterAction(() => resetItemCount(id, dateKey))
          }
          onResetAll={(ids, dateKey) =>
            runCounterAction(() => resetAllItemCounts(ids, dateKey))
          }
          onDelete={(id) => runCounterAction(() => deleteItem(id))}
          onEdit={counterEditHandler}
          categories={categories}
          categoryNames={categorySuggestionNames}
          sync={itemsSync}
        />
      ) : (
        <ListOfItems
          currentListName={list.listName}
          searchQuery={listSearchQuery}
          listItems={items}
          categories={categories}
          currentUserId={user.uid}
          isListOwner={isCurrentListOwner}
          isSharedList={list.members.length > 1}
          listNotesEnabled={list.notesEnabled}
          loadingListItems={loadingItems}
          clicked={listItemClickHandler}
          markdone={listItemMarkDoneClickHandler}
          onDelete={listItemDeleteClickHandler}
          isDeleteModalVisible={!!deletingItemId}
          listItemDeletingKey={deletingItemId}
          confirmDelete={listItemDeleteConfirmedHandler}
          cancelDelete={listItemDeleteCanceledHandler}
          onCreateButtonClick={() => {
            setIsCreatingListItem(true);
            setDeletingItemId(null);
            setLocalError(null);
            setPresetCategory(null);
          }}
          isCreateListItemButtonHidden={
            isCreatingListItem || isUpdating || !!deletingItemId
          }
          isListModalVisible={isListModalVisible}
          onOpenCatalogPicker={handleOpenCatalogPicker}
          onAddItemToCategory={handleAddItemToCategoryClick}
          onOpenNotes={openNotes}
          onClearDone={clearDoneClickHandler}
          isClearDoneModalVisible={!!clearingDoneIds}
          clearDoneCount={clearingDoneIds?.length}
          clearDoneUncataloguedNames={
            clearingDoneIds
              ? clearingDoneIds
                  .map((id) => items[id])
                  .filter((item) => item && !isCataloguedInCategory(item))
                  .map((item) => item.listItemText)
              : []
          }
          confirmClearDone={confirmClearDoneHandler}
          cancelClearDone={cancelClearDoneHandler}
        />
      )}

      {isSharing && (
        <ShareListModal
          listId={list.id}
          listData={list}
          ownerId={list.ownerId}
          onShare={handleShare}
          onRemoveShare={handleRemoveShare}
          onClose={() => setIsSharing(false)}
        />
      )}

      {isSendingList && (
        <SendListModal
          listName={list.listName}
          onSend={handleSendList}
          onClose={() => setIsSendingList(false)}
        />
      )}

      {isCatalogPickerVisible && (
        <CatalogPickerModal
          visible
          catalogItems={catalogItems}
          categories={categories}
          currentUserId={user.uid}
          onPick={handlePickCatalogItemFromPicker}
          onClose={handleCloseCatalogPicker}
          onManage={handleOpenCatalogManage}
          errorMessage={error}
        />
      )}

      {isCatalogManageVisible && (
        <CatalogManageModal
          visible
          catalogItems={catalogItems}
          categories={categories}
          currentUserId={user.uid}
          canManageCatalogItem={canManageCatalogItem}
          canManageCategory={canManageCategory}
          canDeleteCategory={canDeleteCategory}
          isAdmin={isAdmin}
          catalogError={catalogError}
          onUpdate={updateCatalogItemInContext}
          onDelete={deleteCatalogItemInContext}
          onCreateCategory={createCategory}
          onRenameCategory={renameCategory}
          onDeleteCategory={deleteCategory}
          onAddItemToCategory={addItemToCategory}
          onMoveItemToCategory={moveCatalogItemToCategory}
          resolveOwnCategoryId={resolveOwnCategoryId}
          onClose={handleCloseCatalogManage}
        />
      )}

      {openNotesItemId && (
        <NotesModal
          itemText={items?.[openNotesItemId]?.listItemText ?? ""}
          notes={notes}
          loadingNotes={loadingNotes}
          currentUserId={user.uid}
          isListOwner={isCurrentListOwner}
          listNotesEnabled={list.notesEnabled}
          itemNotesEnabled={items?.[openNotesItemId]?.notesEnabled}
          onAddNote={addNote}
          onDeleteNote={removeNote}
          onMarkUnread={markNotesUnreadAndClose}
          onSetItemNotesEnabled={(enabled) =>
            setItemNotesEnabled(openNotesItemId, enabled)
          }
          onClose={closeNotes}
        />
      )}
    </div>
  );
}

export default ListDetailsPage;
