import React from "react";
import styled from "styled-components";

const ButtonBasic = styled.button`
  margin: 20px 15px 5px 10px;
  padding: 8px 16px;
  border: none;
  border-radius: 4px;
  cursor: pointer;
  font: inherit;
  background-color: ${(props) =>
    props.$btnType === "warning"
      ? props.theme.mainYellow
      : props.theme.mainBlue};
  color: ${(props) =>
    props.$btnType === "warning"
      ? props.theme.mainDark
      : props.theme.mainWhite};

  &:hover {
    background-color: ${(props) =>
      props.$btnType === "warning"
        ? props.theme.mainYellow
        : props.theme.lightBlue};
    opacity: ${(props) => (props.$btnType === "warning" ? 0.85 : 1)};
  }

  &:disabled {
    background-color: ${(props) => props.theme.thinGray};
    color: ${(props) => props.theme.hoverGray};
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
