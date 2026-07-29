import React from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import { useAuth } from "../../contexts/AuthContext";
import Spinner from "../ui/Spinner";
import Button from "../ui/Button";
import DeleteModal from "../modals/DeleteModal";
import IconButton from "../ui/IconButton";
import {
  AddIcon,
  ChevronIcon,
  DeleteIcon,
  EditIcon,
  ShareIcon,
} from "../ui/icons";

const SectionLabel = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 18px 12px 8px;
  font-size: 0.88rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: ${(props) => props.theme.colors.textMuted};
`;

const ListRowStyled = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 11px 12px;
  cursor: pointer;
  position: relative;
  border-bottom: 1px solid ${(props) => props.theme.colors.border};
  background: ${(props) =>
    props.$selected ? props.theme.colors.inkTint : "transparent"};

  &::before {
    content: "";
    position: absolute;
    left: 0;
    top: 0;
    bottom: 0;
    width: 3px;
    background: ${(props) => (props.$selected ? props.theme.colors.ink : "transparent")};
  }
`;

const ListName = styled.span`
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.92rem;
  font-weight: ${(props) => (props.$selected ? 600 : 500)};
  color: ${(props) =>
    props.$selected ? props.theme.colors.ink : props.theme.colors.text};
`;

const OwnerTag = styled.span`
  font-size: 0.78rem;
  font-weight: 400;
  color: ${(props) => props.theme.colors.textMuted};
  margin-left: 4px;
`;

const RowActions = styled.div`
  display: flex;
  gap: 4px;
  flex-shrink: 0;
`;

const Chevron = styled(ChevronIcon)`
  flex-shrink: 0;
  width: 16px;
  height: 16px;
  color: ${(props) => props.theme.colors.textMuted};
`;

const EmptyState = styled.div`
  padding: 24px 12px;
  text-align: center;
  color: ${(props) => props.theme.colors.textMuted};
  font-size: 0.9rem;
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
        <SectionLabel>
          {t("list.myLists")}
          <IconButton
            clicked={onCreateList}
            icon={AddIcon}
            altName={t("list.createNew")}
          />
        </SectionLabel>
        {sortedEntries.map(([listId, listData]) => {
          const isCurrentList = currentListName === listData.listName;
          const isOwner = listData.ownerId === user?.uid;
          const handleClick = () =>
            clicked([listId, listData], listId, listData.listName);

          return (
            <React.Fragment key={listId}>
              <ListRowStyled $selected={isCurrentList} onClick={handleClick}>
                <ListName $selected={isCurrentList}>
                  {listData.listName}
                  {!isOwner && listData.ownerEmail && (
                    <OwnerTag>({listData.ownerEmail.split("@")[0]})</OwnerTag>
                  )}
                </ListName>
                {isCurrentList ? (
                  <RowActions onClick={(e) => e.stopPropagation()}>
                    <IconButton
                      icon={EditIcon}
                      altName={t("list.renameTitle")}
                      clicked={() => onUpdateList(listId)}
                    />
                    {isOwner && (
                      <IconButton
                        icon={ShareIcon}
                        altName={t("list.share")}
                        clicked={() => onShare(listId)}
                      />
                    )}
                    {isOwner && (
                      <IconButton
                        icon={DeleteIcon}
                        altName={t("list.delete")}
                        clicked={() => onDelete([listId, listData])}
                      />
                    )}
                  </RowActions>
                ) : (
                  <Chevron />
                )}
              </ListRowStyled>
              {isCurrentList && listContent}
            </React.Fragment>
          );
        })}
      </>
    );
  }

  if (isListModalVisible || loadingLists) return null;

  return (
    <EmptyState>
      {t("list.noLists")}
      <div>
        <Button visible clicked={onCreateList}>
          {t("list.createNew")}
        </Button>
      </div>
    </EmptyState>
  );
}

export default ListOfLists;
