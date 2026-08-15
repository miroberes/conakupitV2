import { useState } from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import ListItem from "./ListItem";
import IconButton from "../ui/IconButton";
import Checkbox from "../ui/Checkbox";
import { DeleteIcon, DiscussionIcon, HistoryIcon } from "../ui/icons";
import formatRelativeTime from "../../utils/formatRelativeTime";

const StyledListRowContainer = styled.div`
  border-bottom: 1px solid ${(props) => props.theme.colors.border};
`;

const StyledListRow = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 12px;
  box-sizing: border-box;

  .row-actions {
    opacity: 0.5;
  }

  &:hover .row-actions,
  &:focus-within .row-actions {
    opacity: 1;
  }

  @media (hover: none) {
    .row-actions {
      opacity: 1;
    }
  }
`;

const ItemTextArea = styled.div`
  flex: 1;
  min-width: 0;
  align-self: stretch;
  display: flex;
  align-items: center;
  cursor: ${(props) => (props.$clickable ? "pointer" : "default")};
`;

const HistoryPanel = styled.ul`
  margin: 0;
  padding: 0 12px 10px 42px;
  list-style: none;
`;

const HistoryEntry = styled.li`
  font-size: 0.8rem;
  color: ${(props) => props.theme.colors.textMuted};
`;

function ListRow({
  clicked,
  content,
  done,
  markdone,
  onDelete,
  itemKey,
  canEditOrDelete = true,
  doneBy = [],
  undoneBy = [],
  isSharedList = false,
  hasUnreadNotes = false,
  notesDisabled = false,
  discussionTooltip,
  onOpenNotes,
}) {
  const { t, i18n } = useTranslation();
  const [showHistory, setShowHistory] = useState(false);

  const historyEntries = [
    ...doneBy.map((entry) => ({ ...entry, action: "done" })),
    ...undoneBy.map((entry) => ({ ...entry, action: "undone" })),
  ].sort((a, b) => b.at - a.at);

  const showHistoryToggle = isSharedList && historyEntries.length > 0;
  const isRowClickable = !!itemKey && canEditOrDelete;

  return (
    <StyledListRowContainer>
      <StyledListRow>
        {itemKey && (
          <Checkbox
            checked={!!done}
            onChange={() => markdone(itemKey)}
            label={t("item.markDone")}
          />
        )}
        <ItemTextArea
          $clickable={isRowClickable}
          onClick={isRowClickable ? clicked : undefined}
        >
          <ListItem content={content} done={done} />
        </ItemTextArea>
        {itemKey ? (
          <div className="row-actions">
            {showHistoryToggle && (
              <IconButton
                icon={HistoryIcon}
                altName={t("item.historyToggle")}
                clicked={() => setShowHistory((prev) => !prev)}
              />
            )}
            <IconButton
              icon={DiscussionIcon}
              altName={discussionTooltip || t("item.discussionToggle")}
              clicked={onOpenNotes}
              badge={hasUnreadNotes}
              notesDisabled={notesDisabled}
            />
            {canEditOrDelete && (
              <IconButton
                icon={DeleteIcon}
                altName={t("item.delete")}
                clicked={() => onDelete(itemKey)}
              />
            )}
          </div>
        ) : null}
      </StyledListRow>
      {showHistory && showHistoryToggle && (
        <HistoryPanel>
          {historyEntries.map((entry) => (
            <HistoryEntry key={`${entry.action}-${entry.at}-${entry.uid}`}>
              {t(
                entry.action === "done"
                  ? "item.historyDone"
                  : "item.historyUndone",
                {
                  name:
                    entry.nickname ?? entry.email?.split("@")[0] ?? entry.uid,
                  time: formatRelativeTime(entry.at, i18n.language),
                },
              )}
            </HistoryEntry>
          ))}
        </HistoryPanel>
      )}
    </StyledListRowContainer>
  );
}

export default ListRow;
