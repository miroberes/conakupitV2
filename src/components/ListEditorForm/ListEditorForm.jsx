import styled from "styled-components";
import { useTranslation } from "react-i18next";
import Button from "../ui/Button";
import IconButton from "../ui/IconButton";
import { CatalogIcon, MoveToCategoryIcon, MoveToListIcon } from "../ui/icons";
import Checkbox from "../ui/Checkbox";
import CategoryNameField from "../modals/CategoryNameField";
import { splitBatchLines } from "../../utils/listValidation";

const StyledForm = styled.form`
  display: flex;
  flex-direction: column;
  gap: 10px;
`;

const ListEditorFormTextarea = styled.textarea`
  width: 100%;
  box-sizing: border-box;
  min-height: 110px;
  outline: none;
  resize: vertical;
  font: inherit;
  font-size: 1rem;
  color: ${(props) => props.theme.colors.text};
  background: ${(props) => props.theme.colors.bg};
  border: 1px solid ${(props) => props.theme.colors.border};
  border-radius: ${(props) => props.theme.radius.sm};
  padding: 8px 10px;

  &:focus {
    border-color: ${(props) => props.theme.colors.ink};
  }
`;

const ButtonRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: ${(props) => (props.$hasLeadingButtons ? "space-between" : "flex-end")};
`;

const LeadingButtonGroup = styled.div`
  display: flex;
  align-items: center;
  gap: 4px;
`;

const CurrentCategoryChip = styled.span`
  background: ${(props) => props.theme.colors.surfaceSunken};
  border-radius: ${(props) => props.theme.radius.sm};
  padding: 4px 10px;
  font-size: 0.82rem;
  font-weight: 600;
  color: ${(props) => props.theme.colors.text};
`;

const SubmitButtonGroup = styled.div`
  display: flex;
  gap: 8px;
`;

const SuggestionList = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
`;

const SuggestionChip = styled.button`
  background: ${(props) => props.theme.colors.surfaceSunken};
  border: none;
  border-radius: ${(props) => props.theme.radius.sm};
  padding: 4px 10px;
  cursor: pointer;
  font: inherit;
  font-size: 0.82rem;
  color: ${(props) => props.theme.colors.text};

  &:hover {
    background: ${(props) => props.theme.colors.inkTint};
    color: ${(props) => props.theme.colors.ink};
  }
`;

const ErrorText = styled.p`
  font-size: 0.85rem;
  font-weight: 600;
  color: ${(props) => props.theme.colors.danger};
  margin: 0;
`;

const Hint = styled.p`
  font-size: 0.78rem;
  color: ${(props) => props.theme.colors.textMuted};
  margin: 0;
`;

const CheckboxRow = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 0.9rem;
  color: ${(props) => props.theme.colors.text};
`;

export function filterCatalogItems(catalogItems, inputValue) {
  const trimmed = inputValue.trim().toLowerCase();
  if (!trimmed) return [];
  return catalogItems.filter((item) =>
    item.text.toLowerCase().includes(trimmed),
  );
}

function ListEditorForm({
  listItemText,
  listItemUpdating,
  onSubmit,
  updating,
  onChange,
  submitButtonCaption,
  isSubmitDisabled,
  onCancel,
  catalogItems = [],
  onPickCatalogItem,
  onOpenCatalogPicker,
  onOpenMoveCategory,
  onOpenMoveToList,
  currentCategory,
  catalogCheckbox = null,
  catalogCategoryField = null,
  errorMessage,
  readOnly = false,
}) {
  const { t } = useTranslation();
  const currentValue = updating ? listItemUpdating.listItemText : listItemText;
  const isMultiline = splitBatchLines(currentValue).length > 1;
  const suggestions =
    updating || isMultiline
      ? []
      : filterCatalogItems(catalogItems, currentValue);

  return (
    <StyledForm onSubmit={onSubmit}>
      {/* Deliberate: this field only mounts inside a modal the user just
          opened via an explicit "add item" action, not on page load. */}
      <ListEditorFormTextarea
        value={currentValue}
        onChange={onChange}
        readOnly={readOnly}
        // eslint-disable-next-line jsx-a11y/no-autofocus
        autoFocus
      />
      {!updating && !readOnly && <Hint>{t("item.multilineHint")}</Hint>}
      {errorMessage && (
        <ErrorText>
          {t("common.errorPrefix", { message: errorMessage })}
        </ErrorText>
      )}
      {suggestions.length > 0 && (
        <SuggestionList>
          {suggestions.map((item) => (
            <SuggestionChip
              key={item.id}
              type="button"
              onClick={() => onPickCatalogItem(item.text)}
            >
              {item.text}
            </SuggestionChip>
          ))}
        </SuggestionList>
      )}
      {catalogCheckbox && (
        <CheckboxRow>
          <Checkbox
            checked={catalogCheckbox.checked}
            onChange={catalogCheckbox.onChange}
            label={t("item.dontSaveToCatalog")}
          />
          {t("item.dontSaveToCatalog")}
        </CheckboxRow>
      )}
      {catalogCategoryField && (
        <CategoryNameField
          value={catalogCategoryField.value}
          onChange={catalogCategoryField.onChange}
          categories={catalogCategoryField.categories}
          placeholder={t("catalog.optionalCategoryPlaceholder")}
        />
      )}
      <ButtonRow
        $hasLeadingButtons={
          !!onOpenCatalogPicker || !!onOpenMoveCategory || !!onOpenMoveToList
        }
      >
        <LeadingButtonGroup>
          {onOpenCatalogPicker && (
            <IconButton
              icon={CatalogIcon}
              altName={t("item.pickFromCatalog")}
              clicked={onOpenCatalogPicker}
            />
          )}
          {onOpenMoveCategory && (
            <>
              <CurrentCategoryChip>
                {currentCategory || t("catalog.uncategorized")}
              </CurrentCategoryChip>
              <IconButton
                icon={MoveToCategoryIcon}
                altName={t("catalog.moveItem")}
                clicked={onOpenMoveCategory}
              />
            </>
          )}
          {onOpenMoveToList && (
            <IconButton
              icon={MoveToListIcon}
              altName={t("item.moveOrCopyToList")}
              clicked={onOpenMoveToList}
            />
          )}
        </LeadingButtonGroup>
        <SubmitButtonGroup>
          <Button visible btnType="ghost" clicked={onCancel} type="button">
            {t("common.cancel")}
          </Button>
          <Button visible type="submit" disabled={isSubmitDisabled}>
            {submitButtonCaption}
          </Button>
        </SubmitButtonGroup>
      </ButtonRow>
    </StyledForm>
  );
}

export default ListEditorForm;
