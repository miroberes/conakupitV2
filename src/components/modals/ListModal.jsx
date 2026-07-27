import React from "react";
import styled from "styled-components";
import Input from "../ui/Input";
import Button from "../ui/Button";

const StyledListModal = styled.div`
  font-weight: bold;
  font-size: larger;
  color: ${(props) => props.theme.mainBlack};
  margin: 10px auto;
  padding: 15px;
  text-align: center;
  border: 1px solid darkgray;
  box-sizing: border-box;

  @media (max-width: 700px) {
    margin: 10px;
  }
`;

function ListModal({
  isListModalVisible,
  listModalInputChangeHandler,
  listNameModalInputValue,
  onListSubmit,
  onListModalCancel,
  listModalAction,
}) {
  if (!isListModalVisible) return null;

  const submitCaption =
    listModalAction === "updateList" ? "Zmeniť názov zoznamu" : "Pridať zoznam";
  const title =
    listModalAction === "updateList"
      ? "Zmeňte názov zoznamu"
      : "Vytvorte nový zoznam";

  return (
    <StyledListModal>
      {title}
      <Input
        inputChanged={listModalInputChangeHandler}
        value={listNameModalInputValue}
      />
      <Button visible clicked={onListSubmit}>
        {submitCaption}
      </Button>
      <Button visible clicked={onListModalCancel}>
        Zrušiť
      </Button>
    </StyledListModal>
  );
}

export default ListModal;
