import React, { useState } from "react";
import styled from "styled-components";
import { Trans, useTranslation } from "react-i18next";
import Button from "../ui/Button";
import Input from "../ui/Input";

const StyledSaveToCatalogModal = styled.div`
  color: ${(props) => props.theme.colors.text};
  margin: 10px 12px;
  padding: 14px;
  font-size: 0.9rem;
  background: ${(props) => props.theme.colors.surface};
  border: 1px solid ${(props) => props.theme.colors.border};
  border-radius: ${(props) => props.theme.radius.md};
  display: flex;
  flex-direction: column;
  gap: 10px;
  box-sizing: border-box;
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

const ButtonRow = styled.div`
  display: flex;
  justify-content: flex-end;
  gap: 8px;
`;

function SaveToCatalogModal({
  visible,
  itemText,
  categories,
  catalogError,
  onSave,
  onSkip,
}) {
  const { t } = useTranslation();
  const [category, setCategory] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState(null);

  if (!visible) return null;

  const trimmedCategory = category.trim();
  const suggestions = trimmedCategory
    ? categories.filter((c) =>
        c.toLowerCase().includes(trimmedCategory.toLowerCase()),
      )
    : categories;

  const handleSave = async () => {
    if (!trimmedCategory) return;
    setLocalError(null);
    if (trimmedCategory.length < 3) {
      setLocalError(t("catalog.categoryTooShort"));
      return;
    }
    setSubmitting(true);
    const success = await onSave(itemText, category);
    setSubmitting(false);
    if (success) {
      setCategory("");
    }
  };

  const handleSkip = () => {
    setCategory("");
    onSkip();
  };

  return (
    <StyledSaveToCatalogModal>
      <div>
        <Trans i18nKey="catalog.saveModalPrompt" values={{ itemText }}>
          Uložiť <strong>{{ itemText }}</strong> do katalógu?
        </Trans>
      </div>
      <Input
        placeholder={t("catalog.categoryPlaceholder")}
        value={category}
        inputChanged={(e) => setCategory(e.target.value)}
      />
      {suggestions.length > 0 && (
        <SuggestionList>
          {suggestions.map((c) => (
            <SuggestionChip
              key={c}
              type="button"
              onClick={() => setCategory(c)}
            >
              {c}
            </SuggestionChip>
          ))}
        </SuggestionList>
      )}
      {(catalogError || localError) && (
        <ErrorText>
          {t("common.errorPrefix", { message: catalogError || localError })}
        </ErrorText>
      )}
      <ButtonRow>
        <Button visible btnType="ghost" clicked={handleSkip}>
          {t("catalog.skip")}
        </Button>
        <Button
          visible
          clicked={handleSave}
          disabled={submitting || !trimmedCategory}
        >
          {t("catalog.save")}
        </Button>
      </ButtonRow>
    </StyledSaveToCatalogModal>
  );
}

export default SaveToCatalogModal;
