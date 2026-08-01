import React from "react";
import styled from "styled-components";
import { CheckMark } from "./icons";

const StyledCheckbox = styled.button`
  width: 20px;
  height: 20px;
  flex-shrink: 0;
  padding: 0;
  border-radius: ${(props) => props.theme.radius.sm};
  border: 1.6px solid
    ${(props) =>
      props.$checked ? props.theme.colors.fresh : props.theme.colors.border};
  background: ${(props) =>
    props.$checked ? props.theme.colors.freshTint : props.theme.colors.surface};
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;

  &:focus-visible {
    outline: 2px solid ${(props) => props.theme.colors.ink};
    outline-offset: 2px;
  }

  svg {
    width: 13px;
    height: 13px;
    overflow: visible;
  }

  path {
    fill: none;
    stroke: ${(props) => props.theme.colors.fresh};
    stroke-width: 2.4;
    stroke-linecap: round;
    stroke-linejoin: round;
    stroke-dasharray: 20;
    stroke-dashoffset: ${(props) => (props.$checked ? 0 : 20)};
    transition: stroke-dashoffset 0.28s ease-out;

    @media (prefers-reduced-motion: reduce) {
      transition: none;
    }
  }
`;

function Checkbox({ checked, onChange, label }) {
  return (
    <StyledCheckbox
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      title={label}
      $checked={checked}
      onClick={onChange}
    >
      <CheckMark />
    </StyledCheckbox>
  );
}

export default Checkbox;
