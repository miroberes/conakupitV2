import React from 'react';
import styled from 'styled-components';
import Spinner from '../ui/Spinner';
import Button from '../ui/Button';
import DeleteModal from '../modals/DeleteModal';
import IconButton from '../ui/IconButton';
import IconButtonRow from '../ui/IconButtonRow';
import updateListItemIcon from '../../assets/updateListItemIcon.png';
import addListButtonIcon from '../../assets/addListButtonIcon.png';
import deleteIcon from '../../assets/delete.png';
import shareIcon from '../../assets/addListIcon.png';

const ListOfListsTitle = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px;
`;

const ListOfListsCard = styled.div`
  background-color: ${props => props.theme.lightGray};
  margin: 10px auto;
  text-align: left;
`;

const ListOfListsRow = styled.div`
  display: flex;
  justify-content: space-between;
  cursor: pointer;
  border-top: 3px solid ${props => props.theme.mainWhite};
`;

const ListOfListsName = styled.div`
  color: ${props => props.theme.mainGray};
  width: 80%;
  padding: 10px 0 10px 10px;
  min-height: 20px;
  &:hover {
    font-weight: bold;
  }
`;

const CurrentListName = styled(ListOfListsName)`
  color: ${props => props.theme.mainDark};
  font-weight: bold;
`;

function ListOfLists({
  lists,
  currentListName,
  clicked,
  loadingLists,
  onDelete,
  isDeleteListModalVisible,
  isListModalVisible,
  onCreateList,
  onUpdateList,
  onShare,
  confirmDelete,
  cancelDelete,
}) {
  if (loadingLists) return <Spinner />;

  if (lists && Object.keys(lists).length !== 0) {
    return (
      <>
        <DeleteModal
          visible={isDeleteListModalVisible}
          confirm={confirmDelete}
          cancel={cancelDelete}
          listDeleting={currentListName}
        />
        <ListOfListsCard>
          <ListOfListsTitle>
            Moje zoznamy
            <IconButton
              clicked={onCreateList}
              icon={addListButtonIcon}
              altName="Vytvoriť nový zoznam"
            />
          </ListOfListsTitle>
          {Object.entries(lists).map(([listId, listData]) => {
            const isCurrentList = currentListName === listData.listName;
            const handleClick = () => clicked([listId, listData], listId, listData.listName);

            return (
              <ListOfListsRow key={listId}>
                {isCurrentList ? (
                  <>
                    <CurrentListName onClick={handleClick}>
                      {listData.listName}{' '}
                    </CurrentListName>
                    <IconButtonRow>
                      <IconButton
                        icon={updateListItemIcon}
                        altName="Upraviť názov zoznamu"
                        clicked={() => onUpdateList(listId)}
                      />
                      <IconButton
                        icon={shareIcon}
                        altName="Zdieľať zoznam"
                        clicked={() => onShare(listId)}
                      />
                      <IconButton
                        icon={deleteIcon}
                        altName="Zmazať zoznam"
                        clicked={() => onDelete([listId, listData])}
                      />
                    </IconButtonRow>
                  </>
                ) : (
                  <ListOfListsName onClick={handleClick}>
                    {listData.listName}{' '}
                  </ListOfListsName>
                )}
              </ListOfListsRow>
            );
          })}
        </ListOfListsCard>
      </>
    );
  }

  if (isListModalVisible || loadingLists) return null;

  return (
    <div>
      <br />
      Nemáte žiadne zoznamy
      <br />
      <Button visible clicked={onCreateList}>
        Vytvoriť nový zoznam
      </Button>
    </div>
  );
}

export default ListOfLists;
