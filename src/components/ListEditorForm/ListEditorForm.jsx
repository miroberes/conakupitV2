import React from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import Button from "../ui/Button";
import IconButton from "../ui/IconButton";
import { CatalogIcon } from "../ui/icons";

const StyledForm = styled.form`
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 8px 12px 14px;
  padding: 12px;
  background: ${(props) => props.theme.colors.surface};
  border: 1px solid ${(props) => props.theme.colors.border};
  border-radius: ${(props) => props.theme.radius.md};
`;

const ListEditorFormTextarea = styled.textarea`
  width: 100%;
  box-sizing: border-box;
  min-height: 72px;
  outline: none;
  resize: none;
  font: inherit;
  font-size: 0.9rem;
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
  justify-content: ${(props) => (props.$hasCatalogButton ? "space-between" : "flex-end")};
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
  onCancel,
  catalogItems = [],
  onPickCatalogItem,
  onOpenCatalogPicker,
  errorMessage,
}) {
  const { t } = useTranslation();
  const currentValue = updating ? listItemUpdating.listItemText : listItemText;
  const suggestions = updating
    ? []
    : filterCatalogItems(catalogItems, currentValue);

  return (
    <StyledForm onSubmit={onSubmit}>
      <ListEditorFormTextarea
        value={currentValue}
        onChange={onChange}
        autoFocus
      />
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
      <ButtonRow $hasCatalogButton={!!onOpenCatalogPicker}>
        {onOpenCatalogPicker && (
          <IconButton
            icon={CatalogIcon}
            altName={t("item.pickFromCatalog")}
            clicked={onOpenCatalogPicker}
          />
        )}
        <SubmitButtonGroup>
          <Button visible btnType="ghost" clicked={onCancel} type="button">
            {t("common.cancel")}
          </Button>
          <Button visible type="submit">
            {submitButtonCaption}
          </Button>
        </SubmitButtonGroup>
      </ButtonRow>
    </StyledForm>
  );
}

export default ListEditorForm;
