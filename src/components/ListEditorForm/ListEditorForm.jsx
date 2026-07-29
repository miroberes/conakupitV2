import React from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import Button from "../ui/Button";

const ListEditorFormTextarea = styled.textarea`
  width: 100%;
  box-sizing: border-box;
  min-height: 100px;
  outline: none;
  resize: none;
  border: 1px solid grey;
`;

const ButtonRow = styled.div`
  display: flex;
  justify-content: center;
  gap: 8px;
  margin-top: 8px;
`;

const SuggestionList = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 6px;
`;

const SuggestionChip = styled.button`
  background: ${(props) => props.theme.lightGray};
  border: none;
  border-radius: 4px;
  padding: 4px 8px;
  cursor: pointer;
  font: inherit;
  color: ${(props) => props.theme.mainDark};
`;

const ErrorText = styled.p`
  font-weight: bold;
  color: ${(props) => props.theme.error};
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
  errorMessage,
}) {
  const { t } = useTranslation();
  const currentValue = updating ? listItemUpdating.listItemText : listItemText;
  const suggestions = updating
    ? []
    : filterCatalogItems(catalogItems, currentValue);

  return (
    <form onSubmit={onSubmit}>
      <ListEditorFormTextarea value={currentValue} onChange={onChange} />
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
      <ButtonRow>
        <Button visible>{submitButtonCaption}</Button>
        <Button visible clicked={onCancel}>
          {t("common.cancel")}
        </Button>
      </ButtonRow>
    </form>
  );
}

export default ListEditorForm;
