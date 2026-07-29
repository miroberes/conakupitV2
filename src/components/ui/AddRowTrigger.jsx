import React from "react";
import styled from "styled-components";
import { AddIcon } from "./icons";

const StyledTrigger = styled.button`
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 0;
  border: none;
  background: none;
  cursor: pointer;
  font: inherit;
  font-size: 0.88rem;
  font-weight: 600;
  color: ${(props) => props.theme.colors.ink};

  svg {
    width: 16px;
    height: 16px;
  }

  &:hover {
    color: ${(props) => props.theme.colors.inkHover};
  }

  &:focus-visible {
    outline: 2px solid ${(props) => props.theme.colors.ink};
    outline-offset: 2px;
  }
`;

function AddRowTrigger({ onClick, children }) {
  return (
    <StyledTrigger type="button" onClick={onClick}>
      <AddIcon />
      {children}
    </StyledTrigger>
  );
}

export default AddRowTrigger;
