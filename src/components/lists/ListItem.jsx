import React from "react";
import styled from "styled-components";

const StyledListItem = styled.span`
  flex: 1;
  min-width: 0;
  font-size: 0.9rem;
  cursor: pointer;
  text-decoration: ${(props) => (props.$done ? "line-through" : "none")};
  color: ${(props) =>
    props.$done ? props.theme.colors.textMuted : props.theme.colors.text};
`;

function ListItem({ done, clicked, content }) {
  return (
    <StyledListItem $done={done} onClick={clicked}>
      {content}
    </StyledListItem>
  );
}

export default ListItem;
