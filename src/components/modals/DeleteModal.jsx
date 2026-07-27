import React from "react";
import styled from "styled-components";
import Button from "../ui/Button";

const StyledDeleteModal = styled.div`
  color: ${(props) => props.theme.mainDark};
  margin: 10px auto;
  padding: 15px;
  text-align: center;
  border: 1px solid darkgray;
  box-sizing: border-box;

  @media (max-width: 700px) {
    margin: 10px;
  }
`;

function DeleteModal({
  visible,
  confirm,
  cancel,
  listDeleting,
  listItemDeleting,
}) {
  if (!visible) return null;

  let caption = "";
  if (listItemDeleting) caption = listItemDeleting.listItemText;
  if (listDeleting) caption = listDeleting;

  return (
    <StyledDeleteModal>
      <div>
        Naozaj chcete zmazať <strong>{caption}</strong>?
      </div>
      <Button visible clicked={confirm}>
        Zmazať
      </Button>
      <Button visible clicked={cancel}>
        Zrušiť
      </Button>
    </StyledDeleteModal>
  );
}

export default DeleteModal;
