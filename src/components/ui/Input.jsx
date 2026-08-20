import styled from "styled-components";

const InputElement = styled.input`
  outline: none;
  border: 1px solid ${(props) => props.theme.colors.border};
  border-radius: ${(props) => props.theme.radius.sm};
  background-color: ${(props) => props.theme.colors.surface};
  color: ${(props) => props.theme.colors.text};
  font: inherit;
  font-size: 1rem;
  padding: 8px 12px;
  width: 100%;
  box-sizing: border-box;

  &::placeholder {
    color: ${(props) => props.theme.colors.textMuted};
  }

  &:focus {
    outline: none;
    border-color: ${(props) => props.theme.colors.ink};
  }
`;

function Input({ type, placeholder, value, inputChanged, autoFocus, accept }) {
  return (
    <InputElement
      type={type}
      placeholder={placeholder}
      value={type === "file" ? undefined : value}
      onChange={inputChanged}
      accept={accept}
      // eslint-disable-next-line jsx-a11y/no-autofocus
      autoFocus={autoFocus}
    />
  );
}

export default Input;
