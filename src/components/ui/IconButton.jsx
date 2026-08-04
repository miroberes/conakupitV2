import React from "react";
import styled from "styled-components";

const StyledIconButton = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  padding: 0;
  border: none;
  border-radius: ${(props) => props.theme.radius.sm};
  background: transparent;
  color: ${(props) =>
    props.$accent
      ? props.theme.colors[props.$accent]
      : props.theme.colors.textMuted};
  cursor: pointer;

  svg {
    width: 24px;
    height: 24px;
    transform: rotate(${(props) => (props.$open ? "90deg" : "0deg")});
    transition: transform 0.15s ease;
  }

  &:hover {
    background: ${(props) => props.theme.colors.surfaceSunken};
    color: ${(props) =>
      props.$accent
        ? (props.theme.colors[`${props.$accent}Hover`] ??
          props.theme.colors[props.$accent])
        : props.theme.colors.text};
  }

  &:focus-visible {
    outline: 2px solid ${(props) => props.theme.colors.ink};
    outline-offset: 1px;
  }

  @media (max-width: 499px) {
    width: 40px;
    height: 40px;

    svg {
      width: 21px;
      height: 21px;
    }
  }
`;

function IconButton({ clicked, icon: Icon, altName, open, accent }) {
  return (
    <StyledIconButton
      type="button"
      onClick={clicked}
      aria-label={altName}
      title={altName}
      $open={open}
      $accent={accent}
    >
      <Icon />
    </StyledIconButton>
  );
}

export default IconButton;
