import React from "react";
import styled from "styled-components";
import { Trans, useTranslation } from "react-i18next";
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
      <Button visible clicked={confirm}>
        {t("deleteModal.delete")}
      </Button>
      <Button visible clicked={cancel}>
        {t("common.cancel")}
      </Button>
    </StyledDeleteModal>
  );
}

export default DeleteModal;
