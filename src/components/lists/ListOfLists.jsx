import React from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import { useAuth } from "../../contexts/AuthContext";
import Spinner from "../ui/Spinner";
import Button from "../ui/Button";
import DeleteModal from "../modals/DeleteModal";
import IconButton from "../ui/IconButton";
import IconButtonRow from "../ui/IconButtonRow";
import updateListItemIcon from "../../assets/updateListItemIcon.png";
import addListButtonIcon from "../../assets/addListButtonIcon.png";
import deleteIcon from "../../assets/delete.png";
import shareIcon from "../../assets/shareIcon.svg";

const ListOfListsTitle = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px;
`;

const ListOfListsCard = styled.div`
  background-color: ${(props) => props.theme.lightGray};
  margin: 10px auto;
  padding: 0 10px;
  text-align: left;
`;

const ListOfListsRow = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  cursor: pointer;
  border-top: 3px solid ${(props) => props.theme.mainWhite};
`;

const ListOfListsName = styled.div`
  color: ${(props) => props.theme.mainGray};
  width: 80%;
  padding: 10px 0 10px 10px;
  min-height: 20px;
  &:hover {
    font-weight: bold;
  }
`;

const CurrentListName = styled(ListOfListsName)`
  color: ${(props) => props.theme.mainDark};
  font-weight: bold;
`;

const OwnerTag = styled.span`
  font-size: 0.8em;
  color: ${(props) => props.theme.thinGray};
  margin-left: 4px;
`;

function ListOfLists({
  lists,
  currentListName,
  clicked,
  loadingLists,
  onDelete,
  isDeleteListModalVisible,
  isListModalVisible,
  onCreateList,
  onUpdateList,
  onShare,
  confirmDelete,
  cancelDelete,
  listContent,
}) {
  const { user } = useAuth();
  const { t } = useTranslation();

  if (loadingLists) return <Spinner />;

  if (lists && Object.keys(lists).length !== 0) {
    const sortedEntries = Object.entries(lists).sort(([, a], [, b]) =>
      a.listName.localeCompare(b.listName, "sk", {
        numeric: true,
        sensitivity: "accent",
      }),
    );

    return (
      <>
        <DeleteModal
          visible={isDeleteListModalVisible}
          confirm={confirmDelete}
          cancel={cancelDelete}
          listDeleting={currentListName}
        />
        <ListOfListsCard>
          <ListOfListsTitle>
            {t("list.myLists")}
            <IconButton
              clicked={onCreateList}
              icon={addListButtonIcon}
              altName={t("list.createNew")}
            />
          </ListOfListsTitle>
          {sortedEntries.map(([listId, listData]) => {
            const isCurrentList = currentListName === listData.listName;
            const handleClick = () =>
              clicked([listId, listData], listId, listData.listName);

            return (
              <React.Fragment key={listId}>
                <ListOfListsRow>
                  {isCurrentList ? (
                    <>
                      <CurrentListName onClick={handleClick}>
                        {listData.listName}
                        {listData.ownerId !== user?.uid &&
                          listData.ownerEmail && (
                            <OwnerTag>
                              ({listData.ownerEmail.split("@")[0]})
                            </OwnerTag>
                          )}
                      </CurrentListName>
                      <IconButtonRow>
                        <IconButton
                          icon={updateListItemIcon}
                          altName={t("list.renameTitle")}
                          clicked={() => onUpdateList(listId)}
                        />
                        {listData.ownerId === user?.uid && (
                          <IconButton
                            icon={shareIcon}
                            altName={t("list.share")}
                            clicked={() => onShare(listId)}
                          />
                        )}
                        {listData.ownerId === user?.uid && (
                          <IconButton
                            icon={deleteIcon}
                            altName={t("list.delete")}
                            clicked={() => onDelete([listId, listData])}
                          />
                        )}
                      </IconButtonRow>
                    </>
                  ) : (
                    <ListOfListsName onClick={handleClick}>
                      {listData.listName}
                      {listData.ownerId !== user?.uid &&
                        listData.ownerEmail && (
                          <OwnerTag>
                            ({listData.ownerEmail.split("@")[0]})
                          </OwnerTag>
                        )}
                    </ListOfListsName>
                  )}
                </ListOfListsRow>
                {isCurrentList && (
                  <div style={{ background: "white" }}>{listContent}</div>
                )}
              </React.Fragment>
            );
          })}
        </ListOfListsCard>
      </>
    );
  }

  if (isListModalVisible || loadingLists) return null;

  return (
    <div>
      <br />
      {t("list.noLists")}
      <br />
      <Button visible clicked={onCreateList}>
        {t("list.createNew")}
      </Button>
    </div>
  );
}

export default ListOfLists;
