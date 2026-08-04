import React, { useState } from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import Button from "../ui/Button";
import Modal from "../ui/Modal";
import CategoryGroup from "./CategoryGroup";
import CatalogSection from "./CatalogSection";
import groupCatalogItemsByCategory from "./groupCatalogItemsByCategory";

const Title = styled.h3`
  font-family: ${(props) => props.theme.font.display};
  margin: 0 0 12px;
  font-size: 1.05rem;
  color: ${(props) => props.theme.colors.text};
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

const FooterRow = styled.div`
  margin-top: 16px;
  display: flex;
  justify-content: space-between;
  align-items: center;
`;

const ManageLink = styled.button`
  background: none;
  border: none;
  padding: 0;
  cursor: pointer;
  font: inherit;
  font-size: 0.85rem;
  font-weight: 600;
  color: ${(props) => props.theme.colors.ink};

  &:hover {
    color: ${(props) => props.theme.colors.inkHover};
  }
`;

function CatalogPickerModal({
  visible,
  catalogItems,
  categories,
  currentUserId,
  onPick,
  onClose,
  onManage,
  errorMessage,
}) {
  const { t } = useTranslation();
  const [openSection, setOpenSection] = useState(null); // null | "my" | "system"
  const [openCategoryId, setOpenCategoryId] = useState(null);

  if (!visible) return null;

  const toggleSection = (section) =>
    setOpenSection((prev) => (prev === section ? null : section));

  const toggleCategory = (categoryId) =>
    setOpenCategoryId((prev) => (prev === categoryId ? null : categoryId));

  const relevantCategories = categories.filter(
    (category) => category.isSystem || category.createdBy === currentUserId,
  );
  const groups = groupCatalogItemsByCategory(
    relevantCategories,
    catalogItems,
  ).filter((group) => group.items.length > 0 || !group.category.isSystem);
  const myGroups = groups.filter(({ category }) => !category.isSystem);
  const systemGroups = groups.filter(({ category }) => category.isSystem);

  const renderGroup = ({ category, items }) => (
    <CategoryGroup
      key={category.id}
      category={category}
      itemCount={items.length}
      locked={category.isSystem}
      open={openCategoryId === category.id}
      onToggle={() => toggleCategory(category.id)}
    >
      {items.map((item) => (
        <ItemButton
          key={item.id}
          type="button"
          onClick={() => onPick(item)}
        >
          {item.text}
        </ItemButton>
      ))}
    </CategoryGroup>
  );

  return (
    <Modal onClose={onClose} wide>
      <Title>{t("item.pickFromCatalog")}</Title>
      {errorMessage && (
        <ErrorText>
          {t("common.errorPrefix", { message: errorMessage })}
        </ErrorText>
      )}
      {myGroups.length > 0 && (
        <CatalogSection
          title={t("catalog.myCatalog")}
          count={myGroups.length}
          open={openSection === "my"}
          onToggle={() => toggleSection("my")}
        >
          {myGroups.map(renderGroup)}
        </CatalogSection>
      )}
      {systemGroups.length > 0 && (
        <CatalogSection
          title={t("catalog.systemCatalog")}
          count={systemGroups.length}
          open={openSection === "system"}
          onToggle={() => toggleSection("system")}
        >
          {systemGroups.map(renderGroup)}
        </CatalogSection>
      )}
      <FooterRow>
        <ManageLink type="button" onClick={onManage}>
          {t("catalog.manage")}
        </ManageLink>
        <Button visible btnType="ghost" clicked={onClose}>
          {t("common.close")}
        </Button>
      </FooterRow>
    </Modal>
  );
}

export default CatalogPickerModal;
