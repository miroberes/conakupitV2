import React from "react";
import styled from "styled-components";

const InputWrapper = styled.div`
  width: 100%;
  padding: 10px;
  box-sizing: border-box;
`;

const InputElement = styled.input`
  outline: none;
  border: 1px solid ${(props) => props.theme.lightGray};
  background-color: ${(props) => props.theme.mainWhite};
  font: inherit;
  padding: 6px 10px;
  width: 60%;
  box-sizing: border-box;

  &:focus {
    outline: none;
  }
`;

function Input({ type, placeholder, value, inputChanged }) {
  return (
    <InputWrapper>
      <InputElement
        type={type}
        placeholder={placeholder}
        value={value}
        onChange={inputChanged}
      />
    </InputWrapper>
  );
}

export default Input;
