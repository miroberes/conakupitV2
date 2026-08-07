import React, { useState } from "react";
import styled from "styled-components";
import { Trans, useTranslation } from "react-i18next";
import Button from "../ui/Button";
import CategoryNameField from "./CategoryNameField";

const Form = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
  margin-top: 16px;
  padding-top: 16px;
  border-top: 1px solid ${(props) => props.theme.colors.border};
`;

const ButtonRow = styled.div`
  display: flex;
  justify-content: flex-end;
  gap: 8px;
`;

const Error = styled.p`
  font-size: 0.85rem;
  font-weight: 600;
  color: ${(props) => props.theme.colors.danger};
  margin: 0;
`;

const Title = styled.h3`
  font-family: ${(props) => props.theme.font.display};
  margin: 0 0 8px;
  font-size: 1.05rem;
  color: ${(props) => props.theme.colors.text};
`;

const Prompt = styled.p`
  font-size: 0.9rem;
  color: ${(props) => props.theme.colors.text};
  margin: 0;
`;

const CurrentCategoryRow = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 0.85rem;
  color: ${(props) => props.theme.colors.text};
`;

const CurrentCategoryChip = styled.span`
  background: ${(props) => props.theme.colors.surfaceSunken};
  border-radius: ${(props) => props.theme.radius.sm};
  padding: 4px 10px;
  font-size: 0.82rem;
  font-weight: 600;
  color: ${(props) => props.theme.colors.text};
`;

function MoveItemCategoryForm({
  itemText,
  categories,
  currentCategory,
  catalogError,
  onSave,
  onCancel,
}) {
  const { t } = useTranslation();
  const [categoryName, setCategoryName] = useState("");
  const [error, setError] = useState(null);

  const save = async () => {
    const trimmed = categoryName.trim();
    if (trimmed.length < 3) {
      setError(t("catalog.categoryTooShort"));
      return;
    }
    const success = await onSave(trimmed);
    if (!success) return;
    setCategoryName("");
    setError(null);
  };

  return (
    <Form role="group" aria-label={t("catalog.moveModalTitle")}>
      <Title>{t("catalog.moveModalTitle")}</Title>
      <Prompt>
        <Trans i18nKey="catalog.moveModalPrompt" values={{ itemText }}>
          Presunúť <strong>{{ itemText }}</strong> do kategórie:
        </Trans>
      </Prompt>
      <CurrentCategoryRow>
        {t("catalog.moveModalFromCategory")}
        <CurrentCategoryChip>
          {currentCategory || t("catalog.uncategorized")}
        </CurrentCategoryChip>
      </CurrentCategoryRow>
      <CategoryNameField
        value={categoryName}
        onChange={setCategoryName}
        categories={categories}
        excludeCategory={currentCategory}
        placeholder={t("catalog.categoryPlaceholder")}
      />
      {(catalogError || error) && (
        <Error>
          {catalogError
            ? t("common.errorPrefix", { message: catalogError })
            : error}
        </Error>
      )}
      <ButtonRow>
        <Button visible btnType="ghost" clicked={onCancel}>
          {t("common.cancel")}
        </Button>
        <Button visible clicked={save}>
          {t("catalog.save")}
        </Button>
      </ButtonRow>
    </Form>
  );
}

export default MoveItemCategoryForm;
