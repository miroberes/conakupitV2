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
  white-space: pre-line;
`;

const ButtonRow = styled.div`
  display: flex;
  justify-content: flex-end;
  gap: 8px;
`;

function DeleteListWarningModal({
  visible,
  listName,
  itemCount,
  doneCount,
  undoneCount,
  cancel,
  onContinue,
}) {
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
          <Button visible clicked={onContinue}>
            {t("deleteListWarning.continue")}
          </Button>
        </ButtonRow>
      }
    >
      <Title>{t("deleteListWarning.title")}</Title>
      <Message>
        {t("deleteListWarning.body", {
          name: listName,
          count: itemCount,
          done: doneCount,
          undone: undoneCount,
        })}
      </Message>
    </Modal>
  );
}

export default DeleteListWarningModal;
