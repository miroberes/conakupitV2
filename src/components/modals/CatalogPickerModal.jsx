import React from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import Button from "../ui/Button";
import Modal from "../ui/Modal";

const Title = styled.h3`
  font-family: ${(props) => props.theme.font.display};
  margin: 0 0 12px;
  font-size: 1.05rem;
  color: ${(props) => props.theme.colors.text};
`;

const CategoryHeading = styled.h4`
  font-size: 0.78rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: ${(props) => props.theme.colors.textMuted};
  margin: 16px 0 4px;
`;

const ErrorText = styled.p`
  font-size: 0.85rem;
  font-weight: 600;
  color: ${(props) => props.theme.colors.danger};
  margin: 0 0 8px;
`;

const ItemButton = styled.button`
  display: block;
  width: 100%;
  text-align: left;
  background: none;
  border: none;
  border-bottom: 1px solid ${(props) => props.theme.colors.border};
  padding: 9px 4px;
  cursor: pointer;
  font: inherit;
  font-size: 0.9rem;
  color: ${(props) => props.theme.colors.text};

  &:hover {
    color: ${(props) => props.theme.colors.ink};
  }
`;

const CloseRow = styled.div`
  margin-top: 16px;
  display: flex;
  justify-content: flex-end;
`;

function groupByCategory(catalogItems) {
  const groups = {};
  catalogItems.forEach((item) => {
    if (!groups[item.category]) groups[item.category] = [];
    groups[item.category].push(item);
  });
  return Object.keys(groups)
    .sort((a, b) => a.localeCompare(b))
    .map((category) => ({
      category,
      items: [...groups[category]].sort((a, b) => a.text.localeCompare(b.text)),
    }));
}

function CatalogPickerModal({
  visible,
  catalogItems,
  onPick,
  onClose,
  errorMessage,
}) {
  const { t } = useTranslation();

  if (!visible) return null;

  const groups = groupByCategory(catalogItems);

  return (
    <Modal onClose={onClose} wide>
      <Title>{t("item.pickFromCatalog")}</Title>
      {errorMessage && (
        <ErrorText>
          {t("common.errorPrefix", { message: errorMessage })}
        </ErrorText>
      )}
      {groups.map(({ category, items }) => (
        <div key={category}>
          <CategoryHeading>{category}</CategoryHeading>
          {items.map((item) => (
            <ItemButton
              key={item.id}
              type="button"
              onClick={() => onPick(item.text)}
            >
              {item.text}
            </ItemButton>
          ))}
        </div>
      ))}
      <CloseRow>
        <Button visible btnType="ghost" clicked={onClose}>
          {t("common.close")}
        </Button>
      </CloseRow>
    </Modal>
  );
}

export default CatalogPickerModal;
