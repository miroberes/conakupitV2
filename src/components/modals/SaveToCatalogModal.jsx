import React, { useState } from "react";
import styled from "styled-components";
import { Trans, useTranslation } from "react-i18next";
import Button from "../ui/Button";
import Input from "../ui/Input";

const StyledSaveToCatalogModal = styled.div`
  color: ${(props) => props.theme.mainDark};
  margin: 10px auto;
  padding: 15px;
  text-align: center;
  border: 1px solid darkgray;
  box-sizing: border-box;

  @media (max-width: 700px) {
    margin: 10px;
  }
`;

const SuggestionList = styled.div`
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 6px;
  margin: 0 0 10px;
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
      <Button
        visible
        clicked={handleSave}
        disabled={submitting || !trimmedCategory}
      >
        {t("catalog.save")}
      </Button>
      <Button visible clicked={handleSkip}>
        {t("catalog.skip")}
      </Button>
    </StyledSaveToCatalogModal>
  );
}

export default SaveToCatalogModal;
