import React from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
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
  const { t } = useTranslation();

  if (!isListModalVisible) return null;

  const submitCaption =
    listModalAction === "updateList"
      ? t("listModal.renameSubmit")
      : t("listModal.createSubmit");
  const title =
    listModalAction === "updateList"
      ? t("listModal.renameTitle")
      : t("listModal.createTitle");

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
        {t("common.cancel")}
      </Button>
    </StyledListModal>
  );
}

export default ListModal;
