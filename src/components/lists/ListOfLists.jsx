import styled from "styled-components";
import { useTranslation } from "react-i18next";
import { useAuth } from "../../contexts/AuthContext";
import { useUserNicknames } from "../../hooks/useUserNicknames";
import Spinner from "../ui/Spinner";
import Button from "../ui/Button";
import IconButton from "../ui/IconButton";
import { AddIcon, ChevronIcon } from "../ui/icons";
import { isCounterList } from "../../utils/listType";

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
  border-bottom: 1px solid ${(props) => props.theme.colors.border};

  &:hover {
    background: ${(props) => props.theme.colors.surfaceSunken};
  }
`;

const ListNameRow = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 1;
  min-width: 0;
`;

const ListName = styled.span`
  flex: 0 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.92rem;
  font-weight: 500;
  color: ${(props) => props.theme.colors.text};
`;

const OwnerTag = styled.span`
  font-size: 0.78rem;
  font-weight: 400;
  color: ${(props) => props.theme.colors.textMuted};
  margin-left: 4px;
`;

const Chevron = styled(ChevronIcon)`
  flex-shrink: 0;
  width: 16px;
  height: 16px;
  color: ${(props) => props.theme.colors.textMuted};
`;

const UnreadDot = styled.span`
  flex-shrink: 0;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: ${(props) => props.theme.colors.clay};
`;

const EmptyState = styled.div`
  padding: 24px 12px;
  text-align: center;
  color: ${(props) => props.theme.colors.textMuted};
  font-size: 0.9rem;
`;

function ListOfLists({
  lists,
  clicked,
  loadingLists,
  onCreateList,
  unreadListIds = new Set(),
}) {
  const { user } = useAuth();
  const { t } = useTranslation();

  const otherOwnerIds = lists
    ? [
        ...new Set(
          Object.values(lists)
            .filter((l) => l.ownerId !== user?.uid)
            .map((l) => l.ownerId),
        ),
      ]
    : [];
  const ownerNicknames = useUserNicknames(otherOwnerIds);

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
        <SectionLabel>
          {t("list.myLists")}
          <IconButton
            clicked={onCreateList}
            icon={AddIcon}
            altName={t("list.createNew")}
          />
        </SectionLabel>
        {sortedEntries.map(([listId, listData]) => {
          const isOwner = listData.ownerId === user?.uid;
          const ownerNickname = ownerNicknames[listData.ownerId];
          return (
            <ListRowStyled
              key={listId}
              onClick={() => clicked(listId, listData)}
            >
              <ListNameRow>
                <ListName>
                  {listData.listName}
                  {!isOwner && ownerNickname && (
                    <OwnerTag>({ownerNickname})</OwnerTag>
                  )}
                  {isCounterList(listData) && (
                    <OwnerTag>({t("list.typeCounterTag")})</OwnerTag>
                  )}
                </ListName>
                {unreadListIds.has(listId) && (
                  <UnreadDot data-testid="unread-dot" />
                )}
              </ListNameRow>
              <Chevron />
            </ListRowStyled>
          );
        })}
      </>
    );
  }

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
