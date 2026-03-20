import React from 'react';
import styled from 'styled-components';
import Button from '../ui/Button';

const ListEditorFormTextarea = styled.textarea`
  min-width: 95%;
  min-height: 100px;
  outline: none;
  resize: none;
  border: 1px solid grey;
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
      <br />
      <Button visible>{submitButtonCaption}</Button>
      <Button visible clicked={onCancel}>
        Zrušiť
      </Button>
    </form>
  );
}

export default ListEditorForm;
