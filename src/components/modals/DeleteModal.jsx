import styled from "styled-components";
import { Trans, useTranslation } from "react-i18next";
import Button from "../ui/Button";
import Modal from "../ui/Modal";

const Title = styled.h3`
  font-family: ${(props) => props.theme.font.display};
  margin: 0 0 12px;
  font-size: 1.05rem;
  color: ${(props) => props.theme.colors.text};
`;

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
  caption,
  countLabel,
  warning,
}) {
  const { t } = useTranslation();

  if (!visible) return null;

  let resolvedCaption = caption || "";
  if (listItemDeleting) resolvedCaption = listItemDeleting.listItemText;
  if (listDeleting) resolvedCaption = listDeleting;

  return (
    <Modal
      onClose={cancel}
      footer={
        <ButtonRow>
          <Button visible btnType="ghost" clicked={cancel}>
            {t("common.cancel")}
          </Button>
          <Button visible btnType="warning" clicked={confirm}>
            {t("deleteModal.delete")}
          </Button>
        </ButtonRow>
      }
    >
      <Title>{t("deleteModal.title")}</Title>
      <Message>
        <Trans i18nKey="deleteModal.confirm" values={{ name: resolvedCaption }}>
          Naozaj chcete zmazať <strong>{{ name: resolvedCaption }}</strong>?
        </Trans>
      </Message>
      {countLabel && <Message>{countLabel}</Message>}
      {warning && <Message>{warning}</Message>}
    </Modal>
  );
}

export default DeleteModal;
