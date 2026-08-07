import React, { useState } from "react";
import styled from "styled-components";
import { Trans, useTranslation } from "react-i18next";
import Button from "../ui/Button";
import Modal from "../ui/Modal";
import CategoryNameField from "./CategoryNameField";

const Title = styled.h3`
  font-family: ${(props) => props.theme.font.display};
  margin: 0 0 12px;
  font-size: 1.05rem;
  color: ${(props) => props.theme.colors.text};
`;

const Message = styled.div`
  color: ${(props) => props.theme.colors.text};
  font-size: 0.95rem;
  margin-bottom: 12px;
`;

const Field = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
`;

const CatalogOptions = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
`;

const CatalogOption = styled.button`
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 10px 12px;
  border: 1px solid
    ${(props) =>
      props.$selected ? props.theme.colors.fresh : props.theme.colors.border};
  border-radius: ${(props) => props.theme.radius.sm};
  background: ${(props) =>
    props.$selected ? props.theme.colors.freshTint : props.theme.colors.surface};
  color: ${(props) => props.theme.colors.text};
  font-size: 0.9rem;
  text-align: left;
  cursor: pointer;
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
  margin-top: 16px;
`;

function AssignItemCategoryModal({
  visible,
  itemText,
  alsoSaveToCatalog,
  categories,
  catalogError,
  onConfirm,
  onSkip,
  onClose,
}) {
  const { t } = useTranslation();
  const [category, setCategory] = useState("");
  const [saveToCatalog, setSaveToCatalog] = useState(alsoSaveToCatalog);
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState(null);

  if (!visible) return null;

  const trimmedCategory = category.trim();

  const handleConfirm = async () => {
    if (!trimmedCategory) return;
    setLocalError(null);
    if (trimmedCategory.length < 3) {
      setLocalError(t("catalog.categoryTooShort"));
      return;
    }
    setSubmitting(true);
    try {
      const success = await onConfirm(itemText, category, saveToCatalog);
      if (success) {
        setCategory("");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleCategorySelect = async (selectedCategory) => {
    if (submitting) return;
    setSubmitting(true);
    setLocalError(null);
    try {
      const success = await onConfirm(itemText, selectedCategory, saveToCatalog);
      if (success) {
        setCategory("");
        onClose?.();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSkip = () => {
    setCategory("");
    onSkip();
  };

  return (
    <Modal onClose={handleSkip}>
      <Title>
        {t("catalog.assignModalTitle")}
      </Title>
      <Message>
        <Trans
          i18nKey="catalog.assignModalPrompt"
          values={{ itemText }}
        >
          Priradiť <strong>{{ itemText }}</strong> do kategórie:
        </Trans>
      </Message>
      <Field>
        <CategoryNameField
          value={category}
          onChange={setCategory}
          categories={categories}
          onSelect={handleCategorySelect}
          placeholder={t("catalog.categoryPlaceholder")}
        />
        {alsoSaveToCatalog && (
          <CatalogOptions role="radiogroup" aria-label={t("catalog.addOptions")}>
            <CatalogOption
              type="button"
              role="radio"
              aria-checked={!saveToCatalog}
              $selected={!saveToCatalog}
              onClick={() => setSaveToCatalog(false)}
            >
              <span aria-hidden="true">{!saveToCatalog ? "●" : "○"}</span>
              {t("catalog.addOnlyToList")}
            </CatalogOption>
            <CatalogOption
              type="button"
              role="radio"
              aria-checked={saveToCatalog}
              $selected={saveToCatalog}
              onClick={() => setSaveToCatalog(true)}
            >
              <span aria-hidden="true">{saveToCatalog ? "●" : "○"}</span>
              {t("catalog.addToListAndCatalog")}
            </CatalogOption>
          </CatalogOptions>
        )}
        {(catalogError || localError) && (
          <ErrorText>
            {t("common.errorPrefix", { message: catalogError || localError })}
          </ErrorText>
        )}
      </Field>
      <ButtonRow>
        <Button visible btnType="ghost" clicked={handleSkip}>
          {t("catalog.skip")}
        </Button>
        <Button
          visible
          clicked={handleConfirm}
          disabled={submitting || !trimmedCategory}
        >
          {t("catalog.save")}
        </Button>
      </ButtonRow>
    </Modal>
  );
}

export default AssignItemCategoryModal;
