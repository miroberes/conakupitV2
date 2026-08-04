import React from "react";
import styled from "styled-components";

const StyledListItem = styled.span`
  flex: 1;
  min-width: 0;
  overflow-wrap: break-word;
  word-break: break-word;
  font-size: 0.9rem;
  cursor: ${(props) => (props.$clickable ? "pointer" : "default")};
  text-decoration: ${(props) => (props.$done ? "line-through" : "none")};
  color: ${(props) =>
    props.$done ? props.theme.colors.textMuted : props.theme.colors.text};
`;

function ListItem({ done, clicked, content }) {
  return (
    <StyledListItem $done={done} $clickable={!!clicked} onClick={clicked}>
      {content}
    </StyledListItem>
  );
}

export default ListItem;
