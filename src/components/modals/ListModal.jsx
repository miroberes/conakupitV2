import React from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import Input from "../ui/Input";
import Button from "../ui/Button";

const StyledListModal = styled.div`
  color: ${(props) => props.theme.colors.text};
  margin: 10px 12px;
  padding: 14px;
  background: ${(props) => props.theme.colors.surface};
  border: 1px solid ${(props) => props.theme.colors.border};
  border-radius: ${(props) => props.theme.radius.md};
  display: flex;
  flex-direction: column;
  gap: 10px;
  box-sizing: border-box;
`;

const Title = styled.div`
  font-family: ${(props) => props.theme.font.display};
  font-weight: 700;
  font-size: 0.98rem;
`;

const ButtonRow = styled.div`
  display: flex;
  justify-content: flex-end;
  gap: 8px;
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
      <Title>{title}</Title>
      <Input
        inputChanged={listModalInputChangeHandler}
        value={listNameModalInputValue}
      />
      <ButtonRow>
        <Button visible btnType="ghost" clicked={onListModalCancel}>
          {t("common.cancel")}
        </Button>
        <Button visible clicked={onListSubmit}>
          {submitCaption}
        </Button>
      </ButtonRow>
    </StyledListModal>
  );
}

export default ListModal;
