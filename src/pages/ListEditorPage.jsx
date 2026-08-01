import React, { useState } from "react";
import { NavLink } from "react-router-dom";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import { useLists } from "../contexts/ListsContext";
import { useAuth } from "../contexts/AuthContext";
import { useCatalog } from "../contexts/CatalogContext";
import ListOfLists from "../components/lists/ListOfLists";
import ListOfItems from "../components/lists/ListOfItems";
import ListModal from "../components/modals/ListModal";
import ListEditorForm from "../components/ListEditorForm/ListEditorForm";
import ShareListModal from "../components/modals/ShareListModal";
import SaveToCatalogModal from "../components/modals/SaveToCatalogModal";
import CatalogPickerModal from "../components/modals/CatalogPickerModal";
import CatalogManageModal from "../components/modals/CatalogManageModal";

const ErrorText = styled.p`
  font-size: 0.85rem;
  font-weight: 600;
  color: ${(props) => props.theme.colors.danger};
  padding: 8px 12px 0;
  margin: 0;
`;

export function isDuplicateListItem(items, text) {
  if (!items) return false;
  const normalized = text.trim().toLowerCase();
  return Object.values(items).some(
    (item) => item.listItemText.trim().toLowerCase() === normalized,
  );
}

export function isNameTooShort(text) {
  return text.trim().length < 3;
}

const LoginMessage = styled.div`
  padding: 40px 20px;
  text-align: center;
  color: ${(props) => props.theme.colors.textMuted};

  a {
    text-decoration: none;
    font-weight: 600;
    color: ${(props) => props.theme.colors.ink};
  }
  a:hover {
    color: ${(props) => props.theme.colors.inkHover};
  }
`;

function ListEditorPage() {
  const { user, canEditCatalog, isAdmin } = useAuth();
  const { t } = useTranslation();
  const {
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
    canDeleteList,
    createItem,
    updateItem,
    deleteItem,
    shareList,
    removeShare,
    clearListsError,
  } = useLists();
  const {
    catalogItems,
    categories,
    isInCatalog,
    saveToCatalog,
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

  // UI-only state
  const [listItemText, setListItemText] = useState("");
  const [isCreatingListItem, setIsCreatingListItem] = useState(false);
  const [editingItem, setEditingItem] = useState(null); // { id, listItemText, listItemDone }
  const [deletingItemId, setDeletingItemId] = useState(null);

  const [newListName, setNewListName] = useState("");
  const [listModalMode, setListModalMode] = useState(null); // null | 'createList' | 'updateList'
  const [editingListId, setEditingListId] = useState(null);
  const [deletingListId, setDeletingListId] = useState(null);
  const [sharingListId, setSharingListId] = useState(null);
  const [localError, setLocalError] = useState(null);
  const [savingCatalogItemText, setSavingCatalogItemText] = useState(null);
  const [isCatalogPickerVisible, setIsCatalogPickerVisible] = useState(false);
  const [isCatalogManageVisible, setIsCatalogManageVisible] = useState(false);

  if (!user) {
    return (
      <LoginMessage>
        <br />
        {t("auth.accessPrompt")}
        <br />
        <br />
        <NavLink to="/login">{`>> ${t("auth.login")} << `}</NavLink>
      </LoginMessage>
    );
  }

  // ---- Item handlers ----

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
      if (isNameTooShort(listItemText)) {
        setLocalError(t("item.textTooShort"));
        return;
      }
      if (isDuplicateListItem(items, listItemText)) {
        setLocalError(t("item.duplicate"));
        return;
      }
      await createItem(listItemText);
      setListItemText("");
      setIsCreatingListItem(false);
    }
  };

  const cancelListItemEditingHandler = (event) => {
    event.preventDefault();
    setIsCreatingListItem(false);
    setListItemText("");
    setEditingItem(null);
    setLocalError(null);
  };

  const listItemClickHandler = (id) => {
    setEditingItem({ ...items[id], id });
    setIsCreatingListItem(true);
    setListModalMode(null);
    setDeletingItemId(null);
    setDeletingListId(null);
    setLocalError(null);
  };

  const listItemMarkDoneClickHandler = async (id) => {
    const item = items[id];
    const markingDone = !item.listItemDone;
    await updateItem(id, { listItemDone: markingDone });
    setListModalMode(null);
    setDeletingItemId(null);
    setIsCreatingListItem(false);
    setLocalError(null);
    if (markingDone && canEditCatalog !== false && !isInCatalog(item.listItemText)) {
      setSavingCatalogItemText(item.listItemText);
    }
  };

  const listItemDeleteClickHandler = (id) => {
    setDeletingItemId(id);
    setIsCreatingListItem(false);
    setListModalMode(null);
    setDeletingListId(null);
    clearListsError();
  };

  const listItemDeleteConfirmedHandler = async () => {
    const deletedText = items[deletingItemId]?.listItemText;
    await deleteItem(deletingItemId);
    setDeletingItemId(null);
    if (deletedText && canEditCatalog !== false && !isInCatalog(deletedText)) {
      setSavingCatalogItemText(deletedText);
    }
  };

  const listItemDeleteCanceledHandler = () => setDeletingItemId(null);

  const handleSaveToCatalog = async (text, category) => {
    const success = await saveToCatalog(text, category);
    if (success) {
      setSavingCatalogItemText(null);
    }
    return success;
  };

  const handleSkipCatalogSave = () => {
    setSavingCatalogItemText(null);
    clearCatalogError();
  };

  const handleOpenCatalogPicker = () => {
    setLocalError(null);
    setIsCatalogPickerVisible(true);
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

  const handlePickCatalogItemFromPicker = async (text) => {
    if (isDuplicateListItem(items, text)) {
      setLocalError(t("item.duplicate"));
      return;
    }
    await createItem(text);
    setIsCatalogPickerVisible(false);
  };

  const handlePickCatalogItemFromAutocomplete = async (text) => {
    if (isDuplicateListItem(items, text)) {
      setLocalError(t("item.duplicate"));
      return;
    }
    await createItem(text);
    setListItemText("");
  };

  // ---- List handlers ----

  const listNameClickHandler = (list, listId, listName) => {
    if (listId === currentListId) {
      selectList(null, null);
    } else {
      selectList(listId, listName);
    }
    setNewListName("");
    setLocalError(null);
    setIsCreatingListItem(false);
    setEditingItem(null);
    setListModalMode(null);
  };

  const listCreateClickHandler = () => {
    setEditingListId(null);
    setNewListName("");
    setListModalMode("createList");
    setDeletingListId(null);
    setDeletingItemId(null);
    setIsCreatingListItem(false);
  };

  const listCreateSubmitHandler = async () => {
    if (!newListName.trim()) {
      setLocalError(t("list.nameRequired"));
      return;
    }
    if (isNameTooShort(newListName)) {
      setLocalError(t("list.nameTooShort"));
      return;
    }
    if (lists && Object.values(lists).some((l) => l.listName === newListName)) {
      setLocalError(t("list.duplicateName", { name: newListName }));
      return;
    }
    await createList(newListName);
    setNewListName("");
    setListModalMode(null);
    setLocalError(null);
  };

  const listUpdateClickHandler = (id) => {
    const listData = lists[id];
    setEditingListId(id);
    setNewListName(listData.listName);
    setListModalMode("updateList");
    setDeletingListId(null);
    setIsCreatingListItem(false);
    setDeletingItemId(null);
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
    if (lists && Object.values(lists).some((l) => l.listName === newListName)) {
      setLocalError(t("list.duplicateName", { name: newListName }));
      return;
    }
    await updateList(editingListId, newListName);
    setEditingListId(null);
    setNewListName("");
    setListModalMode(null);
    setLocalError(null);
  };

  const listModalCancelHandler = () => {
    setNewListName("");
    setEditingListId(null);
    setListModalMode(null);
    setLocalError(null);
    clearListsError();
  };

  const listDeleteClickHandler = (list) => {
    setNewListName("");
    setLocalError(null);
    setIsCreatingListItem(false);
    setEditingItem(null);
    setListModalMode(null);
    setDeletingItemId(null);
    clearListsError();
    if (canDeleteList(list[0])) {
      setDeletingListId(list[0]);
    }
  };

  const listDeleteConfirmedHandler = async () => {
    try {
      await deleteList(deletingListId);
    } catch (err) {
      setLocalError(err.message);
    }
    setDeletingListId(null);
  };

  const listDeleteCanceledHandler = () => setDeletingListId(null);

  const listShareClickHandler = (id) => setSharingListId(id);

  const handleShare = async (listId, email) => {
    try {
      await shareList(listId, email);
    } catch (err) {
      setLocalError(err.message);
    }
  };

  const handleRemoveShare = async (listId, uid) => {
    try {
      await removeShare(listId, uid);
    } catch (err) {
      setLocalError(err.message);
    }
  };

  // ---- Render ----

  const error = listsError || localError;
  const isUpdating = !!editingItem;
  const isItemFormVisible = isCreatingListItem || isUpdating;
  const submitButtonCaption = isUpdating
    ? t("item.editSubmit")
    : t("item.addSubmit");
  const isListModalVisible = !!listModalMode;
  const manageableCategoryNames = categories
    .filter((category) => canManageCategory(category))
    .map((category) => category.name);
  const isCurrentListOwner = lists?.[currentListId]?.ownerId === user.uid;

  return (
    <div>
      {error && !isCatalogPickerVisible && !isItemFormVisible && (
        <ErrorText>{t("common.errorPrefix", { message: error })}</ErrorText>
      )}

      <SaveToCatalogModal
        visible={!!savingCatalogItemText}
        itemText={savingCatalogItemText}
        categories={manageableCategoryNames}
        catalogError={catalogError}
        onSave={handleSaveToCatalog}
        onSkip={handleSkipCatalogSave}
      />

      <ListModal
        isListModalVisible={isListModalVisible}
        listModalAction={listModalMode}
        onListModalCancel={listModalCancelHandler}
        listModalInputChangeHandler={(e) => setNewListName(e.target.value)}
        listNameModalInputValue={newListName}
        onListSubmit={
          listModalMode === "createList"
            ? listCreateSubmitHandler
            : listUpdateSubmitHandler
        }
      />

      <ListOfLists
        lists={lists}
        currentListName={currentListName}
        clicked={listNameClickHandler}
        loadingLists={loadingLists}
        onCreateList={listCreateClickHandler}
        onUpdateList={listUpdateClickHandler}
        onDelete={listDeleteClickHandler}
        onShare={listShareClickHandler}
        isDeleteListModalVisible={!!deletingListId}
        confirmDelete={listDeleteConfirmedHandler}
        cancelDelete={listDeleteCanceledHandler}
        isListModalVisible={isListModalVisible}
        listContent={
          <>
            {(isCreatingListItem || isUpdating) && (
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
                submitButtonCaption={submitButtonCaption}
                onCancel={cancelListItemEditingHandler}
                catalogItems={catalogItems}
                onPickCatalogItem={handlePickCatalogItemFromAutocomplete}
                onOpenCatalogPicker={
                  isUpdating ? undefined : handleOpenCatalogPicker
                }
                errorMessage={isCatalogPickerVisible ? null : error}
              />
            )}
            <ListOfItems
              currentListName={currentListName}
              listItems={items}
              catalogItems={catalogItems}
              categories={categories}
              currentUserId={user.uid}
              canManageCatalogItem={canManageCatalogItem}
              isListOwner={isCurrentListOwner}
              manageableCategoryNames={manageableCategoryNames}
              onReassignCategory={moveCatalogItemToCategory}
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
                setListModalMode(null);
                setDeletingListId(null);
                setDeletingItemId(null);
                setLocalError(null);
              }}
              isCreateListItemButtonHidden={
                isCreatingListItem || isUpdating || !!deletingItemId
              }
              isListModalVisible={isListModalVisible}
              onOpenCatalogPicker={handleOpenCatalogPicker}
            />
          </>
        }
      />

      {sharingListId && (
        <ShareListModal
          listId={sharingListId}
          listData={lists?.[sharingListId]}
          ownerId={lists?.[sharingListId]?.ownerId}
          onShare={handleShare}
          onRemoveShare={handleRemoveShare}
          onClose={() => setSharingListId(null)}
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
          canEditCatalog={canEditCatalog}
          isAdmin={isAdmin}
          catalogError={catalogError}
          onUpdate={updateCatalogItemInContext}
          onDelete={deleteCatalogItemInContext}
          onCreateCategory={createCategory}
          onRenameCategory={renameCategory}
          onDeleteCategory={deleteCategory}
          onAddItemToCategory={addItemToCategory}
          onMoveItemToCategory={moveCatalogItemToCategory}
          onClose={handleCloseCatalogManage}
        />
      )}
    </div>
  );
}

export default ListEditorPage;
