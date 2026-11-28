import { useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import { useLists } from "../contexts/ListsContext";
import { useAuth } from "../contexts/AuthContext";
import { useCatalog } from "../contexts/CatalogContext";
import ListOfLists from "../components/lists/ListOfLists";
import ListModal from "../components/modals/ListModal";
import IncomingListSends from "../components/lists/IncomingListSends";
import IncomingListInvites from "../components/lists/IncomingListInvites";
import { isNameTooShort } from "../utils/listValidation";
import { toUserMessage } from "../utils/errorMessage";
import { hasSlugCollision, slugify } from "../utils/slug";
import { LIST_TYPE_SHOPPING } from "../utils/listType";

const ErrorText = styled.p`
  font-size: 0.85rem;
  font-weight: 600;
  color: ${(props) => props.theme.colors.danger};
  padding: 8px 12px 0;
  margin: 0;
`;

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
  const { user } = useAuth();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const {
    lists,
    loadingLists,
    createList,
    listsError,
    clearListsError,
    unreadNoteItems,
    incomingListSends,
    acceptListSend,
    declineListSend,
    incomingListInvites,
    acceptListInvite,
    declineListInvite,
  } = useLists();
  const {
    resolveOwnCategoryId,
    isInCatalog,
    addItemToCategory,
    catalogError,
    clearCatalogError,
  } = useCatalog();

  const [newListName, setNewListName] = useState("");
  const [newListType, setNewListType] = useState(LIST_TYPE_SHOPPING);
  const [isListModalVisible, setIsListModalVisible] = useState(false);
  const [localError, setLocalError] = useState(null);
  const [respondingSendId, setRespondingSendId] = useState(null);
  const [respondingInviteId, setRespondingInviteId] = useState(null);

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

  const listClickHandler = (listId, listData) => {
    navigate(
      `/list-editor/${listData.ownerId}/${listData.listSlug || slugify(listData.listName)}`,
    );
  };

  const listCreateClickHandler = () => {
    setNewListName("");
    setNewListType(LIST_TYPE_SHOPPING);
    setLocalError(null);
    clearListsError();
    clearCatalogError();
    setIsListModalVisible(true);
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
    const slug = slugify(newListName);
    if (hasSlugCollision(lists, user.uid, slug)) {
      setLocalError(t("list.slugDuplicate"));
      return;
    }
    await createList(newListName, slug, newListType);
    setNewListName("");
    setNewListType(LIST_TYPE_SHOPPING);
    setIsListModalVisible(false);
    setLocalError(null);
  };

  const listModalCancelHandler = () => {
    setNewListName("");
    setNewListType(LIST_TYPE_SHOPPING);
    setIsListModalVisible(false);
    setLocalError(null);
    clearListsError();
    clearCatalogError();
  };

  const declineSendHandler = async (sendId) => {
    setRespondingSendId(sendId);
    setLocalError(null);
    clearListsError();
    clearCatalogError();
    try {
      await declineListSend(sendId);
    } catch (err) {
      setLocalError(toUserMessage(err, t));
    } finally {
      setRespondingSendId(null);
    }
  };

  const acceptSendHandler = async (send) => {
    setRespondingSendId(send.id);
    setLocalError(null);
    clearListsError();
    clearCatalogError();
    try {
      const resolvedCategoryIds = new Map();
      const addedToCatalog = new Set();
      const resolvedItems = [];

      for (let i = 0; i < send.items.length; i += 1) {
        const item = send.items[i];
        let categoryId = null;
        if (item.categoryName) {
          if (resolvedCategoryIds.has(item.categoryName)) {
            categoryId = resolvedCategoryIds.get(item.categoryName);
          } else {
            // Sequential on purpose: resolveOwnCategoryId reads/creates
            // against Firestore, and this loop's local resolvedCategoryIds
            // cache only stays correct if each name is resolved before the
            // next lookup runs. React's `categories` state won't reflect a
            // just-created category until the next snapshot round-trip, so
            // parallel calls for the same name would each miss it and
            // create duplicate categories.
            categoryId = await resolveOwnCategoryId(item.categoryName);
            resolvedCategoryIds.set(item.categoryName, categoryId);
          }
          const catalogKey = item.text.trim().toLowerCase();
          if (!isInCatalog(item.text) && !addedToCatalog.has(catalogKey)) {
            await addItemToCategory(categoryId, item.text);
            addedToCatalog.add(catalogKey);
          }
        }
        resolvedItems.push({ text: item.text, categoryId });
      }

      const baseSlug = slugify(send.listName);
      let slug = baseSlug;
      let suffix = 2;
      while (hasSlugCollision(lists, user.uid, slug)) {
        slug = `${baseSlug}-${suffix}`;
        suffix += 1;
      }

      await acceptListSend(send.id, resolvedItems, send.listName, slug);
    } catch (err) {
      setLocalError(toUserMessage(err, t));
    } finally {
      setRespondingSendId(null);
    }
  };

  const acceptInviteHandler = async (invite) => {
    setRespondingInviteId(invite.id);
    setLocalError(null);
    clearListsError();
    try {
      await acceptListInvite(invite);
    } catch (err) {
      setLocalError(toUserMessage(err, t));
    } finally {
      setRespondingInviteId(null);
    }
  };

  const declineInviteHandler = async (inviteId) => {
    setRespondingInviteId(inviteId);
    setLocalError(null);
    clearListsError();
    try {
      await declineListInvite(inviteId);
    } catch (err) {
      setLocalError(toUserMessage(err, t));
    } finally {
      setRespondingInviteId(null);
    }
  };

  const error = listsError || localError || catalogError;
  const unreadListIds = new Set(unreadNoteItems.map((entry) => entry.listId));

  return (
    <div>
      {error && (
        <ErrorText>{t("common.errorPrefix", { message: error })}</ErrorText>
      )}

      <ListModal
        isListModalVisible={isListModalVisible}
        listModalAction="createList"
        onListModalCancel={listModalCancelHandler}
        listModalInputChangeHandler={(e) => setNewListName(e.target.value)}
        listNameModalInputValue={newListName}
        listType={newListType}
        onListTypeChange={setNewListType}
        onListSubmit={listCreateSubmitHandler}
      />

      <IncomingListInvites
        invites={incomingListInvites}
        respondingId={respondingInviteId}
        onAccept={acceptInviteHandler}
        onDecline={declineInviteHandler}
      />

      <IncomingListSends
        sends={incomingListSends}
        respondingId={respondingSendId}
        onAccept={acceptSendHandler}
        onDecline={declineSendHandler}
      />

      <ListOfLists
        lists={lists}
        clicked={listClickHandler}
        loadingLists={loadingLists}
        onCreateList={listCreateClickHandler}
        unreadListIds={unreadListIds}
      />
    </div>
  );
}

export default ListEditorPage;
