import { useState } from "react";
import styled from "styled-components";
import { Trans, useTranslation } from "react-i18next";
import Button from "../ui/Button";
import Modal from "../ui/Modal";
import Input from "../ui/Input";
import IconButton from "../ui/IconButton";
import { EditIcon, DeleteIcon, MoveToCategoryIcon } from "../ui/icons";
import CategoryGroup from "./CategoryGroup";
import CatalogSection from "./CatalogSection";
import DeleteModal from "./DeleteModal";
import CategoryNameField from "./CategoryNameField";
import groupCatalogItemsByCategory from "./groupCatalogItemsByCategory";
import filterCatalogItems from "./filterCatalogItems";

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

const MovePrompt = styled.p`
  font-size: 0.9rem;
  color: ${(props) => props.theme.colors.text};
  margin: 0;
`;

const EditButtonRow = styled.div`
  display: flex;
  justify-content: flex-end;
  gap: 8px;
`;

const NewCategoryRow = styled.div`
  margin-bottom: 12px;
`;

const NewCategoryForm = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
`;

const CheckboxLabel = styled.label`
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 0.88rem;
  color: ${(props) => props.theme.colors.text};
`;

const CloseRow = styled.div`
  display: flex;
  justify-content: flex-end;
`;

const SearchRow = styled.div`
  margin-bottom: 12px;
`;

const SearchResults = styled.div`
  padding: 0 8px;
`;

const ItemTextGroup = styled.div`
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
`;

const CategoryLabel = styled.span`
  font-size: 0.75rem;
  color: ${(props) => props.theme.colors.textMuted};
  flex-shrink: 0;
`;

const NoResultsText = styled.p`
  font-size: 0.9rem;
  color: ${(props) => props.theme.colors.textMuted};
  margin: 8px 4px;
`;

function CatalogManageModal({
  visible,
  catalogItems,
  categories,
  currentUserId,
  canManageCatalogItem,
  canManageCategory,
  canDeleteCategory,
  isAdmin,
  catalogError,
  onUpdate,
  onDelete,
  onCreateCategory,
  onRenameCategory,
  onDeleteCategory,
  onAddItemToCategory,
  onMoveItemToCategory,
  resolveOwnCategoryId,
  onClose,
}) {
  const { t } = useTranslation();
  const [editingId, setEditingId] = useState(null);
  const [editText, setEditText] = useState("");
  const [movingId, setMovingId] = useState(null);
  const [moveCategoryName, setMoveCategoryName] = useState("");
  const [localError, setLocalError] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [deletingCategoryId, setDeletingCategoryId] = useState(null);
  const [creatingCategory, setCreatingCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [newCategoryIsSystem, setNewCategoryIsSystem] = useState(false);
  const [newCategoryError, setNewCategoryError] = useState(null);
  const [openSection, setOpenSection] = useState(null); // null | "my" | "system"
  const [openCategoryId, setOpenCategoryId] = useState(null);
  const [searchQuery, setSearchQuery] = useState("");

  if (!visible) return null;

  const relevantCategories = categories.filter(
    (category) => category.isSystem || category.createdBy === currentUserId,
  );
  const groups = groupCatalogItemsByCategory(relevantCategories, catalogItems);
  const myGroups = groups.filter(({ category }) => !category.isSystem);
  const systemGroups = groups.filter(({ category }) => category.isSystem);
  const manageableCategoryNames = categories
    .filter((category) => canManageCategory(category))
    .map((category) => category.name);
  const showSystemSection = isAdmin;
  const itemEditingActive = editingId !== null || movingId !== null;
  const deletingItem = catalogItems.find((item) => item.id === deletingId);
  const deletingCategory = categories.find(
    (category) => category.id === deletingCategoryId,
  );

  const searchableCategories = showSystemSection
    ? relevantCategories
    : relevantCategories.filter((category) => !category.isSystem);
  const categoryById = new Map(
    searchableCategories.map((category) => [category.id, category]),
  );
  const isSearching = searchQuery.trim().length > 0;
  const searchResults = isSearching
    ? filterCatalogItems(catalogItems, searchableCategories, searchQuery)
    : [];

  const startEdit = (item) => {
    setEditingId(item.id);
    setEditText(item.text);
    setMovingId(null);
    setLocalError(null);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditText("");
    setLocalError(null);
  };

  const saveEdit = async () => {
    const trimmedText = editText.trim();
    setLocalError(null);
    if (!trimmedText) {
      setLocalError(t("item.textRequired"));
      return;
    }
    const success = await onUpdate(editingId, { text: trimmedText });
    if (success) cancelEdit();
  };

  const startMove = (item) => {
    setMovingId(item.id);
    setMoveCategoryName("");
    setEditingId(null);
    setLocalError(null);
  };

  const cancelMove = () => {
    setMovingId(null);
    setMoveCategoryName("");
    setLocalError(null);
  };

  const saveMove = async (categoryOverride) => {
    const trimmed = (
      typeof categoryOverride === "string" ? categoryOverride : moveCategoryName
    ).trim();
    setLocalError(null);
    if (trimmed.length < 3) {
      setLocalError(t("catalog.categoryTooShort"));
      return;
    }
    const categoryId = await resolveOwnCategoryId(trimmed);
    if (!categoryId) return;
    const success = await onMoveItemToCategory(movingId, categoryId);
    if (success) cancelMove();
  };

  const startCreateCategory = () => {
    setNewCategoryName("");
    setNewCategoryIsSystem(false);
    setNewCategoryError(null);
    setCreatingCategory(true);
  };

  const cancelCreateCategory = () => {
    setCreatingCategory(false);
    setNewCategoryError(null);
  };

  const saveNewCategory = async () => {
    const trimmed = newCategoryName.trim();
    if (trimmed.length < 3) {
      setNewCategoryError(t("catalog.categoryTooShort"));
      return;
    }
    const success = await onCreateCategory(trimmed, newCategoryIsSystem);
    if (success) {
      cancelCreateCategory();
      setOpenSection(newCategoryIsSystem ? "system" : "my");
    }
  };

  const toggleSection = (section) =>
    setOpenSection((prev) => (prev === section ? null : section));

  const toggleCategory = (categoryId) =>
    setOpenCategoryId((prev) => (prev === categoryId ? null : categoryId));

  const renderItem = (item, category, { showCategoryLabel = false } = {}) => {
    if (editingId === item.id) {
      return (
        <EditForm key={item.id}>
          <Input
            value={editText}
            inputChanged={(e) => setEditText(e.target.value)}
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
      );
    }
    if (movingId === item.id) {
      return (
        <EditForm key={item.id}>
          <MovePrompt>
            <Trans
              i18nKey="catalog.moveModalPrompt"
              values={{ itemText: item.text }}
            >
              Presunúť <strong>{{ itemText: item.text }}</strong> do kategórie:
            </Trans>
          </MovePrompt>
          <CategoryNameField
            value={moveCategoryName}
            onChange={setMoveCategoryName}
            categories={manageableCategoryNames}
            excludeCategory={category.name}
            onSelect={async (selectedCategory) => {
              setMoveCategoryName(selectedCategory);
              await saveMove(selectedCategory);
            }}
            placeholder={t("catalog.categoryPlaceholder")}
          />
          <EditButtonRow>
            <Button visible btnType="ghost" clicked={cancelMove}>
              {t("common.cancel")}
            </Button>
            <Button visible clicked={saveMove}>
              {t("catalog.save")}
            </Button>
          </EditButtonRow>
        </EditForm>
      );
    }
    return (
      <ItemRow key={item.id}>
        <ItemTextGroup>
          <ItemText>{item.text}</ItemText>
          {showCategoryLabel && <CategoryLabel>{category.name}</CategoryLabel>}
        </ItemTextGroup>
        {canManageCatalogItem(item) && (
          <ItemActions>
            <IconButton
              icon={MoveToCategoryIcon}
              altName={t("catalog.moveItem")}
              clicked={() => startMove(item)}
            />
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
    );
  };

  const renderGroup = ({ category, items }) => (
    <CategoryGroup
      key={category.id}
      category={category}
      itemCount={items.length}
      canManage={canManageCategory(category)}
      open={openCategoryId === category.id}
      onToggle={() => toggleCategory(category.id)}
      onRename={(newName) => onRenameCategory(category.id, newName)}
      onRequestDelete={() => {
        if (canDeleteCategory(category.id)) {
          setDeletingCategoryId(category.id);
        }
      }}
      onAddItem={(text) => onAddItemToCategory(category.id, text)}
      itemEditingActive={itemEditingActive}
      onStartEditing={() => {
        setEditingId(null);
        setMovingId(null);
      }}
    >
      {items.map((item) => renderItem(item, category))}
    </CategoryGroup>
  );

  return (
    <Modal
      onClose={onClose}
      wide
      footer={
        <CloseRow>
          <Button visible btnType="ghost" clicked={onClose}>
            {t("common.close")}
          </Button>
        </CloseRow>
      }
    >
      <Title>{t("catalog.manageTitle")}</Title>
      {(catalogError || localError) && (
        <ErrorText>
          {t("common.errorPrefix", { message: catalogError || localError })}
        </ErrorText>
      )}
      <SearchRow>
        <Input
          type="search"
          placeholder={t("catalog.searchPlaceholder")}
          value={searchQuery}
          inputChanged={(e) => setSearchQuery(e.target.value)}
        />
      </SearchRow>
      <NewCategoryRow>
        {creatingCategory ? (
          <NewCategoryForm>
            <Input
              placeholder={t("catalog.categoryPlaceholder")}
              value={newCategoryName}
              inputChanged={(e) => setNewCategoryName(e.target.value)}
            />
            {isAdmin && (
              <CheckboxLabel>
                <input
                  type="checkbox"
                  checked={newCategoryIsSystem}
                  onChange={(e) => setNewCategoryIsSystem(e.target.checked)}
                />
                {t("catalog.systemCategory")}
              </CheckboxLabel>
            )}
            {newCategoryError && <ErrorText>{newCategoryError}</ErrorText>}
            <EditButtonRow>
              <Button visible btnType="ghost" clicked={cancelCreateCategory}>
                {t("common.cancel")}
              </Button>
              <Button visible clicked={saveNewCategory}>
                {t("catalog.createCategorySubmit")}
              </Button>
            </EditButtonRow>
          </NewCategoryForm>
        ) : (
          <Button visible btnType="ghost" clicked={startCreateCategory}>
            {t("catalog.newCategory")}
          </Button>
        )}
      </NewCategoryRow>
      {isSearching ? (
        searchResults.length > 0 ? (
          <SearchResults>
            {searchResults.map((item) =>
              renderItem(item, categoryById.get(item.categoryId), {
                showCategoryLabel: true,
              }),
            )}
          </SearchResults>
        ) : (
          <NoResultsText>{t("catalog.noSearchResults")}</NoResultsText>
        )
      ) : (
        <>
          <CatalogSection
            title={t("catalog.myCatalog")}
            count={myGroups.length}
            open={openSection === "my"}
            onToggle={() => toggleSection("my")}
          >
            {myGroups.map(renderGroup)}
          </CatalogSection>
          {showSystemSection && (
            <CatalogSection
              title={t("catalog.systemCatalog")}
              count={systemGroups.length}
              open={openSection === "system"}
              onToggle={() => toggleSection("system")}
            >
              {systemGroups.map(renderGroup)}
            </CatalogSection>
          )}
        </>
      )}
      <DeleteModal
        visible={!!deletingId}
        confirm={async () => {
          await onDelete(deletingId);
          setDeletingId(null);
        }}
        cancel={() => setDeletingId(null)}
        caption={deletingItem?.text}
      />
      <DeleteModal
        visible={!!deletingCategoryId}
        confirm={async () => {
          await onDeleteCategory(deletingCategoryId);
          setDeletingCategoryId(null);
        }}
        cancel={() => setDeletingCategoryId(null)}
        caption={deletingCategory?.name}
      />
    </Modal>
  );
}

export default CatalogManageModal;
