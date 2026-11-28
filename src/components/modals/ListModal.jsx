import styled from "styled-components";
import { useTranslation } from "react-i18next";
import Input from "../ui/Input";
import Button from "../ui/Button";
import Checkbox from "../ui/Checkbox";
import { LIST_TYPE_COUNTER, LIST_TYPE_SHOPPING } from "../../utils/listType";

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

const CheckboxRow = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 0.9rem;
  color: ${(props) => props.theme.colors.text};
`;

const TypeFieldset = styled.fieldset`
  margin: 0;
  padding: 0;
  border: none;
  display: flex;
  flex-direction: column;
  gap: 6px;
`;

const TypeLegend = styled.legend`
  padding: 0;
  margin-bottom: 4px;
  font-size: 0.85rem;
  color: ${(props) => props.theme.colors.textMuted};
`;

const TypeOption = styled.label`
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 0.9rem;
  color: ${(props) => props.theme.colors.text};
  cursor: pointer;
`;

function ListModal({
  isListModalVisible,
  listModalInputChangeHandler,
  listNameModalInputValue,
  onListSubmit,
  onListModalCancel,
  listModalAction,
  notesEnabled,
  onNotesEnabledChange,
  listType = LIST_TYPE_SHOPPING,
  onListTypeChange,
  showNotesOption = true,
  isSubmitDisabled = false,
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
      {listModalAction === "createList" && onListTypeChange && (
        <TypeFieldset>
          <TypeLegend>{t("listModal.typeLabel")}</TypeLegend>
          <TypeOption>
            <input
              type="radio"
              name="listType"
              value={LIST_TYPE_SHOPPING}
              checked={listType !== LIST_TYPE_COUNTER}
              onChange={() => onListTypeChange(LIST_TYPE_SHOPPING)}
            />
            {t("listModal.typeShopping")}
          </TypeOption>
          <TypeOption>
            <input
              type="radio"
              name="listType"
              value={LIST_TYPE_COUNTER}
              checked={listType === LIST_TYPE_COUNTER}
              onChange={() => onListTypeChange(LIST_TYPE_COUNTER)}
            />
            {t("listModal.typeCounter")}
          </TypeOption>
        </TypeFieldset>
      )}
      {listModalAction === "updateList" && showNotesOption && (
        <CheckboxRow>
          <Checkbox
            checked={notesEnabled !== false}
            onChange={() => onNotesEnabledChange(notesEnabled === false)}
            label={t("listModal.notesEnabledLabel")}
          />
          {t("listModal.notesEnabledLabel")}
        </CheckboxRow>
      )}
      <ButtonRow>
        <Button visible btnType="ghost" clicked={onListModalCancel}>
          {t("common.cancel")}
        </Button>
        <Button visible clicked={onListSubmit} disabled={isSubmitDisabled}>
          {submitCaption}
        </Button>
      </ButtonRow>
    </StyledListModal>
  );
}

export default ListModal;
