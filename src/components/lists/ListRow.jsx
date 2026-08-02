import React, { useState } from "react";
import styled from "styled-components";
import { Trans, useTranslation } from "react-i18next";
import ListItem from "./ListItem";
import IconButton from "../ui/IconButton";
import Checkbox from "../ui/Checkbox";
import Button from "../ui/Button";
import CategoryNameField from "../modals/CategoryNameField";
import { DeleteIcon, MoveToCategoryIcon } from "../ui/icons";

const StyledListRow = styled.div`
  border-bottom: 1px solid ${(props) => props.theme.colors.border};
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

function ListRow({
  clicked,
  content,
  done,
  markdone,
  onDelete,
  itemKey,
  canReassignCategory,
  categoryNames,
  onReassignCategory,
}) {
  const { t } = useTranslation();
  const [reassigning, setReassigning] = useState(false);
  const [categoryName, setCategoryName] = useState("");
  const [error, setError] = useState(null);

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
      <StyledListRow>
        <ReassignForm>
          <ReassignPrompt>
            <Trans i18nKey="catalog.moveModalPrompt" values={{ itemText: content }}>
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
    );
  }

  return (
    <StyledListRow>
      {itemKey && (
        <Checkbox
          checked={!!done}
          onChange={() => markdone(itemKey)}
          label={t("item.markDone")}
        />
      )}
      <ListItem content={content} done={done} clicked={clicked} />
      {itemKey ? (
        <div className="row-actions">
          {canReassignCategory && (
            <IconButton
              icon={MoveToCategoryIcon}
              altName={t("catalog.moveItem")}
              clicked={startReassign}
            />
          )}
          <IconButton
            icon={DeleteIcon}
            altName={t("item.delete")}
            clicked={() => onDelete(itemKey)}
          />
        </div>
      ) : null}
    </StyledListRow>
  );
}

export default ListRow;
