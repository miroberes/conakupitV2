import { useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import styled from "styled-components";
import Button from "../ui/Button";
import Modal from "../ui/Modal";
import CategoryNameField from "./CategoryNameField";

const Title = styled.h3`
  margin: 0 0 8px;
  font-family: ${(props) => props.theme.font.display};
  font-size: 1.05rem;
  color: ${(props) => props.theme.colors.text};
`;

const Prompt = styled.p`
  margin: 0;
  color: ${(props) => props.theme.colors.text};
  font-size: 0.9rem;
`;

const Explanation = styled.p`
  margin: 8px 0 0;
  color: ${(props) => props.theme.colors.textMuted};
  font-size: 0.85rem;
`;

const ButtonRow = styled.div`
  display: flex;
  justify-content: flex-end;
  gap: 8px;
`;

const CategorySection = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
  margin-top: 16px;
`;

function SaveItemToCatalogModal({
  visible,
  itemText,
  categoryName: initialCategoryName = "",
  categories = [],
  onSave,
  onSkip,
}) {
  const { t } = useTranslation();
  const [categoryName, setCategoryName] = useState(initialCategoryName);
  const [lastInitialCategoryName, setLastInitialCategoryName] =
    useState(initialCategoryName);
  if (initialCategoryName !== lastInitialCategoryName) {
    setLastInitialCategoryName(initialCategoryName);
    setCategoryName(initialCategoryName);
  }
  if (!visible) return null;

  return (
    <Modal
      onClose={onSkip}
      footer={
        <ButtonRow>
          <Button visible btnType="ghost" clicked={onSkip}>
            {t("catalog.skip")}
          </Button>
          <Button
            visible
            clicked={() => onSave(categoryName)}
            disabled={!categoryName.trim()}
          >
            {t("catalog.save")}
          </Button>
        </ButtonRow>
      }
    >
      <Title>{t("catalog.saveModalTitle")}</Title>
      <Prompt>
        <Trans i18nKey="catalog.saveModalPrompt" values={{ itemText }}>
          Uložiť položku <strong>{{ itemText }}</strong> aj do katalógu?
        </Trans>
      </Prompt>
      <Explanation>{t("catalog.itemNotInCatalogExplanation")}</Explanation>
      <CategorySection>
        <CategoryNameField
          value={categoryName}
          onChange={setCategoryName}
          categories={categories}
          excludeCategory={initialCategoryName}
          placeholder={t("catalog.categoryPlaceholder")}
        />
      </CategorySection>
    </Modal>
  );
}

export default SaveItemToCatalogModal;
