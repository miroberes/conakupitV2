import { useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import { useLists } from "../contexts/ListsContext";
import { useAuth } from "../contexts/AuthContext";
import ListOfLists from "../components/lists/ListOfLists";
import ListModal from "../components/modals/ListModal";
import { isNameTooShort } from "../utils/listValidation";
import { hasSlugCollision, slugify } from "../utils/slug";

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
  } = useLists();

  const [newListName, setNewListName] = useState("");
  const [isListModalVisible, setIsListModalVisible] = useState(false);
  const [localError, setLocalError] = useState(null);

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
    setLocalError(null);
    clearListsError();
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
    await createList(newListName, slug);
    setNewListName("");
    setIsListModalVisible(false);
    setLocalError(null);
  };

  const listModalCancelHandler = () => {
    setNewListName("");
    setIsListModalVisible(false);
    setLocalError(null);
    clearListsError();
  };

  const error = listsError || localError;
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
        onListSubmit={listCreateSubmitHandler}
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
