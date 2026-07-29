import React from "react";
import styled from "styled-components";
import { Trans, useTranslation } from "react-i18next";
import Button from "../ui/Button";
import Modal from "../ui/Modal";

const Message = styled.div`
  color: ${(props) => props.theme.colors.text};
  font-size: 0.95rem;
  margin-bottom: 16px;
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
    <Modal onClose={cancel}>
      <Message>
        <Trans i18nKey="deleteModal.confirm" values={{ name: caption }}>
          Naozaj chcete zmazať <strong>{{ name: caption }}</strong>?
        </Trans>
      </Message>
      <ButtonRow>
        <Button visible btnType="ghost" clicked={cancel}>
          {t("common.cancel")}
        </Button>
        <Button visible btnType="warning" clicked={confirm}>
          {t("deleteModal.delete")}
        </Button>
      </ButtonRow>
    </Modal>
  );
}

export default DeleteModal;
