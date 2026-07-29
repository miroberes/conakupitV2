import React from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import ListItem from "./ListItem";
import IconButtonRow from "../ui/IconButtonRow";
import IconButton from "../ui/IconButton";
import doneIcon from "../../assets/done.png";
import deleteIcon from "../../assets/delete.png";

const StyledListRow = styled.div`
  border-bottom: 1px solid ${(props) => props.theme.thinGray};
  display: flex;
  justify-content: space-between;
  box-sizing: border-box;
`;

function ListRow({ clicked, content, done, markdone, onDelete, itemKey }) {
  const { t } = useTranslation();
  return (
    <StyledListRow>
      <ListItem content={content} done={done} clicked={clicked} />
      {itemKey ? (
        <IconButtonRow>
          <IconButton
            icon={doneIcon}
            altName={t("item.markDone")}
            clicked={() => markdone(itemKey)}
          />
          <IconButton
            icon={deleteIcon}
            altName={t("item.delete")}
            clicked={() => onDelete(itemKey)}
          />
        </IconButtonRow>
      ) : null}
    </StyledListRow>
  );
}

export default ListRow;
