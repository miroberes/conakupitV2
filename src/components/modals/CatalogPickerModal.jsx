import React from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import Button from "../ui/Button";

const Overlay = styled.div`
  top: 0;
  left: 0;
  width: 100vw;
  height: 100vh;
  z-index: 2000;
  position: fixed;
  background-color: rgba(0, 0, 0, 0.7);
  padding-top: 2%;
`;

const ModalInner = styled.div`
  width: 95vw;
  max-width: 600px;
  max-height: 700px;
  position: relative;
  overflow: hidden;
  border-radius: 4px;
  margin: 0 auto;
  background-color: #ffffff;
  display: flex;
  flex-direction: column;
`;

const Title = styled.h3`
  margin: 15px 15px 0;
  color: ${(props) => props.theme.mainDark};
`;

const ModalContent = styled.div`
  flex: 1;
  overflow: auto;
  padding: 12px;
`;

const CategoryHeading = styled.h4`
  color: ${(props) => props.theme.mainGray};
  margin: 12px 0 4px;
`;

const ErrorText = styled.p`
  font-weight: bold;
  color: ${(props) => props.theme.error};
`;

const ItemButton = styled.button`
  display: block;
  width: 100%;
  text-align: left;
  background: none;
  border: none;
  border-bottom: 1px solid ${(props) => props.theme.thinGray};
  padding: 8px 4px;
  cursor: pointer;
  font: inherit;
  color: ${(props) => props.theme.mainDark};

  &:hover {
    font-weight: bold;
  }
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
    <Overlay onClick={onClose}>
      <ModalInner onClick={(e) => e.stopPropagation()}>
        <Title>{t("item.pickFromCatalog")}</Title>
        {errorMessage && (
          <ErrorText>
            {t("common.errorPrefix", { message: errorMessage })}
          </ErrorText>
        )}
        <ModalContent>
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
        </ModalContent>
        <Button visible clicked={onClose}>
          {t("common.close")}
        </Button>
      </ModalInner>
    </Overlay>
  );
}

export default CatalogPickerModal;
