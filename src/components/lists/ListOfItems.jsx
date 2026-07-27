import React from "react";
import styled from "styled-components";
import Spinner from "../ui/Spinner";
import ListRow from "./ListRow";
import InitialEmptyList from "./InitialEmptyList";
import DeleteModal from "../modals/DeleteModal";
import Button from "../ui/Button";

const StyledListOfItems = styled.div`
  margin: 0 auto;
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
}) {
  const createListItemButton = (
    <Button
      visible={!isCreateListItemButtonHidden}
      clicked={onCreateButtonClick}
    >
      Pridať novú položku do zoznamu
    </Button>
  );

  const getContent = () => {
    if (loadingListItems) return <Spinner />;
    if (currentListName && !isListModalVisible) return getContentComponents();
    return null;
  };

  const getContentComponents = () => {
    if (listItems && Object.keys(listItems).length !== 0) {
      return (
        <div>
          <DeleteModal
            visible={isDeleteModalVisible}
            confirm={confirmDelete}
            cancel={cancelDelete}
            listItemDeleting={listItems[listItemDeletingKey]}
          />
          {createListItemButton}
          {Object.entries(listItems).map(([id, item]) => (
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
        {`Zoznam `}
        <strong>{currentListName}</strong>
        {` je prázdny `}
        {createListItemButton}
        <InitialEmptyList />
      </EmptyMessage>
    );
  };

  return <StyledListOfItems>{getContent()}</StyledListOfItems>;
}

export default ListOfItems;
