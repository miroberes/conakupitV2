import React, { useState } from "react";
import { NavLink } from "react-router-dom";
import styled from "styled-components";
import { useLists } from "../contexts/ListsContext";
import { useAuth } from "../contexts/AuthContext";
import ListOfLists from "../components/lists/ListOfLists";
import ListOfItems from "../components/lists/ListOfItems";
import ListModal from "../components/modals/ListModal";
import ListEditorModal from "../components/modals/ListEditorModal";
import ListEditorForm from "../components/ListEditorForm/ListEditorForm";
import ShareListModal from "../components/modals/ShareListModal";

const ErrorText = styled.p`
  font-weight: bold;
  color: ${(props) => props.theme.error};
`;

const LoginMessage = styled.div`
  a {
    text-decoration: none;
    box-sizing: border-box;
    color: ${(props) => props.theme.mainGray};
  }
  a:hover,
  a.active {
    color: ${(props) => props.theme.mainDark};
  }
`;

function ListEditorPage() {
  const { user } = useAuth();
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
    createItem,
    updateItem,
    deleteItem,
    shareList,
    removeShare,
    clearListsError,
  } = useLists();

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

  if (!user) {
    return (
      <LoginMessage>
        <br />
        Pre prístup k zoznamom
        <br />
        <br />
        <NavLink to="/login">{`>> Prihlásenie << `}</NavLink>
      </LoginMessage>
    );
  }

  // ---- Item handlers ----

  const listItemFormSubmitHandler = async (event) => {
    event.preventDefault();
    setLocalError(null);

    if (editingItem) {
      if (!editingItem.listItemText.trim()) {
        setLocalError("Položka zoznamu neobsahuje žiadny text");
        return;
      }
      await updateItem(editingItem.id, {
        listItemText: editingItem.listItemText,
      });
      setEditingItem(null);
      setIsCreatingListItem(false);
    } else {
      if (!listItemText.trim()) {
        setLocalError("Položka zoznamu neobsahuje žiadny text");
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
  };

  const listItemMarkDoneClickHandler = async (id) => {
    const item = items[id];
    await updateItem(id, { listItemDone: !item.listItemDone });
    setListModalMode(null);
    setDeletingItemId(null);
    setIsCreatingListItem(false);
    setLocalError(null);
  };

  const listItemDeleteClickHandler = (id) => {
    setDeletingItemId(id);
    setIsCreatingListItem(false);
    setListModalMode(null);
    setDeletingListId(null);
    clearListsError();
  };

  const listItemDeleteConfirmedHandler = async () => {
    await deleteItem(deletingItemId);
    setDeletingItemId(null);
  };

  const listItemDeleteCanceledHandler = () => setDeletingItemId(null);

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
      setLocalError("Zoznam musí mať názov");
      return;
    }
    if (lists && Object.values(lists).some((l) => l.listName === newListName)) {
      setLocalError(`Zoznam s názvom ${newListName} už existuje`);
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
      setLocalError("Zoznam musí mať názov");
      return;
    }
    if (lists && Object.values(lists).some((l) => l.listName === newListName)) {
      setLocalError(`Zoznam s názvom ${newListName} už existuje`);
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
    setDeletingListId(list[0]);
    setNewListName("");
    setLocalError(null);
    setIsCreatingListItem(false);
    setEditingItem(null);
    setListModalMode(null);
    setDeletingItemId(null);
    clearListsError();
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
  const submitButtonCaption = isUpdating ? "Upraviť" : "Pridať";
  const isListModalVisible = !!listModalMode;

  return (
    <div>
      {error && <ErrorText>Chyba: {error}</ErrorText>}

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
              <ListEditorModal>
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
                />
              </ListEditorModal>
            )}
            <ListOfItems
              currentListName={currentListName}
              listItems={items}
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
              }}
              isCreateListItemButtonHidden={
                isCreatingListItem || isUpdating || !!deletingItemId
              }
              isListModalVisible={isListModalVisible}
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
    </div>
  );
}

export default ListEditorPage;
