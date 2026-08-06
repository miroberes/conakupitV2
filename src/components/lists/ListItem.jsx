import React from "react";
import styled from "styled-components";

const StyledListItem = styled.span`
  overflow-wrap: break-word;
  word-break: break-word;
  font-size: 0.9rem;
  text-decoration: ${(props) => (props.$done ? "line-through" : "none")};
  color: ${(props) =>
    props.$done ? props.theme.colors.textMuted : props.theme.colors.text};
`;

function ListItem({ done, content }) {
  return <StyledListItem $done={done}>{content}</StyledListItem>;
}

export default ListItem;
