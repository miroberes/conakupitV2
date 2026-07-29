import React from "react";
import styled from "styled-components";
import { Trans, useTranslation } from "react-i18next";
import Spinner from "../ui/Spinner";
import ListRow from "./ListRow";
import InitialEmptyList from "./InitialEmptyList";
import DeleteModal from "../modals/DeleteModal";
import Button from "../ui/Button";
import IconButton from "../ui/IconButton";
import catalogPickerIcon from "../../assets/listEditorIcon.png";

const StyledListOfItems = styled.div`
  margin: 0 auto;
  padding: 0 10px;
  box-sizing: border-box;
  text-align: left;
`;

const EmptyMessage = styled.div`
  padding: 0 0 0 10px;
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
  onCreateButtonClick,
  isListModalVisible,
  onOpenCatalogPicker,
}) {
  const { t } = useTranslation();

  const createListItemButton = (
    <Button
      visible={!isCreateListItemButtonHidden}
      clicked={onCreateButtonClick}
    >
      {t("item.addNew")}
    </Button>
  );

  const catalogPickerButton = !isCreateListItemButtonHidden && (
    <IconButton
      icon={catalogPickerIcon}
      altName={t("item.pickFromCatalog")}
      clicked={onOpenCatalogPicker}
    />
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
          {createListItemButton}
          {catalogPickerButton}
          {sortedEntries.map(([id, item]) => (
            <div key={id}>
              <ListRow
                itemKey={id}
                clicked={() => clicked(id)}
                content={item.listItemText}
                done={item.listItemDone}
                onDelete={onDelete}
                markdone={markdone}
              />
            </div>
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
        {createListItemButton}
        {catalogPickerButton}
        <InitialEmptyList />
      </EmptyMessage>
    );
  };

  return <StyledListOfItems>{getContent()}</StyledListOfItems>;
}

export default ListOfItems;
