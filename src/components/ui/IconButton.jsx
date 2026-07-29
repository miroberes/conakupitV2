import React from "react";
import styled from "styled-components";

const StyledIconButton = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  padding: 0;
  border: none;
  border-radius: ${(props) => props.theme.radius.sm};
  background: transparent;
  color: ${(props) => props.theme.colors.textMuted};
  cursor: pointer;

  svg {
    width: 18px;
    height: 18px;
  }

  &:hover {
    background: ${(props) => props.theme.colors.surfaceSunken};
    color: ${(props) => props.theme.colors.text};
  }

  &:focus-visible {
    outline: 2px solid ${(props) => props.theme.colors.ink};
    outline-offset: 1px;
  }

  @media (max-width: 499px) {
    width: 30px;
    height: 30px;

    svg {
      width: 16px;
      height: 16px;
    }
  }
`;

function IconButton({ clicked, icon: Icon, altName }) {
  return (
    <StyledIconButton type="button" onClick={clicked} aria-label={altName}>
      <Icon />
    </StyledIconButton>
  );
}

export default IconButton;
