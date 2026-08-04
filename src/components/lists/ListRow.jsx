import React, { useState } from "react";
import styled from "styled-components";
import { Trans, useTranslation } from "react-i18next";
import ListItem from "./ListItem";
import IconButton from "../ui/IconButton";
import Checkbox from "../ui/Checkbox";
import Button from "../ui/Button";
import CategoryNameField from "../modals/CategoryNameField";
import {
  DeleteIcon,
  DiscussionIcon,
  HistoryIcon,
  MoveToCategoryIcon,
} from "../ui/icons";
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

const ReassignForm = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
`;

const ReassignButtonRow = styled.div`
  display: flex;
  justify-content: flex-end;
  gap: 8px;
`;

const ReassignError = styled.p`
  font-size: 0.85rem;
  font-weight: 600;
  color: ${(props) => props.theme.colors.danger};
  margin: 0;
`;

const ReassignPrompt = styled.p`
  font-size: 0.9rem;
  color: ${(props) => props.theme.colors.text};
  margin: 0;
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
  canReassignCategory,
  categoryNames,
  onReassignCategory,
  onOpenNotes,
}) {
  const { t, i18n } = useTranslation();
  const [reassigning, setReassigning] = useState(false);
  const [categoryName, setCategoryName] = useState("");
  const [error, setError] = useState(null);
  const [showHistory, setShowHistory] = useState(false);

  const startReassign = () => {
    setCategoryName("");
    setError(null);
    setReassigning(true);
  };

  const cancelReassign = () => {
    setReassigning(false);
    setError(null);
  };

  const saveReassign = async () => {
    const trimmed = categoryName.trim();
    if (trimmed.length < 3) {
      setError(t("catalog.categoryTooShort"));
      return;
    }
    const success = await onReassignCategory(trimmed);
    if (success) cancelReassign();
  };

  if (reassigning) {
    return (
      <StyledListRowContainer>
        <StyledListRow>
          <ReassignForm>
            <ReassignPrompt>
              <Trans
                i18nKey="catalog.moveModalPrompt"
                values={{ itemText: content }}
              >
                Presunúť <strong>{{ itemText: content }}</strong> do kategórie:
              </Trans>
            </ReassignPrompt>
            <CategoryNameField
              value={categoryName}
              onChange={setCategoryName}
              categories={categoryNames}
              placeholder={t("catalog.categoryPlaceholder")}
            />
            {error && <ReassignError>{error}</ReassignError>}
            <ReassignButtonRow>
              <Button visible btnType="ghost" clicked={cancelReassign}>
                {t("common.cancel")}
              </Button>
              <Button visible clicked={saveReassign}>
                {t("catalog.save")}
              </Button>
            </ReassignButtonRow>
          </ReassignForm>
        </StyledListRow>
      </StyledListRowContainer>
    );
  }

  const historyEntries = [
    ...doneBy.map((entry) => ({ ...entry, action: "done" })),
    ...undoneBy.map((entry) => ({ ...entry, action: "undone" })),
  ].sort((a, b) => b.at - a.at);

  const showHistoryToggle = isSharedList && historyEntries.length > 0;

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
        <ListItem
          content={content}
          done={done}
          clicked={canEditOrDelete ? clicked : undefined}
        />
        {itemKey ? (
          <div className="row-actions">
            {canReassignCategory && (
              <IconButton
                icon={MoveToCategoryIcon}
                altName={t("catalog.moveItem")}
                clicked={startReassign}
              />
            )}
            {showHistoryToggle && (
              <IconButton
                icon={HistoryIcon}
                altName={t("item.historyToggle")}
                clicked={() => setShowHistory((prev) => !prev)}
              />
            )}
            <IconButton
              icon={DiscussionIcon}
              altName={t("item.discussionToggle")}
              clicked={onOpenNotes}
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
                  email: entry.email.split("@")[0],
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
