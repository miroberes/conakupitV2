import React from "react";
import styled from "styled-components";
import { Trans, useTranslation } from "react-i18next";
import Spinner from "../ui/Spinner";
import ListRow from "./ListRow";
import InitialEmptyList from "./InitialEmptyList";
import DeleteModal from "../modals/DeleteModal";
import IconButton from "../ui/IconButton";
import AddRowTrigger from "../ui/AddRowTrigger";
import { CatalogIcon } from "../ui/icons";
import groupListItemsByCategory from "./groupListItemsByCategory";

const StyledListOfItems = styled.div`
  background: ${(props) => props.theme.colors.surfaceSunken};
  text-align: left;
`;

const TriggerRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 12px 10px;
  border-bottom: 1px solid ${(props) => props.theme.colors.border};
`;

const EmptyMessage = styled.div`
  padding: 16px 12px;
  color: ${(props) => props.theme.colors.textMuted};
  font-size: 0.9rem;
`;

const CategoryHeading = styled.div`
  padding: 10px 12px 4px;
  font-size: 0.8rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: ${(props) => props.theme.colors.textMuted};
`;

const DoneHeading = styled.div`
  margin-top: 4px;
  padding: 10px 12px;
  font-size: 0.8rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: ${(props) => props.theme.colors.fresh};
  background: ${(props) => props.theme.colors.freshTint};
  border-top: 1px solid ${(props) => props.theme.colors.fresh};
`;

function ListOfItems({
  loadingListItems,
  currentListName,
  listItems,
  categories = [],
  categorySuggestionNames = [],
  currentUserId,
  isListOwner,
  isSharedList = false,
  onReassignItemCategory,
  clicked,
  markdone,
  onDelete,
  isDeleteModalVisible,
  listItemDeletingKey,
  confirmDelete,
  cancelDelete,
  isCreateListItemButtonHidden,
  onCreateButtonClick,
  isListModalVisible,
  onOpenCatalogPicker,
}) {
  const { t } = useTranslation();

  const triggerRow = !isCreateListItemButtonHidden && (
    <TriggerRow>
      <AddRowTrigger onClick={onCreateButtonClick}>
        {t("item.addNew")}
      </AddRowTrigger>
      <IconButton
        icon={CatalogIcon}
        altName={t("item.pickFromCatalog")}
        clicked={onOpenCatalogPicker}
      />
    </TriggerRow>
  );

  const getContent = () => {
    if (loadingListItems) return <Spinner />;
    if (currentListName && !isListModalVisible) return getContentComponents();
    return null;
  };

  const getContentComponents = () => {
    if (listItems && Object.keys(listItems).length !== 0) {
      const [activeItems, doneItems] = Object.entries(listItems).reduce(
        ([active, done], [id, item]) => {
          (item.listItemDone ? done : active)[id] = item;
          return [active, done];
        },
        [{}, {}],
      );
      const uncategorizedLabel = t("catalog.uncategorized");
      const activeGroups = groupListItemsByCategory(
        activeItems,
        categories,
        uncategorizedLabel,
      );
      const doneGroups = groupListItemsByCategory(
        doneItems,
        categories,
        uncategorizedLabel,
      );

      const renderGroups = (groups) =>
        groups.map(({ categoryName, entries }) => (
          <div key={categoryName}>
            <CategoryHeading>{categoryName}</CategoryHeading>
            {entries.map(({ id, item }) => {
              const canEditOrDelete =
                isListOwner || item.createdBy === currentUserId;
              return (
                <ListRow
                  key={id}
                  itemKey={id}
                  clicked={() => clicked(id)}
                  content={item.listItemText}
                  done={item.listItemDone}
                  onDelete={onDelete}
                  markdone={markdone}
                  canEditOrDelete={canEditOrDelete}
                  doneBy={item.doneBy}
                  undoneBy={item.undoneBy}
                  isSharedList={isSharedList}
                  canReassignCategory={canEditOrDelete}
                  categoryNames={categorySuggestionNames}
                  onReassignCategory={(newCategoryName) =>
                    onReassignItemCategory(id, item.listItemText, newCategoryName)
                  }
                />
              );
            })}
          </div>
        ));

      return (
        <div>
          <DeleteModal
            visible={isDeleteModalVisible}
            confirm={confirmDelete}
            cancel={cancelDelete}
            listItemDeleting={listItems[listItemDeletingKey]}
          />
          {triggerRow}
          {renderGroups(activeGroups)}
          {doneGroups.length > 0 && (
            <>
              <DoneHeading>{t("item.doneHeading")}</DoneHeading>
              {renderGroups(doneGroups)}
            </>
          )}
        </div>
      );
    }

    if (loadingListItems) return null;

    return (
      <EmptyMessage>
        <Trans i18nKey="item.listEmpty" values={{ name: currentListName }}>
          Zoznam <strong>{{ name: currentListName }}</strong> je prázdny
        </Trans>
        {triggerRow}
        <InitialEmptyList />
      </EmptyMessage>
    );
  };

  return <StyledListOfItems>{getContent()}</StyledListOfItems>;
}

export default ListOfItems;
