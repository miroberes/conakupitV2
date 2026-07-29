import React from "react";
import styled from "styled-components";

function background(props) {
  if (props.$btnType === "warning") return props.theme.colors.dangerTint;
  if (props.$btnType === "ghost") return "transparent";
  return props.theme.colors.ink;
}

function textColor(props) {
  if (props.$btnType === "warning") return props.theme.colors.danger;
  if (props.$btnType === "ghost") return props.theme.colors.textMuted;
  return props.theme.colors.surface;
}

function hoverBackground(props) {
  if (props.$btnType === "warning") return props.theme.colors.dangerTint;
  if (props.$btnType === "ghost") return props.theme.colors.surfaceSunken;
  return props.theme.colors.inkHover;
}

function hoverTextColor(props) {
  if (props.$btnType === "ghost") return props.theme.colors.text;
  return textColor(props);
}

const ButtonBasic = styled.button`
  padding: 8px 16px;
  border: none;
  border-radius: ${(props) => props.theme.radius.sm};
  cursor: pointer;
  font: inherit;
  font-weight: 600;
  font-size: 0.9rem;
  background-color: ${background};
  color: ${textColor};

  &:hover {
    background-color: ${hoverBackground};
    color: ${hoverTextColor};
    opacity: ${(props) => (props.$btnType === "warning" ? 0.85 : 1)};
  }

  &:focus-visible {
    outline: 2px solid ${(props) => props.theme.colors.ink};
    outline-offset: 2px;
  }

  &:disabled {
    background-color: ${(props) => props.theme.colors.surfaceSunken};
    color: ${(props) => props.theme.colors.textMuted};
    cursor: not-allowed;
  }
`;

function Button({ visible, disabled, clicked, children, type, btnType }) {
  return visible ? (
    <ButtonBasic
      type={type}
      disabled={disabled}
      onClick={clicked}
      $btnType={btnType}
    >
      {children}
    </ButtonBasic>
  ) : null;
}

export default Button;
