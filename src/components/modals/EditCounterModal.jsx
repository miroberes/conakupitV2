import { useState } from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import Button from "../ui/Button";
import Input from "../ui/Input";
import Modal from "../ui/Modal";
import CounterCategoryPicker from "../lists/CounterCategoryPicker";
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

const Fields = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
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

const MIN_CATEGORY_LENGTH = 3;

// Mounted only while an edit is in progress, so the fields start fresh (filled
// with the current name and category) every time it opens.
function EditCounterModal({
  itemId,
  items,
  categories,
  categoryNames,
  save,
  cancel,
}) {
  const { t } = useTranslation();
  const item = items[itemId];
  const currentCategoryName =
    categories.find((c) => c.id === item.categoryId)?.name ?? "";
  const [name, setName] = useState(item.listItemText);
  const [categoryName, setCategoryName] = useState(currentCategoryName);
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
    const trimmedCategory = categoryName.trim();
    if (trimmedCategory && trimmedCategory.length < MIN_CATEGORY_LENGTH) {
      setError(t("catalog.categoryTooShort"));
      return;
    }
    save({ name: name.trim(), categoryName: trimmedCategory });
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
            {t("editModal.save")}
          </Button>
        </ButtonRow>
      }
    >
      <Title>{t("editModal.title")}</Title>
      <Fields>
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
        <CounterCategoryPicker
          names={categoryNames}
          value={categoryName}
          onChange={(value) => {
            setCategoryName(value);
            setError(null);
          }}
        />
      </Fields>
      {error && <ErrorText>{error}</ErrorText>}
    </Modal>
  );
}

export default EditCounterModal;
