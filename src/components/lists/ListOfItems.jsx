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

const StyledListOfItems = styled.div`
  background: ${(props) => props.theme.colors.surfaceSunken};
  text-align: left;
`;

const TriggerRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: ${(props) => (props.$catalogOnly ? "flex-end" : "space-between")};
  padding: 4px 12px 10px;
  border-bottom: 1px solid ${(props) => props.theme.colors.border};
`;

const EmptyMessage = styled.div`
  padding: 16px 12px;
  color: ${(props) => props.theme.colors.textMuted};
  font-size: 0.9rem;
`;

function ListOfItems({
  loadingListItems,
  currentListName,
  listItems,
  clicked,
  markdone,
  onDelete,
  isDeleteModalVisible,
  listItemDeletingKey,
  confirmDelete,
  cancelDelete,
  isCreateListItemButtonHidden,
  isCatalogPickerButtonHidden,
  onCreateButtonClick,
  isListModalVisible,
  onOpenCatalogPicker,
}) {
  const { t } = useTranslation();

  const triggerRow = (!isCreateListItemButtonHidden ||
    !isCatalogPickerButtonHidden) && (
    <TriggerRow $catalogOnly={isCreateListItemButtonHidden}>
      {!isCreateListItemButtonHidden && (
        <AddRowTrigger onClick={onCreateButtonClick}>
          {t("item.addNew")}
        </AddRowTrigger>
      )}
      {!isCatalogPickerButtonHidden && (
        <IconButton
          icon={CatalogIcon}
          altName={t("item.pickFromCatalog")}
          clicked={onOpenCatalogPicker}
        />
      )}
    </TriggerRow>
  );

  const getContent = () => {
    if (loadingListItems) return <Spinner />;
    if (currentListName && !isListModalVisible) return getContentComponents();
    return null;
  };

  const getContentComponents = () => {
    if (listItems && Object.keys(listItems).length !== 0) {
      const sortedEntries = Object.entries(listItems).sort(([, a], [, b]) =>
        a.listItemText.localeCompare(b.listItemText, "sk", {
          numeric: true,
          sensitivity: "accent",
        }),
      );

      return (
        <div>
          <DeleteModal
            visible={isDeleteModalVisible}
            confirm={confirmDelete}
            cancel={cancelDelete}
            listItemDeleting={listItems[listItemDeletingKey]}
          />
          {triggerRow}
          {sortedEntries.map(([id, item]) => (
            <ListRow
              key={id}
              itemKey={id}
              clicked={() => clicked(id)}
              content={item.listItemText}
              done={item.listItemDone}
              onDelete={onDelete}
              markdone={markdone}
            />
          ))}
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
