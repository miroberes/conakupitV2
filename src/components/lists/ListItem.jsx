import React from "react";
import styled from "styled-components";

const StyledListItem = styled.div`
  display: inline-block;
  padding: 10px 0 10px 10px;
  width: 80%;
  min-height: 40px;
  text-decoration: ${(props) => (props.$done ? "line-through" : "none")};
  color: ${(props) => (props.$done ? props.theme.mainGray : "inherit")};
`;

function ListItem({ done, clicked, content }) {
  return (
    <StyledListItem $done={done} onClick={clicked}>
      {content}
    </StyledListItem>
  );
}

export default ListItem;
