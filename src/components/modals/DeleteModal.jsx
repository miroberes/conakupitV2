import React from "react";
import styled from "styled-components";
import { Trans, useTranslation } from "react-i18next";
import Button from "../ui/Button";

const StyledDeleteModal = styled.div`
  color: ${(props) => props.theme.colors.text};
  margin: 10px 12px;
  padding: 14px;
  font-size: 0.9rem;
  background: ${(props) => props.theme.colors.surface};
  border: 1px solid ${(props) => props.theme.colors.border};
  border-radius: ${(props) => props.theme.radius.md};
  display: flex;
  flex-direction: column;
  gap: 10px;
  box-sizing: border-box;
`;

const ButtonRow = styled.div`
  display: flex;
  justify-content: flex-end;
  gap: 8px;
`;

function DeleteModal({
  visible,
  confirm,
  cancel,
  listDeleting,
  listItemDeleting,
}) {
  const { t } = useTranslation();

  if (!visible) return null;

  let caption = "";
  if (listItemDeleting) caption = listItemDeleting.listItemText;
  if (listDeleting) caption = listDeleting;

  return (
    <StyledDeleteModal>
      <div>
        <Trans i18nKey="deleteModal.confirm" values={{ name: caption }}>
          Naozaj chcete zmazať <strong>{{ name: caption }}</strong>?
        </Trans>
      </div>
      <ButtonRow>
        <Button visible btnType="ghost" clicked={cancel}>
          {t("common.cancel")}
        </Button>
        <Button visible btnType="warning" clicked={confirm}>
          {t("deleteModal.delete")}
        </Button>
      </ButtonRow>
    </StyledDeleteModal>
  );
}

export default DeleteModal;
