import React from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import ListItem from "./ListItem";
import IconButton from "../ui/IconButton";
import Checkbox from "../ui/Checkbox";
import { DeleteIcon } from "../ui/icons";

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

function ListRow({ clicked, content, done, markdone, onDelete, itemKey }) {
  const { t } = useTranslation();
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
