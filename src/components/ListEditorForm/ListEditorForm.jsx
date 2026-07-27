import React from "react";
import styled from "styled-components";
import Button from "../ui/Button";

const ListEditorFormTextarea = styled.textarea`
  width: 100%;
  box-sizing: border-box;
  min-height: 100px;
  outline: none;
  resize: none;
  border: 1px solid grey;
`;

const ButtonRow = styled.div`
  display: flex;
  justify-content: center;
  gap: 8px;
  margin-top: 8px;
`;

function ListEditorForm({
  listItemText,
  listItemUpdating,
  onSubmit,
  updating,
  onChange,
  submitButtonCaption,
  onCancel,
}) {
  return (
    <form onSubmit={onSubmit}>
      <ListEditorFormTextarea
        value={updating ? listItemUpdating.listItemText : listItemText}
        onChange={onChange}
      />
      <ButtonRow>
        <Button visible>{submitButtonCaption}</Button>
        <Button visible clicked={onCancel}>
          Zrušiť
        </Button>
      </ButtonRow>
    </form>
  );
}

export default ListEditorForm;
