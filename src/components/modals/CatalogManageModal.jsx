import React, { useState } from "react";
import styled from "styled-components";
import { useTranslation } from "react-i18next";
import Button from "../ui/Button";
import Modal from "../ui/Modal";
import Input from "../ui/Input";
import IconButton from "../ui/IconButton";
import { EditIcon, DeleteIcon } from "../ui/icons";
import CategoryGroup from "./CategoryGroup";
import DeleteModal from "./DeleteModal";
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

const Notice = styled.p`
  font-size: 0.82rem;
  color: ${(props) => props.theme.colors.textMuted};
  margin: 0 0 8px;
`;

const ItemRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  border-bottom: 1px solid ${(props) => props.theme.colors.border};
  padding: 6px 4px;
`;

const ItemText = styled.span`
  font-size: 0.9rem;
  color: ${(props) => props.theme.colors.text};
`;

const ItemActions = styled.div`
  display: flex;
  gap: 4px;
`;

const EditForm = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 8px 4px;
  border-bottom: 1px solid ${(props) => props.theme.colors.border};
`;

const EditButtonRow = styled.div`
  display: flex;
  justify-content: flex-end;
  gap: 8px;
`;

const CloseRow = styled.div`
  margin-top: 16px;
  display: flex;
  justify-content: flex-end;
`;

function CatalogManageModal({
  visible,
  catalogItems,
  canManageCatalogItem,
  canEditCatalog,
  catalogError,
  onUpdate,
  onDelete,
  onClose,
}) {
  const { t } = useTranslation();
  const [editingId, setEditingId] = useState(null);
  const [editText, setEditText] = useState("");
  const [editCategory, setEditCategory] = useState("");
  const [localError, setLocalError] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  if (!visible) return null;

  const groups = groupCatalogItemsByCategory(catalogItems);
  const deletingItem = catalogItems.find((item) => item.id === deletingId);

  const startEdit = (item) => {
    setEditingId(item.id);
    setEditText(item.text);
    setEditCategory(item.category);
    setLocalError(null);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditText("");
    setEditCategory("");
    setLocalError(null);
  };

  const saveEdit = async () => {
    const trimmedText = editText.trim();
    const trimmedCategory = editCategory.trim();
    setLocalError(null);
    if (!trimmedText) {
      setLocalError(t("item.textRequired"));
      return;
    }
    if (trimmedCategory.length < 3) {
      setLocalError(t("catalog.categoryTooShort"));
      return;
    }
    const success = await onUpdate(editingId, {
      text: trimmedText,
      category: trimmedCategory,
    });
    if (success) cancelEdit();
  };

  return (
    <Modal onClose={onClose} wide>
      <Title>{t("catalog.manageTitle")}</Title>
      {!canEditCatalog && <Notice>{t("catalog.manageDisabled")}</Notice>}
      {(catalogError || localError) && (
        <ErrorText>
          {t("common.errorPrefix", { message: catalogError || localError })}
        </ErrorText>
      )}
      {groups.map(({ category, items }) => (
        <CategoryGroup key={category} category={category}>
          {items.map((item) =>
            editingId === item.id ? (
              <EditForm key={item.id}>
                <Input
                  value={editText}
                  inputChanged={(e) => setEditText(e.target.value)}
                />
                <Input
                  value={editCategory}
                  inputChanged={(e) => setEditCategory(e.target.value)}
                />
                <EditButtonRow>
                  <Button visible btnType="ghost" clicked={cancelEdit}>
                    {t("common.cancel")}
                  </Button>
                  <Button visible clicked={saveEdit}>
                    {t("catalog.save")}
                  </Button>
                </EditButtonRow>
              </EditForm>
            ) : (
              <ItemRow key={item.id}>
                <ItemText>{item.text}</ItemText>
                {canManageCatalogItem(item) && (
                  <ItemActions>
                    <IconButton
                      icon={EditIcon}
                      altName={t("catalog.edit")}
                      clicked={() => startEdit(item)}
                    />
                    <IconButton
                      icon={DeleteIcon}
                      altName={t("catalog.delete")}
                      clicked={() => setDeletingId(item.id)}
                    />
                  </ItemActions>
                )}
              </ItemRow>
            ),
          )}
        </CategoryGroup>
      ))}
      <DeleteModal
        visible={!!deletingId}
        confirm={async () => {
          await onDelete(deletingId);
          setDeletingId(null);
        }}
        cancel={() => setDeletingId(null)}
        caption={deletingItem?.text}
      />
      <CloseRow>
        <Button visible btnType="ghost" clicked={onClose}>
          {t("common.close")}
        </Button>
      </CloseRow>
    </Modal>
  );
}

export default CatalogManageModal;
