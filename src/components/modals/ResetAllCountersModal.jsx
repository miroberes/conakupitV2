import styled from "styled-components";
import { useTranslation } from "react-i18next";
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

function ResetAllCountersModal({ visible, confirm, cancel }) {
  const { t } = useTranslation();

  if (!visible) return null;

  return (
    <Modal
      onClose={cancel}
      footer={
        <ButtonRow>
          <Button visible btnType="ghost" clicked={cancel}>
            {t("common.cancel")}
          </Button>
          <Button visible btnType="warning" clicked={confirm}>
            {t("resetAllModal.confirm")}
          </Button>
        </ButtonRow>
      }
    >
      <Title>{t("resetAllModal.title")}</Title>
      <Message>{t("resetAllModal.body")}</Message>
    </Modal>
  );
}

export default ResetAllCountersModal;
