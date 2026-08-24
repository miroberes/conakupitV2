import { useState } from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import Button from "../ui/Button";
import Modal from "../ui/Modal";
import Spinner from "../ui/Spinner";
import Checkbox from "../ui/Checkbox";
import CategoryNameField from "./CategoryNameField";

const Title = styled.h3`
  font-family: ${(props) => props.theme.font.display};
  margin: 0 0 12px;
  font-size: 1.05rem;
  color: ${(props) => props.theme.colors.text};
`;

const SummaryList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: 12px;
  font-size: 0.9rem;
  color: ${(props) => props.theme.colors.text};
`;

const SummaryHeading = styled.p`
  margin: 0 0 4px;
  color: ${(props) => props.theme.colors.textMuted};
`;

const Field = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
`;

const CheckboxRow = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 0.9rem;
  color: ${(props) => props.theme.colors.text};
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

function buildSummaryGroups({
  matched,
  unmatched,
  trimmedCategory,
  moveMatched,
  uncategorizedLabel,
}) {
  const groups = new Map();
  const addTo = (name, text) => {
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(text);
  };
  matched.forEach(({ text, categoryName }) => {
    const target =
      moveMatched && trimmedCategory ? trimmedCategory : categoryName;
    addTo(target, text);
  });
  unmatched.forEach((text) => {
    addTo(trimmedCategory || uncategorizedLabel, text);
  });
  return [...groups.entries()];
}

function AssignBatchCategoryModal({
  visible,
  matched,
  unmatched,
  categories,
  catalogError,
  onConfirm,
  onSkip,
}) {
  const { t } = useTranslation();
  const [category, setCategory] = useState("");
  const [moveMatched, setMoveMatched] = useState(false);
  const [skipCatalogSave, setSkipCatalogSave] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState(null);

  if (!visible) return null;

  const trimmedCategory = category.trim();
  const summaryGroups = buildSummaryGroups({
    matched,
    unmatched,
    trimmedCategory,
    moveMatched,
    uncategorizedLabel: t("catalog.uncategorized"),
  });

  const resetFields = () => {
    setCategory("");
    setMoveMatched(false);
    setSkipCatalogSave(false);
    setLocalError(null);
  };

  const handleConfirm = async () => {
    if (unmatched.length > 0 && !trimmedCategory) return;
    setLocalError(null);
    if (trimmedCategory && trimmedCategory.length < 3) {
      setLocalError(t("catalog.categoryTooShort"));
      return;
    }
    setSubmitting(true);
    try {
      const success = await onConfirm(
        trimmedCategory || undefined,
        moveMatched,
        skipCatalogSave,
      );
      if (success) resetFields();
    } finally {
      setSubmitting(false);
    }
  };

  const handleSkip = async () => {
    setSubmitting(true);
    try {
      await onSkip();
      resetFields();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      onClose={handleSkip}
      footer={
        <ButtonRow>
          {unmatched.length > 0 && (
            <Button
              visible
              btnType="ghost"
              clicked={handleSkip}
              type="button"
              disabled={submitting}
            >
              {t("catalog.skip")}
            </Button>
          )}
          <Button
            visible
            clicked={handleConfirm}
            disabled={submitting || (unmatched.length > 0 && !trimmedCategory)}
          >
            {t("item.addSubmit")}
          </Button>
        </ButtonRow>
      }
    >
      <Title>{t("catalog.assignBatchModalTitle")}</Title>
      <SummaryList>
        <SummaryHeading>
          {t("catalog.assignBatchSummaryHeading")}
        </SummaryHeading>
        {summaryGroups.map(([groupName, texts]) => (
          <div key={groupName}>
            <strong>{groupName}</strong>: {texts.join(", ")}
          </div>
        ))}
      </SummaryList>
      <Field>
        {submitting ? (
          <Spinner />
        ) : (
          <CategoryNameField
            value={category}
            onChange={setCategory}
            categories={categories}
            placeholder={t("catalog.categoryPlaceholder")}
          />
        )}
        {matched.length > 0 && (
          <CheckboxRow>
            <Checkbox
              checked={moveMatched}
              onChange={() => setMoveMatched((v) => !v)}
              label={t("catalog.moveMatchedToggle")}
            />
            {t("catalog.moveMatchedToggle")}
          </CheckboxRow>
        )}
        {unmatched.length > 0 && (
          <CheckboxRow>
            <Checkbox
              checked={skipCatalogSave}
              onChange={() => setSkipCatalogSave((v) => !v)}
              label={t("item.dontSaveToCatalogBatch")}
            />
            {t("item.dontSaveToCatalogBatch")}
          </CheckboxRow>
        )}
        {(catalogError || localError) && (
          <ErrorText>
            {t("common.errorPrefix", { message: catalogError || localError })}
          </ErrorText>
        )}
      </Field>
    </Modal>
  );
}

export default AssignBatchCategoryModal;
