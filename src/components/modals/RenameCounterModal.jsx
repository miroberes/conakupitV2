import { useState } from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import Button from "../ui/Button";
import Input from "../ui/Input";
import Modal from "../ui/Modal";
import {
  isDuplicateListItem,
  isNameTooShort,
} from "../../utils/listValidation";

const Title = styled.h3`
  font-family: ${(props) => props.theme.font.display};
  margin: 0 0 12px;
  font-size: 1.05rem;
  color: ${(props) => props.theme.colors.text};
`;

const ErrorText = styled.p`
  margin: 8px 0 0;
  font-size: 0.85rem;
  font-weight: 600;
  color: ${(props) => props.theme.colors.danger};
`;

const ButtonRow = styled.div`
  display: flex;
  justify-content: flex-end;
  gap: 8px;
`;

// Mounted only while a rename is in progress, so the input state starts fresh
// (pre-filled with the current name) every time it opens.
function RenameCounterModal({ itemId, items, save, cancel }) {
  const { t } = useTranslation();
  const currentName = items[itemId].listItemText;
  const [name, setName] = useState(currentName);
  const [error, setError] = useState(null);

  const handleSave = () => {
    if (isNameTooShort(name)) {
      setError(t("item.textTooShort"));
      return;
    }
    if (isDuplicateListItem(items, name, itemId)) {
      setError(t("item.duplicate"));
      return;
    }
    save(name.trim());
  };

  return (
    <Modal
      onClose={cancel}
      footer={
        <ButtonRow>
          <Button visible btnType="ghost" clicked={cancel}>
            {t("common.cancel")}
          </Button>
          <Button visible clicked={handleSave}>
            {t("renameModal.save")}
          </Button>
        </ButtonRow>
      }
    >
      <Title>{t("renameModal.title")}</Title>
      <Input
        // eslint-disable-next-line jsx-a11y/no-autofocus
        autoFocus
        placeholder={t("counter.namePlaceholder")}
        value={name}
        inputChanged={(e) => {
          setName(e.target.value);
          setError(null);
        }}
      />
      {error && <ErrorText>{error}</ErrorText>}
    </Modal>
  );
}

export default RenameCounterModal;
